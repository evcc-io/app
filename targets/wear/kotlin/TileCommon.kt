package io.evcc.wear

import android.content.Context
import android.graphics.Bitmap
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.ColorBuilders
import androidx.wear.protolayout.DimensionBuilders
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement
import androidx.wear.protolayout.ModifiersBuilders
import androidx.wear.protolayout.ResourceBuilders
import java.nio.ByteBuffer

/** Shared protolayout building blocks for the forecast tiles (decision 10):
 *  whole-tile tap into [MainActivity], the plain-text message shown for
 *  every non-data state, and the forecast chart image (ChartRenderer).
 *  Used by ForecastTileLayout (solar) and SeriesTileLayout (price/CO2). */
object TileCommon {
    /** Resource id the layout's chart [LayoutElementBuilders.Image] and the
     *  service's `onTileResourcesRequest` mapping must agree on. */
    const val CHART_RESOURCE_ID = "chart"

    /** Wraps a [ChartRenderer] bitmap as an inline tile image resource -
     *  tiles have no file/URI resource option for a bitmap generated at
     *  request time, only this raw-pixel form (ARGB_8888, row-major). */
    fun imageResource(bitmap: Bitmap): ResourceBuilders.ImageResource {
        val buffer = ByteBuffer.allocate(bitmap.byteCount)
        bitmap.copyPixelsToBuffer(buffer)
        return ResourceBuilders.ImageResource.Builder()
            .setInlineResource(
                ResourceBuilders.InlineImageResource.Builder()
                    .setData(buffer.array())
                    .setWidthPx(bitmap.width)
                    .setHeightPx(bitmap.height)
                    .setFormat(ResourceBuilders.IMAGE_FORMAT_ARGB_8888)
                    .build(),
            )
            .build()
    }

    /** A resources version that changes once per [refreshIntervalMs] - tile
     *  resources are cached by this string, so a constant one would leave
     *  the chart bitmap stuck on its first render forever instead of
     *  refreshing alongside the layout's value/caption text. */
    fun resourcesVersion(refreshIntervalMs: Long): String =
        (System.currentTimeMillis() / refreshIntervalMs).toString()

    /** The chart under a tile's value/caption - sized to be the tile's
     *  dominant element rather than a thin accent strip, and [CONTENT_SCALE_MODE_FIT]
     *  (not fill-bounds) so its axis/weekday labels aren't stretched out of shape. */
    fun chartImage(): LayoutElement =
        LayoutElementBuilders.Image.Builder()
            .setResourceId(CHART_RESOURCE_ID)
            .setWidth(DimensionBuilders.expand())
            .setHeight(DimensionBuilders.dp(64f))
            .setContentScaleMode(LayoutElementBuilders.CONTENT_SCALE_MODE_FIT)
            .build()

    fun openAppClickable(context: Context): ModifiersBuilders.Clickable =
        ModifiersBuilders.Clickable.Builder()
            .setId("open_app")
            .setOnClick(
                ActionBuilders.LaunchAction.Builder()
                    .setAndroidActivity(
                        ActionBuilders.AndroidActivity.Builder()
                            .setPackageName(context.packageName)
                            .setClassName(MainActivity::class.java.name)
                            .build(),
                    )
                    .build(),
            )
            .build()

    fun text(value: String, sizeSp: Float, color: Int, bold: Boolean = false): LayoutElementBuilders.Text =
        LayoutElementBuilders.Text.Builder()
            .setText(value)
            .setMaxLines(1)
            .setFontStyle(
                LayoutElementBuilders.FontStyle.Builder()
                    .setSize(DimensionBuilders.sp(sizeSp))
                    .setColor(ColorBuilders.argb(color))
                    .setWeight(if (bold) LayoutElementBuilders.FONT_WEIGHT_BOLD else LayoutElementBuilders.FONT_WEIGHT_NORMAL)
                    .build(),
            )
            .build()

    /**
     * Fills the tile and centers [content] both ways - `Column`/`Row` alone
     * only stack children from the top-left, they don't center them, so
     * every tile needs this to avoid lopsided content on the round face.
     */
    fun centered(context: Context, content: LayoutElement): LayoutElement =
        LayoutElementBuilders.Box.Builder()
            .setWidth(DimensionBuilders.expand())
            .setHeight(DimensionBuilders.expand())
            .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
            .setVerticalAlignment(LayoutElementBuilders.VERTICAL_ALIGN_CENTER)
            .setModifiers(ModifiersBuilders.Modifiers.Builder().setClickable(openAppClickable(context)).build())
            .addContent(content)
            .build()

    fun messageLayout(context: Context, message: String): LayoutElement =
        centered(context, text(message, 14f, Theme.textSecondary(true)))
}
