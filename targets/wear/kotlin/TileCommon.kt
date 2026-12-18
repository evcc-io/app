package io.evcc.wear

import android.content.Context
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.ColorBuilders
import androidx.wear.protolayout.DimensionBuilders
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement
import androidx.wear.protolayout.ModifiersBuilders

/** Shared protolayout building blocks for the tiles: whole-tile tap into
 *  [MainActivity], text, and the plain-text message shown for every
 *  non-data state. */
object TileCommon {
    /** Opens the app, on the loadpoint with this API index if given. */
    private fun openApp(context: Context, loadpoint: Int?): ModifiersBuilders.Clickable =
        ModifiersBuilders.Clickable.Builder()
            .setId("open_app")
            .setOnClick(
                ActionBuilders.LaunchAction.Builder()
                    .setAndroidActivity(
                        ActionBuilders.AndroidActivity.Builder()
                            .setPackageName(context.packageName)
                            .setClassName(MainActivity::class.java.name)
                            .apply { if (loadpoint != null) addKeyToExtraMapping(MainActivity.EXTRA_LOADPOINT, ActionBuilders.intExtra(loadpoint)) }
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
    fun centered(context: Context, content: LayoutElement, loadpoint: Int? = null): LayoutElement =
        LayoutElementBuilders.Box.Builder()
            .setWidth(DimensionBuilders.expand())
            .setHeight(DimensionBuilders.expand())
            .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
            .setVerticalAlignment(LayoutElementBuilders.VERTICAL_ALIGN_CENTER)
            .setModifiers(ModifiersBuilders.Modifiers.Builder().setClickable(openApp(context, loadpoint)).build())
            .addContent(content)
            .build()

    fun messageLayout(context: Context, message: String): LayoutElement =
        centered(context, text(message, 14f, Theme.TEXT_SECONDARY))
}
