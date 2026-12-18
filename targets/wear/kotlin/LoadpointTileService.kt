package io.evcc.wear

import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.TimelineBuilders
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.guava.future

/**
 * Wear OS tile for one loadpoint, the counterpart of the Apple Watch
 * loadpoint complication's rectangular form. Tiles have no per-instance
 * configuration, so it follows the selected server and shows the loadpoint
 * last opened in the app, else [ComplicationCommon.autoLoadpoint]. A tap
 * opens that loadpoint's page in the app.
 */
class LoadpointTileService : TileService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onTileRequest(
        requestParams: RequestBuilders.TileRequest,
    ): ListenableFuture<TileBuilders.Tile> = scope.future {
        val state = loadState()
        val layout = LoadpointTileLayout.build(this@LoadpointTileService, state, requestParams.deviceConfiguration)
        TileBuilders.Tile.Builder()
            .setResourcesVersion(LoadpointTileLayout.resourcesVersion(state))
            .setFreshnessIntervalMillis(REFRESH_INTERVAL_MS)
            .setTileTimeline(
                TimelineBuilders.Timeline.Builder()
                    .addTimelineEntry(
                        TimelineBuilders.TimelineEntry.Builder().setLayout(
                            LayoutElementBuilders.Layout.Builder().setRoot(layout).build(),
                        ).build(),
                    )
                    .build(),
            )
            .build()
    }

    override fun onTileResourcesRequest(
        requestParams: RequestBuilders.ResourcesRequest,
    ): ListenableFuture<ResourceBuilders.Resources> = scope.future {
        LoadpointTileLayout.resources(requestParams.version, requestParams.deviceConfiguration)
    }

    private suspend fun loadState(): LoadpointTileState {
        val server = ServerStore.current(this).selected ?: return LoadpointTileState.NotConfigured
        val (site, staleSince) = ComplicationCommon.loadSite(this, server) ?: return LoadpointTileState.Unreachable
        val loadpoints = site.loadpoints
        // The loadpoint last opened in the app, else the automatic pick.
        val last = ServerStore.lastLoadpoint(this, server.id)?.let { i -> loadpoints.getOrNull(i)?.takeIf { !it.disabled } }
        val lp = last ?: ComplicationCommon.autoLoadpoint(loadpoints) ?: return LoadpointTileState.NoData
        return LoadpointTileState.Data(lp, loadpoints.indexOfFirst { it === lp }, staleSince)
    }

    override fun onDestroy() {
        super.onDestroy()
        scope.coroutineContext[Job]?.cancel()
    }

    companion object {
        private const val REFRESH_INTERVAL_MS = 15L * 60 * 1000 // as the Apple Watch complication
    }
}

sealed interface LoadpointTileState {
    /** [index] is the loadpoint's position in the API's list, [staleSince] the
     *  time of the last known values while the server does not answer. */
    data class Data(val lp: Loadpoint, val index: Int, val staleSince: Long?) : LoadpointTileState
    object NoData : LoadpointTileState
    object Unreachable : LoadpointTileState
    object NotConfigured : LoadpointTileState
}
