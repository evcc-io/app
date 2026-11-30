package io.evcc.wear

import android.content.Context
import androidx.wear.protolayout.DimensionBuilders
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement

sealed interface SeriesTileState {
    data class Data(val vm: SeriesVM) : SeriesTileState
    object NoData : SeriesTileState
    object Unreachable : SeriesTileState
    object NotConfigured : SeriesTileState
}

/**
 * protolayout builder for the price and CO2 tiles (decision 10 follow-up to
 * the solar tile): current value + "now" caption, same shape as
 * [ForecastTileLayout], shared via [TileCommon]. [format] renders a raw
 * price/CO2 value with its unit (see Format.fmtPricePerKWh / fmtCo2).
 */
object SeriesTileLayout {
    fun build(context: Context, state: SeriesTileState, format: (Double) -> String): LayoutElement = when (state) {
        is SeriesTileState.Data -> dataLayout(context, state.vm, format)
        SeriesTileState.NoData -> TileCommon.messageLayout(context, context.getString(R.string.widget_noData_title))
        SeriesTileState.Unreachable -> TileCommon.messageLayout(context, context.getString(R.string.widget_unreachable_title))
        SeriesTileState.NotConfigured -> TileCommon.messageLayout(context, context.getString(R.string.wear_empty_title))
    }

    private fun dataLayout(context: Context, vm: SeriesVM, format: (Double) -> String): LayoutElement {
        val dark = true
        val (value, unit) = splitValueUnit(vm.current?.let(format) ?: "-")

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
                TileCommon.text(context.getString(R.string.widget_now), 12f, Theme.textSecondary(dark)),
            )
        if (vm.series.size >= 2) {
            column.addContent(TileCommon.chartImage())
        }
        return TileCommon.centered(context, column.build())
    }
}
