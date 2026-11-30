package io.evcc.wear

import android.content.Context
import androidx.wear.protolayout.DimensionBuilders
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement

/**
 * protolayout builder for the solar forecast tile (decision 10). Same shape
 * as the removed LoadpointTileLayout: single-column, centered, whole tile
 * tappable into [MainActivity]. Shares its clickable/text/message-state
 * building blocks with [SeriesTileLayout] (price/CO2) via [TileCommon].
 */
object ForecastTileLayout {
    fun build(context: Context, state: ForecastTileState): LayoutElement = when (state) {
        is ForecastTileState.Data -> dataLayout(context, state.vm)
        ForecastTileState.NoData -> TileCommon.messageLayout(context, context.getString(R.string.widget_noData_title))
        ForecastTileState.Unreachable -> TileCommon.messageLayout(context, context.getString(R.string.widget_unreachable_title))
        ForecastTileState.NotConfigured -> TileCommon.messageLayout(context, context.getString(R.string.wear_empty_title))
    }

    private fun dataLayout(context: Context, vm: SolarVM): LayoutElement {
        val dark = true
        val (value, unit) = splitValueUnit(Format.fmtWh(vm.todayRemainingWh))

        val column = LayoutElementBuilders.Column.Builder()
            .setWidth(DimensionBuilders.expand())
            .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
            .addContent(
                LayoutElementBuilders.Row.Builder()
                    .addContent(TileCommon.text(value, 28f, Theme.textPrimary(dark), bold = true))
                    .addContent(TileCommon.text(" $unit", 13f, Theme.textSecondary(dark)))
                    .build(),
            )
            .addContent(
                TileCommon.text(context.getString(R.string.widget_solar_remaining), 12f, Theme.textSecondary(dark)),
            )
        if (vm.series.size >= 2) {
            column.addContent(TileCommon.chartImage())
        }
        return TileCommon.centered(context, column.build())
    }
}
