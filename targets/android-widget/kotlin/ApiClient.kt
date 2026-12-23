package __ANDROID_PACKAGE__.widget

import android.util.Base64
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.ConcurrentHashMap

sealed interface FetchOutcome {
    data class Success(val json: String) : FetchOutcome
    object NoData : FetchOutcome   // reachable, but the jq slice is null / empty
    object Failure : FetchOutcome  // network or auth error
}

/**
 * Minimal evcc API client: GET jq slices of /api/state and POST actions, with
 * optional basic auth. Android counterpart of ApiClient.swift. Runs on a
 * background thread (call from a coroutine / worker).
 */
object ApiClient {
    private const val TIMEOUT_MS = 15_000

    private fun base(server: StoredServer): String = server.url.trimEnd('/')

    // evcc blocks remote logins after 10 failures per minute: after a 401/429,
    // pause requests to that server for a minute instead of adding to it
    private val backoffUntil = ConcurrentHashMap<String, Long>()

    private fun backoffKey(server: StoredServer) = "${base(server)}|${server.username}"

    private fun backedOff(server: StoredServer) =
        System.currentTimeMillis() < (backoffUntil[backoffKey(server)] ?: 0L)

    private fun status(conn: HttpURLConnection, server: StoredServer): Int {
        val code = conn.responseCode
        if (code == 401 || code == 429) {
            backoffUntil[backoffKey(server)] = System.currentTimeMillis() + 60_000
        }
        return code
    }

    // Same UA suffix as the app's WebView (utils/constants.ts)
    private val USER_AGENT = "evcc/${__ANDROID_PACKAGE__.BuildConfig.VERSION_NAME}"

    private fun applyHeaders(conn: HttpURLConnection, server: StoredServer) {
        conn.setRequestProperty("User-Agent", USER_AGENT)
        if (server.authRequired && !server.username.isNullOrEmpty() && server.password != null) {
            val token = Base64.encodeToString(
                "${server.username}:${server.password}".toByteArray(),
                Base64.NO_WRAP,
            )
            conn.setRequestProperty("Authorization", "Basic $token")
        }
    }

    /** GET /api/state?jq=<jq>. Returns the raw response body on success. */
    fun fetch(server: StoredServer, jq: String): FetchOutcome {
        if (backedOff(server)) return FetchOutcome.Failure
        val url = "${base(server)}/api/state?jq=" + URLEncoder.encode(jq, "UTF-8")
        return runCatching {
            val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                connectTimeout = TIMEOUT_MS
                readTimeout = TIMEOUT_MS
                requestMethod = "GET"
                applyHeaders(this, server)
            }
            try {
                if (status(conn, server) !in 200..299) return FetchOutcome.Failure
                val body = conn.inputStream.bufferedReader().use { it.readText() }.trim()
                if (body.isEmpty() || body == "null" || body == "[]" || body == "{}") {
                    FetchOutcome.NoData
                } else {
                    FetchOutcome.Success(body)
                }
            } finally {
                conn.disconnect()
            }
        }.getOrDefault(FetchOutcome.Failure)
    }

    /** Enabled loadpoints for the widget config picker, as .loadpoints[] index to title. */
    fun loadpointTitles(server: StoredServer): List<Pair<Int, String>> {
        val out = fetch(server, "[.loadpoints[] | {title, disabled}]")
        if (out !is FetchOutcome.Success) return emptyList()
        return runCatching {
            val arr = org.json.JSONArray(out.json)
            (0 until arr.length()).mapNotNull { i ->
                val lp = arr.getJSONObject(i)
                if (lp.optBoolean("disabled")) return@mapNotNull null
                i to (lp.optString("title").takeIf { it.isNotEmpty() && it != "null" } ?: "Loadpoint ${i + 1}")
            }
        }.getOrDefault(emptyList())
    }

    /** POST to an API path, e.g. "/api/loadpoints/1/mode/pv". Returns success. */
    fun post(server: StoredServer, path: String): Boolean {
        if (backedOff(server)) return false
        val p = if (path.startsWith("/")) path else "/$path"
        return runCatching {
            val conn = (URL(base(server) + p).openConnection() as HttpURLConnection).apply {
                connectTimeout = TIMEOUT_MS
                readTimeout = TIMEOUT_MS
                requestMethod = "POST"
                applyHeaders(this, server)
            }
            try {
                status(conn, server) in 200..299
            } finally {
                conn.disconnect()
            }
        }.getOrDefault(false)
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
