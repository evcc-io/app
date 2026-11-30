package io.evcc.wear

import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceService
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Current solar production (docs/watch.md decision 6). */
class SolarComplicationService : ComplicationDataSourceService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onComplicationRequest(request: ComplicationRequest, listener: ComplicationDataSourceService.ComplicationRequestListener) {
        scope.launch {
            val data = load(request)
            listener.onComplicationData(data)
        }
    }

    private suspend fun load(request: ComplicationRequest): ComplicationData {
        val server = ComplicationCommon.resolveServer(this, request) ?: return ComplicationCommon.noData()
        val out = withContext(Dispatchers.IO) { ApiClient.site(server) }
        val site = (out as? FetchOutcome.Success)?.json?.let { SiteState.parse(it) } ?: return ComplicationCommon.noData()
        val pv = site.pvPower ?: return ComplicationCommon.noData()
        return ComplicationCommon.shortText(Format.fmtW(pv), getString(R.string.wear_flow_pv))
    }

    override fun getPreviewData(type: ComplicationType): ComplicationData? =
        ComplicationCommon.shortText("3.2 kW", getString(R.string.wear_flow_pv))

    override fun onDestroy() {
        super.onDestroy()
        scope.coroutineContext[Job]?.cancel()
    }
}
