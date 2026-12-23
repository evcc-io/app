package __ANDROID_PACKAGE__.widget

import android.util.Base64
import android.webkit.CookieManager
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.ConcurrentHashMap

sealed interface FetchOutcome {
    data class Success(val json: String) : FetchOutcome
    object LoginRequired : FetchOutcome
    object NoData : FetchOutcome   // reachable, but the jq slice is null / empty
    object Failure : FetchOutcome  // network or auth error
}

/**
 * GET jq slices of /api/state and POST actions, with optional basic auth and
 * WebView login. Runs on a background thread (call from a coroutine / worker).
 */
object ApiClient {
    private const val TIMEOUT_MS = 15_000

    private fun base(server: StoredServer): String = server.url.trimEnd('/')

    // evcc blocks remote logins after 10 failures per minute: after a basic auth 401 or a 429,
    // pause requests to that server for a minute instead of adding to it
    private val backoffUntil = ConcurrentHashMap<String, Long>()

    private fun backoffKey(server: StoredServer) = "${base(server)}|${server.username}"

    private fun backedOff(server: StoredServer) =
        System.currentTimeMillis() < (backoffUntil[backoffKey(server)] ?: 0L)

    // Same UA suffix as the app's WebView (utils/constants.ts)
    private val USER_AGENT = "evcc/${__ANDROID_PACKAGE__.BuildConfig.VERSION_NAME}"

    private fun applyHeaders(conn: HttpURLConnection, server: StoredServer) {
        conn.setRequestProperty("User-Agent", USER_AGENT)
        if (server.externalAuth) {
            // Glance runs in the app process. Let WebView select cookies for this exact URL.
            conn.instanceFollowRedirects = false
            conn.useCaches = false
            CookieManager.getInstance().getCookie(conn.url.toString())?.let {
                conn.setRequestProperty("Cookie", it)
            }
        }
        if (server.authRequired && !server.username.isNullOrEmpty() && server.password != null) {
            val token = Base64.encodeToString(
                "${server.username}:${server.password}".toByteArray(),
                Base64.NO_WRAP,
            )
            conn.setRequestProperty("Authorization", "Basic $token")
        }
    }

    /** GET /api/state?jq=<jq>. Returns the raw response body on success. */
    fun fetch(server: StoredServer, jq: String): FetchOutcome =
        request(server, "GET", "/api/state?jq=" + URLEncoder.encode(jq, "UTF-8"))

    fun post(server: StoredServer, path: String): FetchOutcome =
        request(server, "POST", "/" + path.trimStart('/'))

    private fun request(server: StoredServer, method: String, path: String): FetchOutcome {
        if (backedOff(server)) return FetchOutcome.Failure
        return runCatching {
            val conn = (URL(base(server) + path).openConnection() as HttpURLConnection).apply {
                connectTimeout = TIMEOUT_MS
                readTimeout = TIMEOUT_MS
                requestMethod = method
                applyHeaders(this, server)
            }
            try {
                val code = conn.responseCode
                if (server.externalAuth) {
                    // The proxy can renew or expire the login on an API response.
                    conn.headerFields["Set-Cookie"]?.forEach {
                        CookieManager.getInstance().setCookie(conn.url.toString(), it)
                    }
                    if (code in 300..399 || code == 401 || code == 403) return FetchOutcome.LoginRequired
                }
                if (code == 401 || code == 429) {
                    backoffUntil[backoffKey(server)] = System.currentTimeMillis() + 60_000
                }
                if (code !in 200..299) return FetchOutcome.Failure
                if (method == "POST" && !server.externalAuth) return FetchOutcome.Success("")
                // Some proxies return a login form with 200, even on a mode change.
                if (server.externalAuth && conn.contentType?.startsWith("text/html", ignoreCase = true) == true) {
                    return FetchOutcome.LoginRequired
                }
                val body = conn.inputStream.bufferedReader().use { it.readText() }.trim()
                if (server.externalAuth && body.startsWith('<')) return FetchOutcome.LoginRequired
                if (method == "GET" && (body.isEmpty() || body == "null" || body == "[]" || body == "{}")) {
                    FetchOutcome.NoData
                } else {
                    FetchOutcome.Success(body)
                }
            } finally {
                conn.disconnect()
            }
        }.getOrDefault(FetchOutcome.Failure)
    }

    /** Loadpoint titles for the widget config picker, index-aligned to .loadpoints[]. */
    fun loadpointTitles(json: String): List<String> {
        return runCatching {
            val arr = org.json.JSONArray(json)
            (0 until arr.length()).map { i ->
                arr.optString(i).takeIf { it.isNotEmpty() && it != "null" } ?: "Loadpoint ${i + 1}"
            }
        }.getOrDefault(emptyList())
    }
}

/** Subset of /api/state .loadpoints[].ui used by the widget (see Loadpoint.swift). */
data class LoadpointUi(val minTemp: Double?, val maxTemp: Double?)

/** Subset of /api/state .loadpoints[] used by the widget (see Loadpoint.swift). */
data class Loadpoint(
    val title: String?,
    val vehicleTitle: String?,
    val vehicleSoc: Double?,
    val effectiveLimitSoc: Double?,
    val chargePower: Double?,
    val sessionEnergy: Double?,
    val chargedEnergy: Double?,
    val mode: String?,
    val alwaysCharge: String?,
    val charging: Boolean,
    val connected: Boolean,
    val enabled: Boolean,
    val chargerFeatureHeating: Boolean,
    val chargerFeatureSwitchDevice: Boolean,
    val chargerFeatureContinuous: Boolean,
    val ui: LoadpointUi?,
) {
    companion object {
        fun parse(json: String): Loadpoint? = runCatching {
            val o = JSONObject(json)
            fun d(k: String) = if (o.has(k) && !o.isNull(k)) o.optDouble(k) else null
            val ui = o.optJSONObject("ui")?.let {
                fun uiD(k: String) = if (it.has(k) && !it.isNull(k)) it.optDouble(k) else null
                LoadpointUi(minTemp = uiD("minTemp"), maxTemp = uiD("maxTemp"))
            }
            Loadpoint(
                title = o.optString("title").takeIf { it.isNotEmpty() },
                vehicleTitle = o.optString("vehicleTitle").takeIf { it.isNotEmpty() },
                vehicleSoc = d("vehicleSoc"),
                effectiveLimitSoc = d("effectiveLimitSoc"),
                chargePower = d("chargePower"),
                sessionEnergy = d("sessionEnergy"),
                chargedEnergy = d("chargedEnergy"),
                mode = o.optString("mode").takeIf { it.isNotEmpty() },
                alwaysCharge = if (o.has("alwaysCharge") && !o.isNull("alwaysCharge")) o.optString("alwaysCharge") else null,
                charging = o.optBoolean("charging", false),
                connected = o.optBoolean("connected", false),
                enabled = o.optBoolean("enabled", false),
                chargerFeatureHeating = o.optBoolean("chargerFeatureHeating", false),
                chargerFeatureSwitchDevice = o.optBoolean("chargerFeatureSwitchDevice", false),
                chargerFeatureContinuous = o.optBoolean("chargerFeatureContinuous", false),
                ui = ui,
            )
        }.getOrNull()
    }
}
