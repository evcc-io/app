package io.evcc.wear

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/** Mirrors ChartKind in the Android widget's ChartRenderer.kt (#255):
 *  area = solar, stepArea = price, step = CO2. */
enum class ChartKind { AREA, STEP, STEP_AREA }

/**
 * Forecast chart for a tile: line + optional area fill, a 0/max Y axis and
 * local-midnight day dividers with weekday labels - same look as the
 * Android home-screen widget's ChartRenderer (#255), at tile-appropriate
 * size (no space for a time-range caption underneath, so the day labels
 * carry that information instead). Returned as a raw ARGB_8888 bitmap;
 * [TileCommon.imageResource] wraps it as an inline tile resource.
 */
object ChartRenderer {
    private const val W = 440
    private const val H = 170
    private const val PAD_TOP = 8f
    private const val PAD_BOTTOM = 24f
    private const val PAD_LEFT = 30f

    /** [series] is (epoch millis, value), index-aligned and already time-sorted. */
    fun render(series: List<Pair<Long, Double>>, kind: ChartKind, accent: Int): Bitmap {
        val bmp = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888)
        if (series.size < 2) return bmp
        val canvas = Canvas(bmp)
        val values = series.map { it.second }
        val times = series.map { it.first }

        val labelColor = 0x99FFFFFF.toInt()
        val dividerColor = 0x33FFFFFF.toInt()
        val zeroLineColor = 0x40FFFFFF.toInt()
        val fillColor = (accent and 0x00FFFFFF) or 0x33000000

        val axisBottom = minOf(0.0, values.min())
        val maxV = values.max()
        val axisTop = if (maxV <= axisBottom) axisBottom + 1.0 else maxV
        val span = (axisTop - axisBottom).let { if (it <= 0.0) 1.0 else it }

        val plotW = W - PAD_LEFT
        val plotH = H - PAD_TOP - PAD_BOTTOM
        fun x(i: Int) = PAD_LEFT + plotW * (i.toFloat() / (values.size - 1))
        fun y(v: Double) = PAD_TOP + plotH * (1f - ((v - axisBottom) / span).toFloat())
        val baselineY = y(axisBottom)

        // Y axis: 0 line + max label (mirrors ChartRenderer.kt in the widget)
        val axisLabelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = labelColor; textSize = 20f }
        canvas.drawLine(
            PAD_LEFT, y(0.0), W.toFloat(), y(0.0),
            Paint(Paint.ANTI_ALIAS_FLAG).apply { color = zeroLineColor; strokeWidth = 1.5f },
        )
        canvas.drawText(axisLabel(0.0), 2f, y(0.0) + 7f, axisLabelPaint)
        canvas.drawText(axisLabel(axisTop), 2f, PAD_TOP + 16f, axisLabelPaint)

        // day dividers + weekday labels, drawn first (behind the series)
        run {
            val dividerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = dividerColor; strokeWidth = 1.5f }
            val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = labelColor; textSize = 22f }
            val weekday = SimpleDateFormat("EEE", Locale.getDefault())
            val cal = Calendar.getInstance()
            var lastDay = -1
            for (i in values.indices) {
                cal.timeInMillis = times[i]
                val day = cal.get(Calendar.DAY_OF_YEAR)
                if (day != lastDay) {
                    if (lastDay != -1) {
                        val xx = x(i)
                        canvas.drawLine(xx, PAD_TOP, xx, PAD_TOP + plotH, dividerPaint)
                        canvas.drawText(weekday.format(Date(times[i])), xx + 4f, H - 6f, textPaint)
                    }
                    lastDay = day
                }
            }
        }

        if (kind != ChartKind.STEP) {
            val area = if (kind == ChartKind.AREA) {
                areaPath(::x, ::y, values, baselineY)
            } else {
                stepAreaPath(::x, ::y, values, baselineY)
            }
            canvas.drawPath(area, Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; color = fillColor })
        }

        val line = if (kind == ChartKind.AREA) linePath(::x, ::y, values) else stepLinePath(::x, ::y, values)
        canvas.drawPath(
            line,
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.STROKE
                strokeWidth = 5f
                color = accent
                strokeJoin = Paint.Join.ROUND
                strokeCap = Paint.Cap.ROUND
            },
        )
        return bmp
    }

    private fun axisLabel(v: Double): String =
        if (v == v.toLong().toDouble()) v.toLong().toString() else String.format(Locale.getDefault(), "%.1f", v)

    private fun linePath(x: (Int) -> Float, y: (Double) -> Float, values: List<Double>): Path = Path().apply {
        moveTo(x(0), y(values[0]))
        for (i in 1 until values.size) lineTo(x(i), y(values[i]))
    }

    private fun areaPath(x: (Int) -> Float, y: (Double) -> Float, values: List<Double>, baselineY: Float): Path =
        Path().apply {
            moveTo(x(0), baselineY)
            for (i in values.indices) lineTo(x(i), y(values[i]))
            lineTo(x(values.size - 1), baselineY)
            close()
        }

    /** Staircase: horizontal to the next x at the current value, then a vertical jump. */
    private fun stepLinePath(x: (Int) -> Float, y: (Double) -> Float, values: List<Double>): Path = Path().apply {
        moveTo(x(0), y(values[0]))
        for (i in 1 until values.size) {
            lineTo(x(i), y(values[i - 1]))
            lineTo(x(i), y(values[i]))
        }
    }

    private fun stepAreaPath(x: (Int) -> Float, y: (Double) -> Float, values: List<Double>, baselineY: Float): Path =
        Path().apply {
            moveTo(x(0), baselineY)
            lineTo(x(0), y(values[0]))
            for (i in 1 until values.size) {
                lineTo(x(i), y(values[i - 1]))
                lineTo(x(i), y(values[i]))
            }
            lineTo(x(values.size - 1), baselineY)
            close()
        }
}
