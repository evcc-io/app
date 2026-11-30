package io.evcc.wear

import android.content.Context
import androidx.wear.watchface.complications.data.ComplicationText
import androidx.wear.watchface.complications.data.NoDataComplicationData
import androidx.wear.watchface.complications.data.PlainComplicationText
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import androidx.wear.watchface.complications.datasource.ComplicationRequest

/**
 * Shared plumbing for the four data-point complications (docs/watch.md
 * decisions 5/6): resolving "Automatic" (the phone's active server / the
 * best loadpoint) vs. a pinned choice from [ComplicationConfigStore], and
 * building the plain SHORT_TEXT data every one of them renders. Complications
 * are not live (same as the widgets, widgets.md decision 3): the system
 * decides the refresh cadence via UPDATE_PERIOD_SECONDS, each service just
 * answers whatever onComplicationRequest it gets.
 */
object ComplicationCommon {
    fun plainText(text: String): ComplicationText = PlainComplicationText.Builder(text).build()

    fun shortText(value: String, description: String): ShortTextComplicationData =
        ShortTextComplicationData.Builder(plainText(value), plainText(description)).build()

    fun noData(): NoDataComplicationData = NoDataComplicationData()

    suspend fun resolveServer(context: Context, request: ComplicationRequest): SyncedServer? {
        val config = ComplicationConfigStore.get(context, request.complicationInstanceId)
        val state = ServerStore.current(context)
        return config.serverId?.let { pinned -> state.servers.firstOrNull { it.id == pinned } } ?: state.selected
    }

    /** "Automatic" loadpoint (decision 5): first charging, else first connected, else first. */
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
