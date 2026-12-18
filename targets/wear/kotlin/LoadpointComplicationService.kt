package io.evcc.wear

import android.graphics.drawable.Icon
import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.NoDataComplicationData
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import androidx.wear.watchface.complications.datasource.SuspendingComplicationDataSourceService

/**
 * The picked loadpoint's charge level or temperature (docs/watch.md decisions
 * 5/6). Without one: charged energy while a vehicle is connected, else a dash.
 * A slot never set up falls back to [ComplicationCommon.autoLoadpoint].
 */
class LoadpointComplicationService : SuspendingComplicationDataSourceService() {
    override suspend fun onComplicationRequest(request: ComplicationRequest): ComplicationData {
        val server = ComplicationCommon.resolveServer(this, request) ?: return NoDataComplicationData()
        val (site, staleSince) = ComplicationCommon.loadSite(this, server) ?: return NoDataComplicationData()
        val lp = ComplicationCommon.resolveLoadpoint(this, request, site.loadpoints) ?: return NoDataComplicationData()
        val m = metric(lp)
        val heating = lp.chargerFeatureHeating
        val hasLevel = (lp.vehicleSoc ?: 0.0) > 0
        val value = when {
            hasLevel && !heating -> Format.fmtPercentage(lp.vehicleSoc ?: 0.0)
            // No space before the unit: short texts are limited to 7 characters.
            hasLevel || (lp.connected && !heating) -> "${m.value}${m.unit}"
            else -> "–"
        }
        return ComplicationCommon.gauge(
            this,
            request.complicationType,
            m.fill,
            value,
            Icon.createWithResource(this, if (heating) R.drawable.ic_evcc_heater else R.drawable.ic_evcc_car),
            headline(lp, getString(R.string.widget_loadpoint_name)),
            staleSince != null,
            ComplicationCommon.tapAction(this, request, server, site.loadpoints.indexOfFirst { it === lp }),
        )
    }

    override fun getPreviewData(type: ComplicationType): ComplicationData? = ComplicationCommon.gauge(
        this,
        type,
        0.72,
        Format.fmtPercentage(72.0),
        Icon.createWithResource(this, R.drawable.ic_evcc_car),
        getString(R.string.widget_loadpoint_name),
    )
}
