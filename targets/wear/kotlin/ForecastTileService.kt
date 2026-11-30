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
import kotlinx.coroutines.withContext

/**
 * Wear OS tile for the solar forecast - the only tile v1 ships, per
 * docs/watch.md decision 10: tiles are for the forecast only, there is no
 * loadpoint tile (that surface is the complication and the app). Follows the
 * phone's active server; there is no per-instance configuration, same as any
 * other Wear tile (decision 10's rationale: the Tiles API has none).
 *
 * v1 shows solar only (today's remaining forecast). Price and CO2 tiles are
 * a follow-up once this is verified on a device - see targets/wear/PLAN.md.
 */
class ForecastTileService : TileService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onTileRequest(
        requestParams: RequestBuilders.TileRequest,
    ): ListenableFuture<TileBuilders.Tile> = scope.future {
        val state = loadState()
        val layout = ForecastTileLayout.build(this@ForecastTileService, state)
        TileBuilders.Tile.Builder()
            .setResourcesVersion(TileCommon.resourcesVersion(REFRESH_INTERVAL_MS))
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
        val builder = ResourceBuilders.Resources.Builder().setVersion(TileCommon.resourcesVersion(REFRESH_INTERVAL_MS))
        val series = ((loadState()) as? ForecastTileState.Data)?.vm?.series
        if (series != null && series.size >= 2) {
            val bitmap = ChartRenderer.render(series, ChartKind.AREA, Theme.EVCC_GREEN)
            builder.addIdToImageMapping(TileCommon.CHART_RESOURCE_ID, TileCommon.imageResource(bitmap))
        }
        builder.build()
    }

    private suspend fun loadState(): ForecastTileState {
        val server = ServerStore.current(this@ForecastTileService).selected
            ?: return ForecastTileState.NotConfigured
        val out = withContext(Dispatchers.IO) { ApiClient.forecast(server) }
        val parsed = (out as? FetchOutcome.Success)?.json?.let { Forecast.parseSolar(it) }
        if (parsed == null) {
            return if (out is FetchOutcome.Success) ForecastTileState.NoData else ForecastTileState.Unreachable
        }
        val (forecast, adjusted) = parsed
        val vm = SolarVM.build(forecast, adjusted) ?: return ForecastTileState.NoData
        return ForecastTileState.Data(vm)
    }

    override fun onDestroy() {
        super.onDestroy()
        scope.coroutineContext[Job]?.cancel()
    }

    companion object {
        private const val REFRESH_INTERVAL_MS = 60L * 60 * 1000 // 60 min, matches the forecast widgets
    }
}

sealed interface ForecastTileState {
    data class Data(val vm: SolarVM) : ForecastTileState
    object NoData : ForecastTileState
    object Unreachable : ForecastTileState
    object NotConfigured : ForecastTileState
}
