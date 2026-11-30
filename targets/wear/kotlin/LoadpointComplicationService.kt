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

/**
 * The best (or pinned) loadpoint's charge level/status (docs/watch.md
 * decisions 5/6). "Automatic" picks the first charging loadpoint, else the
 * first connected, else the first - see [ComplicationCommon.autoLoadpoint].
 */
class LoadpointComplicationService : ComplicationDataSourceService() {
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
        val lp = ComplicationCommon.resolveLoadpoint(this, request, site.loadpoints) ?: return ComplicationCommon.noData()
        val m = metric(lp)
        val title = headline(lp, getString(R.string.widget_loadpoint_name))
        return ComplicationCommon.shortText("${m.value}${m.unit}", title)
    }

    override fun getPreviewData(type: ComplicationType): ComplicationData? =
        ComplicationCommon.shortText("72%", getString(R.string.widget_loadpoint_name))

    override fun onDestroy() {
        super.onDestroy()
        scope.coroutineContext[Job]?.cancel()
    }
}
