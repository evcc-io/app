package io.evcc.wear

import android.app.PendingIntent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.drawable.Icon
import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.NoDataComplicationData
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import androidx.wear.watchface.complications.datasource.SuspendingComplicationDataSourceService

/** Home battery charge level (docs/watch.md decision 6). */
class BatteryComplicationService : SuspendingComplicationDataSourceService() {
    override suspend fun onComplicationRequest(request: ComplicationRequest): ComplicationData {
        val server = ComplicationCommon.resolveServer(this, request) ?: return NoDataComplicationData()
        val (site, staleSince) = ComplicationCommon.loadSite(this, server) ?: return NoDataComplicationData()
        val soc = site.batterySoc ?: return NoDataComplicationData()
        val tap = ComplicationCommon.tapAction(this, request, server, SiteViewModel.OVERVIEW)
        return gauge(request.complicationType, soc, staleSince != null, tap)
    }

    private fun gauge(type: ComplicationType, soc: Double, stale: Boolean = false, tapAction: PendingIntent? = null) =
        ComplicationCommon.gauge(
            this, type, soc / 100, Format.fmtPercentage(soc), batteryIcon(soc),
            getString(R.string.watch_flow_battery), stale, tapAction,
        )

    /** Battery outline filled to the charge level, same geometry as in [FlowRow]. */
    private fun batteryIcon(soc: Double): Icon {
        val size = 96
        val unit = size / 48f
        val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        getDrawable(R.drawable.ic_evcc_battery)?.apply { setBounds(0, 0, size, size) }?.draw(canvas)
        val top = 38 - soc.coerceIn(0.0, 100.0).toFloat() * 0.22f
        canvas.drawRect(18 * unit, top * unit, 30 * unit, 38 * unit, Paint().apply { color = Color.WHITE })
        return Icon.createWithBitmap(bitmap)
    }

    override fun getPreviewData(type: ComplicationType): ComplicationData? = gauge(type, 94.0)
}
