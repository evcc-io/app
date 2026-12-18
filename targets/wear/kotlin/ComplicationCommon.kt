package io.evcc.wear

import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import androidx.wear.tiles.TileService
import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationText
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.MonochromaticImage
import androidx.wear.watchface.complications.data.NoDataComplicationData
import androidx.wear.watchface.complications.data.PlainComplicationText
import androidx.wear.watchface.complications.data.RangedValueComplicationData
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceUpdateRequester
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/** Refreshes everything shown outside the app: the tile and the complications. */
fun refreshSurfaces(context: Context) {
    TileService.getUpdater(context).requestUpdate(LoadpointTileService::class.java)
    for (service in listOf(BatteryComplicationService::class.java, LoadpointComplicationService::class.java)) {
        ComplicationDataSourceUpdateRequester.create(context, ComponentName(context, service)).requestUpdateAll()
    }
}

/**
 * Shared plumbing for the complications (docs/watch.md decisions 5/6):
 * resolving the server and loadpoint picked for a slot in
 * [ComplicationConfigStore] (with a fallback for a slot never set up), and
 * building the data. Complications are not live (same as the widgets,
 * widgets.md decision 3): the system decides the refresh cadence via
 * UPDATE_PERIOD_SECONDS, so they only show slow-moving values.
 */
object ComplicationCommon {
    private const val FETCH_TIMEOUT_MS = 7_000L

    private fun plainText(text: String): ComplicationText = PlainComplicationText.Builder(text).build()

    /** The server's state, or the last known one with its time when it does not
     *  answer before the system gives up on the complication or tile. */
    suspend fun loadSite(context: Context, server: SyncedServer): Pair<SiteState, Long?>? = withContext(Dispatchers.IO) {
        // Own scope: the blocking request cannot be cancelled, so the timeout must not wait for it.
        val request = CoroutineScope(Dispatchers.IO).async { ApiClient.site(server) }
        val json = (withTimeoutOrNull(FETCH_TIMEOUT_MS) { request.await() } as? FetchOutcome.Success)?.json
        val site = json?.let { SiteState.parse(it) }
        if (site != null) {
            SiteCache.set(context, server.id, json)
            site to null
        } else {
            SiteCache.get(context, server.id)
        }
    }

    /** Opens the app on [server] and the loadpoint with this API index, or the overview. */
    fun tapAction(context: Context, request: ComplicationRequest, server: SyncedServer, loadpoint: Int): PendingIntent =
        PendingIntent.getActivity(
            context,
            request.complicationInstanceId,
            Intent(context, MainActivity::class.java)
                .putExtra(MainActivity.EXTRA_SERVER, server.id)
                .putExtra(MainActivity.EXTRA_LOADPOINT, loadpoint),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    /** Icon and value, with a ring filled to [fill] (0..1) where the watch face
     *  supports it. Without a [fill] the ring stays empty. The offline icon
     *  replaces [icon] when the value is [stale], as in the widgets. */
    fun gauge(
        context: Context,
        type: ComplicationType,
        fill: Double?,
        value: String,
        icon: Icon,
        description: String,
        stale: Boolean = false,
        tapAction: PendingIntent? = null,
    ): ComplicationData {
        val image = MonochromaticImage.Builder(
            if (stale) Icon.createWithResource(context, R.drawable.ic_offline) else icon,
        ).build()
        val offline = if (stale) ", ${context.getString(R.string.widget_unreachable_title)}" else ""
        val contentDescription = plainText("$description $value$offline")
        return when (type) {
            ComplicationType.RANGED_VALUE -> {
                val percent = ((fill ?: 0.0) * 100).coerceIn(0.0, 100.0).toFloat()
                RangedValueComplicationData.Builder(percent, 0f, 100f, contentDescription)
                    .setText(plainText(value))
                    .setMonochromaticImage(image)
                    .setTapAction(tapAction)
                    .build()
            }
            ComplicationType.SHORT_TEXT ->
                ShortTextComplicationData.Builder(plainText(value), contentDescription)
                    .setMonochromaticImage(image)
                    .setTapAction(tapAction)
                    .build()
            else -> NoDataComplicationData()
        }
    }

    suspend fun resolveServer(context: Context, request: ComplicationRequest): SyncedServer? {
        val config = ComplicationConfigStore.get(context, request.complicationInstanceId)
        val state = ServerStore.current(context)
        return config.serverId?.let { pinned -> state.servers.firstOrNull { it.id == pinned } } ?: state.selected
    }

    /** Fallback without a pick: first charging, else first connected, else first. */
    fun autoLoadpoint(loadpoints: List<Loadpoint>): Loadpoint? {
        val active = loadpoints.filter { !it.disabled }
        return active.firstOrNull { it.charging }
            ?: active.firstOrNull { it.connected }
            ?: active.firstOrNull()
    }

    fun resolveLoadpoint(context: Context, request: ComplicationRequest, loadpoints: List<Loadpoint>): Loadpoint? {
        val config = ComplicationConfigStore.get(context, request.complicationInstanceId)
        val active = loadpoints.filter { !it.disabled }
        return config.loadpointIndex?.let { i -> active.getOrNull(i) } ?: autoLoadpoint(loadpoints)
    }
}
