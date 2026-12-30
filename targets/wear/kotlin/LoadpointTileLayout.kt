package io.evcc.wear

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.wear.protolayout.ColorBuilders
import androidx.wear.protolayout.DeviceParametersBuilders.DeviceParameters
import androidx.wear.protolayout.DimensionBuilders
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement
import androidx.wear.protolayout.ResourceBuilders
import java.nio.ByteBuffer
import java.text.DateFormat
import java.util.Date

/**
 * Loadpoint tile with the elements of the small iOS loadpoint widget, centred
 * for the round screen: name and status, the value with the charge level bar,
 * power and mode at the bottom.
 */
object LoadpointTileLayout {
    private const val BAR_ID = "bar"
    private const val OFFLINE_ID = "offline"
    private const val WHITE = Theme.TEXT_PRIMARY
    private const val GRAY = Theme.GRAY_MEDIUM

    fun build(context: Context, state: LoadpointTileState, device: DeviceParameters): LayoutElement = when (state) {
        is LoadpointTileState.Data -> dataLayout(context, state, contentWidth(device))
        LoadpointTileState.NoData -> TileCommon.messageLayout(context, context.getString(R.string.widget_noData_title))
        LoadpointTileState.Unreachable -> TileCommon.messageLayout(context, context.getString(R.string.widget_unreachable_title))
        LoadpointTileState.NotConfigured -> TileCommon.messageLayout(context, context.getString(R.string.watch_empty_title))
    }

    /** Widest block of this height that clears the round bezel. */
    private fun contentWidth(device: DeviceParameters): Float = device.screenWidthDp * 0.74f

    // Tiles fetch images separately and only know the version, so it carries what the bar shows.
    fun resourcesVersion(state: LoadpointTileState): String {
        val bar = (state as? LoadpointTileState.Data)?.let { barStyle(it) } ?: return "icons"
        return listOf("bar", bar.fill, bar.heating, bar.connected, bar.striped).joinToString("|")
    }

    /** Gray and without stripes while the values are stale. */
    private fun barStyle(state: LoadpointTileState.Data): ProgressBar.Style? =
        ProgressBar.style(state.lp)?.let { if (state.staleSince != null) it.copy(connected = false, striped = false) else it }

    fun resources(version: String, device: DeviceParameters): ResourceBuilders.Resources {
        val resources = ResourceBuilders.Resources.Builder().setVersion(version).addIdToImageMapping(
            OFFLINE_ID,
            ResourceBuilders.ImageResource.Builder()
                .setAndroidResourceByResId(
                    ResourceBuilders.AndroidImageResourceByResId.Builder().setResourceId(R.drawable.ic_offline).build(),
                )
                .build(),
        )
        val parts = version.split("|")
        if (parts.size == 5) {
            val style = ProgressBar.Style(parts[1].toFloat(), parts[2].toBoolean(), parts[3].toBoolean(), parts[4].toBoolean())
            resources.addIdToImageMapping(BAR_ID, barImage(style, contentWidth(device), device.screenDensity))
        }
        return resources.build()
    }

    private fun barImage(style: ProgressBar.Style, widthDp: Float, density: Float): ResourceBuilders.ImageResource {
        // Opaque on the tile's black background.
        val bitmap = Bitmap.createBitmap((widthDp * density).toInt(), (ProgressBar.HEIGHT_DP * density).toInt(), Bitmap.Config.RGB_565)
        ProgressBar.draw(Canvas(bitmap), bitmap.width.toFloat(), density, style)
        val data = ByteBuffer.allocate(bitmap.byteCount).also { bitmap.copyPixelsToBuffer(it) }.array()
        return ResourceBuilders.ImageResource.Builder()
            .setInlineResource(
                ResourceBuilders.InlineImageResource.Builder()
                    .setData(data)
                    .setWidthPx(bitmap.width)
                    .setHeightPx(bitmap.height)
                    .setFormat(ResourceBuilders.IMAGE_FORMAT_RGB_565)
                    .build(),
            )
            .build()
    }

    private fun spacer(dp: Float) = LayoutElementBuilders.Spacer.Builder().setHeight(DimensionBuilders.dp(dp)).build()

    /** Value in white, followed by its unit (and more) smaller and gray on the same baseline. */
    private fun valueWithUnit(value: String, unit: String, valueSp: Float, unitSp: Float): LayoutElement {
        fun span(text: String, sp: Float, color: Int) = LayoutElementBuilders.SpanText.Builder()
            .setText(text)
            .setFontStyle(
                LayoutElementBuilders.FontStyle.Builder()
                    .setSize(DimensionBuilders.sp(sp))
                    .setColor(ColorBuilders.argb(color))
                    .setWeight(LayoutElementBuilders.FONT_WEIGHT_BOLD)
                    .build(),
            )
            .build()
        return LayoutElementBuilders.Spannable.Builder()
            .setMaxLines(1)
            .addSpan(span(value, valueSp, WHITE))
            .addSpan(span(" $unit", unitSp, GRAY))
            .build()
    }

    /** Status texts are long in some languages: two lines. */
    private fun statusText(context: Context, st: LpStatus, heating: Boolean, stale: Boolean): LayoutElement =
        LayoutElementBuilders.Text.Builder()
            .setText(statusLabel(context, st, heating))
            .setMaxLines(2)
            .setMultilineAlignment(LayoutElementBuilders.TEXT_ALIGN_CENTER)
            .setOverflow(LayoutElementBuilders.TEXT_OVERFLOW_ELLIPSIZE_END)
            .setFontStyle(
                LayoutElementBuilders.FontStyle.Builder()
                    .setSize(DimensionBuilders.sp(12f))
                    .setColor(ColorBuilders.argb(Theme.statusColor(st.active && !stale, heating)))
                    .setWeight(LayoutElementBuilders.FONT_WEIGHT_MEDIUM)
                    .build(),
            )
            .build()

    /** Power and mode, one text so that they share the baseline. */
    private fun powerAndMode(context: Context, lp: Loadpoint): LayoutElement {
        val (power, unit) = Format.fmtW(lp.chargePower ?: 0.0).split(" ")
        val mode = lp.mode?.takeIf { smartModeServer(lp) }?.let { "    " + modeLabel(context, it, lp, showAlwaysCharge = it == "smart" && alwaysChargeActive(lp)) }
        return valueWithUnit(power, unit + mode.orEmpty(), 16f, 12f)
    }

    /** Takes the place of power and mode, which are outdated first. */
    private fun offlineSince(staleSince: Long): LayoutElement =
        LayoutElementBuilders.Row.Builder()
            .setVerticalAlignment(LayoutElementBuilders.VERTICAL_ALIGN_CENTER)
            .addContent(
                LayoutElementBuilders.Image.Builder()
                    .setResourceId(OFFLINE_ID)
                    .setWidth(DimensionBuilders.dp(16f))
                    .setHeight(DimensionBuilders.dp(16f))
                    .setColorFilter(LayoutElementBuilders.ColorFilter.Builder().setTint(ColorBuilders.argb(GRAY)).build())
                    .build(),
            )
            .addContent(LayoutElementBuilders.Spacer.Builder().setWidth(DimensionBuilders.dp(6f)).build())
            .addContent(TileCommon.text(staleTime(staleSince), 12f, GRAY, bold = true))
            .build()

    /** Time of day, or the date once it is older than a day. */
    private fun staleTime(millis: Long): String {
        val recent = System.currentTimeMillis() - millis < 24 * 60 * 60 * 1000L
        val format = if (recent) DateFormat.getTimeInstance(DateFormat.SHORT) else DateFormat.getDateInstance(DateFormat.SHORT)
        return format.format(Date(millis))
    }

    private fun dataLayout(context: Context, state: LoadpointTileState.Data, width: Float): LayoutElement {
        val lp = state.lp
        val m = metric(lp)
        val column = LayoutElementBuilders.Column.Builder()
            .setWidth(DimensionBuilders.dp(width))
            .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
            .addContent(TileCommon.text(headline(lp, context.getString(R.string.widget_loadpoint_name)), 16f, WHITE, bold = true))
            .addContent(spacer(1f))
            .addContent(statusText(context, status(lp), lp.chargerFeatureHeating, state.staleSince != null))
            .addContent(spacer(4f))
            .addContent(valueWithUnit(m.value, m.unit, 34f, 16f))
        if (ProgressBar.style(lp) != null) {
            column.addContent(spacer(2f)).addContent(
                LayoutElementBuilders.Image.Builder()
                    .setResourceId(BAR_ID)
                    .setWidth(DimensionBuilders.dp(width))
                    .setHeight(DimensionBuilders.dp(ProgressBar.HEIGHT_DP))
                    .build(),
            )
        }
        column.addContent(spacer(8f)).addContent(state.staleSince?.let { offlineSince(it) } ?: powerAndMode(context, lp))

        return TileCommon.centered(context, column.build(), state.index)
    }
}
