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

/** Grid import price tile - follow-up to [ForecastTileService] once the
 *  solar tile was verified on a device, see targets/wear/PLAN.md. */
class PriceTileService : TileService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onTileRequest(
        requestParams: RequestBuilders.TileRequest,
    ): ListenableFuture<TileBuilders.Tile> = scope.future {
        val state = loadState()
        val layout = SeriesTileLayout.build(this@PriceTileService, state) { v ->
            Format.fmtPricePerKWh(v, (state as? SeriesTileState.Data)?.vm?.currency ?: "EUR")
        }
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
        val series = ((loadState()) as? SeriesTileState.Data)?.vm?.series
        if (series != null && series.size >= 2) {
            val bitmap = ChartRenderer.render(series, ChartKind.STEP_AREA, Theme.EVCC_PRICE)
            builder.addIdToImageMapping(TileCommon.CHART_RESOURCE_ID, TileCommon.imageResource(bitmap))
        }
        builder.build()
    }

    private suspend fun loadState(): SeriesTileState {
        val server = ServerStore.current(this@PriceTileService).selected
            ?: return SeriesTileState.NotConfigured
        val out = withContext(Dispatchers.IO) { ApiClient.priceForecast(server) }
        val vm = (out as? FetchOutcome.Success)?.json?.let { Forecast.parsePrice(it) }
        return when {
            vm != null -> SeriesTileState.Data(vm)
            out is FetchOutcome.Success -> SeriesTileState.NoData
            else -> SeriesTileState.Unreachable
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        scope.coroutineContext[Job]?.cancel()
    }

    companion object {
        private const val REFRESH_INTERVAL_MS = 60L * 60 * 1000 // 60 min, matches the forecast tile/widgets
    }
}
