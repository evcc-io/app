package io.evcc.wear

import android.util.Base64
import java.net.ConnectException
import java.net.HttpURLConnection
import java.net.NoRouteToHostException
import java.net.SocketTimeoutException
import java.net.URL
import java.net.URLEncoder
import java.net.UnknownHostException
import java.util.concurrent.ConcurrentHashMap

sealed interface FetchOutcome {
    data class Success(val json: String) : FetchOutcome
    object NoData : FetchOutcome   // reachable, but the jq slice is null / empty
    object Failure : FetchOutcome  // network or auth error
}

/**
 * Minimal evcc API client: GET jq slices of /api/state and POST actions, with
 * optional basic auth. Core logic ported verbatim from
 * targets/android-widget/kotlin/ApiClient.kt (widget #255), operating on the
 * phone-synced [SyncedServer] (see ServerStore.kt).
 * Runs on a background thread (call from a coroutine).
 *
 * Tries [SyncedServer.fallbackUrl] (the IP the phone resolved a `.local` host
 * to) when the primary URL is unreachable, same contract as the iOS watch app's
 * ApiClient.swift / ServerRoutes (evcc-io/app#349): [ServerRoutes] remembers
 * which one answered last so a failing `.local` name isn't retried every poll.
 */
object ApiClient {
    private const val TIMEOUT_MS = 15_000

    /** Base URLs to try in order: the one that worked last, first. */
    private fun bases(server: SyncedServer): List<Pair<String, Boolean>> {
        val primary = server.url.trimEnd('/') to false
        val fallback = server.fallbackUrl?.takeIf { it.isNotBlank() }?.trimEnd('/') ?: return listOf(primary)
        return if (ServerRoutes.prefersFallback(server)) {
            listOf(fallback to true, primary)
        } else {
            listOf(primary, fallback to true)
        }
    }

    /** Errors where the other URL of the server may still work. */
    private fun isUnreachable(e: Exception): Boolean = when (e) {
        is UnknownHostException, is ConnectException, is SocketTimeoutException, is NoRouteToHostException -> true
        else -> false
    }

    // evcc blocks remote logins after 10 failures per minute: after a 401/429,
    // pause requests to that server for a minute instead of adding to it. Same
    // as targets/android-widget/kotlin/ApiClient.kt (#255) - more important
    // here since the app polls every 10s instead of every 30min.
    private val backoffUntil = ConcurrentHashMap<String, Long>()

    // Keyed by id, not the (possibly-switching) base URL, so backoff stays
    // stable regardless of which candidate is currently preferred.
    private fun backoffKey(server: SyncedServer) = "${server.id}|${server.username}"

    private fun backedOff(server: SyncedServer) =
        System.currentTimeMillis() < (backoffUntil[backoffKey(server)] ?: 0L)

    private fun status(conn: HttpURLConnection, server: SyncedServer): Int {
        val code = conn.responseCode
        if (code == 401 || code == 429) {
            backoffUntil[backoffKey(server)] = System.currentTimeMillis() + 60_000
        }
        return code
    }

    private fun authorize(conn: HttpURLConnection, server: SyncedServer) {
        if (server.authRequired && !server.username.isNullOrEmpty() && server.password != null) {
            val token = Base64.encodeToString(
                "${server.username}:${server.password}".toByteArray(),
                Base64.NO_WRAP,
            )
            conn.setRequestProperty("Authorization", "Basic $token")
        }
    }

    /** GET /api/state?jq=<jq>. Returns the raw response body on success. */
    fun fetch(server: SyncedServer, jq: String): FetchOutcome {
        if (backedOff(server)) return FetchOutcome.Failure
        val candidates = bases(server)
        candidates.forEachIndexed { i, (base, isFallback) ->
            val url = "$base/api/state?jq=" + URLEncoder.encode(jq, "UTF-8")
            try {
                val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                    connectTimeout = TIMEOUT_MS
                    readTimeout = TIMEOUT_MS
                    requestMethod = "GET"
                    authorize(this, server)
                }
                try {
                    if (status(conn, server) !in 200..299) return FetchOutcome.Failure
                    if (candidates.size > 1) ServerRoutes.record(server, isFallback)
                    val body = conn.inputStream.bufferedReader().use { it.readText() }.trim()
                    return if (body.isEmpty() || body == "null" || body == "[]" || body == "{}") {
                        FetchOutcome.NoData
                    } else {
                        FetchOutcome.Success(body)
                    }
                } finally {
                    conn.disconnect()
                }
            } catch (e: Exception) {
                if (i == candidates.lastIndex || !isUnreachable(e)) return FetchOutcome.Failure
            }
        }
        return FetchOutcome.Failure
    }

    /** GET the site overview (production, consumption, grid, battery, loadpoints). */
    fun site(server: SyncedServer): FetchOutcome = fetch(server, SiteState.JQ)

    /** GET the solar forecast (today remaining, tomorrow), see Forecast.kt. */
    fun forecast(server: SyncedServer): FetchOutcome = fetch(server, Forecast.SOLAR_JQ)

    /** GET solar + price + co2 forecasts in one call, for the forecast page. */
    fun forecastAll(server: SyncedServer): FetchOutcome = fetch(server, Forecast.ALL_JQ)

    /** GET the grid import price forecast, for the price tile. */
    fun priceForecast(server: SyncedServer): FetchOutcome = fetch(server, Forecast.PRICE_JQ)

    /** GET the CO2 forecast, for the CO2 tile. */
    fun co2Forecast(server: SyncedServer): FetchOutcome = fetch(server, Forecast.CO2_JQ)

    /** POST to an API path, e.g. "/api/loadpoints/1/mode/pv". Returns success. */
    fun post(server: SyncedServer, path: String): Boolean {
        if (backedOff(server)) return false
        val p = if (path.startsWith("/")) path else "/$path"
        val candidates = bases(server)
        candidates.forEachIndexed { i, (base, isFallback) ->
            try {
                val conn = (URL(base + p).openConnection() as HttpURLConnection).apply {
                    connectTimeout = TIMEOUT_MS
                    readTimeout = TIMEOUT_MS
                    requestMethod = "POST"
                    authorize(this, server)
                }
                try {
                    val ok = status(conn, server) in 200..299
                    if (ok && candidates.size > 1) ServerRoutes.record(server, isFallback)
                    return ok
                } finally {
                    conn.disconnect()
                }
            } catch (e: Exception) {
                if (i == candidates.lastIndex || !isUnreachable(e)) return false
            }
        }
        return false
    }

    /** POST loadpoint mode. `index` is the 0-based UI index; the API path is 1-based. */
    fun setMode(server: SyncedServer, index: Int, mode: String): Boolean =
        post(server, "/api/loadpoints/${index + 1}/mode/$mode")

    /** POST loadpoint always-charge ("off"/"on"/"once"). `index` is the 0-based UI index. */
    fun setAlwaysCharge(server: SyncedServer, index: Int, value: String): Boolean =
        post(server, "/api/loadpoints/${index + 1}/alwayscharge/$value")
}

/**
 * Remembers per server whether its fallback URL answered last, so a failing
 * `.local` name isn't retried on every poll. Mirrors ServerRoutes (iOS,
 * targets/_shared/ApiClient.swift, evcc-io/app#349).
 */
private object ServerRoutes {
    private val useFallback = ConcurrentHashMap.newKeySet<String>()

    fun prefersFallback(server: SyncedServer): Boolean = server.id in useFallback

    fun record(server: SyncedServer, fallback: Boolean) {
        if (fallback) useFallback.add(server.id) else useFallback.remove(server.id)
    }
}
