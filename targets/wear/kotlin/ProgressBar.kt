package io.evcc.wear

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path

/**
 * Charge level bar of the loadpoint page and tile, striped while charging.
 * Port of ProgressBar.swift (Apple Watch app, evcc-io/app#349). Plain Canvas
 * so the app draws it live and the tile as an image.
 */
object ProgressBar {
    const val HEIGHT_DP = 6f
    const val STRIPE_PERIOD_MS = 600
    private const val BAND_DP = 5f

    /** What to draw; null when there is neither a charge level nor charging. */
    data class Style(val fill: Float, val heating: Boolean, val connected: Boolean, val striped: Boolean)

    fun style(lp: Loadpoint): Style? {
        val active = status(lp).active
        val fill = metric(lp).fill ?: if (active) 1.0 else return null
        return Style(fill.coerceIn(0.0, 1.0).toFloat(), lp.chargerFeatureHeating, lp.connected, active)
    }

    /** [phase] 0..1 slides the stripes right by one period. */
    fun draw(canvas: Canvas, width: Float, density: Float, style: Style, phase: Float = 0f) {
        val h = HEIGHT_DP * density
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        paint.color = Theme.TRACK
        canvas.drawRoundRect(0f, 0f, width, h, h / 2, h / 2, paint)

        val fillWidth = width * style.fill
        if (fillWidth <= 0f) return
        paint.color = Theme.statusColor(style.connected, style.heating)
        canvas.save()
        canvas.clipPath(Path().apply { addRoundRect(0f, 0f, fillWidth, h, h / 2, h / 2, Path.Direction.CW) })
        canvas.drawRect(0f, 0f, fillWidth, h, paint)
        if (style.striped) {
            paint.color = Theme.barStripe(style.heating)
            val band = BAND_DP * density
            var x = -h - band * 2 + phase * band * 2
            while (x < fillWidth) {
                // Slanted like the web UI's bar: top left to bottom right.
                canvas.drawPath(
                    Path().apply {
                        moveTo(x, 0f); lineTo(x + band, 0f); lineTo(x + h + band, h); lineTo(x + h, h); close()
                    },
                    paint,
                )
                x += band * 2
            }
        }
        canvas.restore()
    }
}
