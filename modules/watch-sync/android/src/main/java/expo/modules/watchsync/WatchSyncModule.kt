package expo.modules.watchsync

import android.util.Log
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress
import java.net.URI
import kotlin.concurrent.thread

private const val TAG = "WatchSync"

/**
 * Sends the server list to the paired Wear OS watch (Android counterpart of
 * evcc-io/app#349's WatchSyncModule.swift). Uses a persisted DataItem
 * ("urgent" put), so the watch's [io.evcc.wear.WatchSyncListenerService]
 * receives the latest list even if it wasn't reachable when it changed - same
 * delivery guarantee as WatchConnectivity's `updateApplicationContext`.
 */
class WatchSyncModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("WatchSync")

        Function("setServers") { servers: String, activeServerId: String? ->
            val context = appContext.reactContext ?: run {
                Log.w(TAG, "setServers called with no reactContext, dropping")
                return@Function
            }
            // Resolving .local hosts can take real time (DNS timeout on failure),
            // so do it off whatever thread Function() runs on - this call returns
            // immediately either way, same as the putDataItem listeners below.
            thread(name = "WatchSyncResolve") {
                val resolved = addFallbackUrls(servers)
                val request = PutDataMapRequest.create(SERVERS_PATH).apply {
                    dataMap.putString("servers", resolved)
                    dataMap.putString("activeServerId", activeServerId ?: "")
                    dataMap.putLong("updatedAt", System.currentTimeMillis())
                }.asPutDataRequest().setUrgent()
                Wearable.getDataClient(context).putDataItem(request)
                    .addOnSuccessListener { Log.d(TAG, "putDataItem ok: ${it.uri}") }
                    .addOnFailureListener { Log.w(TAG, "putDataItem failed", it) }
            }
        }
    }

    companion object {
        private const val SERVERS_PATH = "/evcc/servers"
    }
}

/**
 * Resolves each server's `.local` host to its current IP and stores it as
 * `fallbackUrl`, same contract as WatchSyncModule.swift's addFallbackUrls
 * (evcc-io/app#349): the watch (ApiClient.kt) falls back to the IP when the
 * hostname itself doesn't resolve for it. Best-effort - a resolution failure
 * just leaves that entry without a fallbackUrl, same as not having this at all.
 *
 * Unlike iOS, this needs no bundled mDNS library: Android 13+'s system DNS
 * resolver natively resolves `.local` hostnames (on WiFi; not VPN/mobile data),
 * so plain [InetAddress.getAllByName] already works where it matters. On older
 * Android or unsupported networks it just throws, same as today.
 */
private fun addFallbackUrls(json: String): String = runCatching {
    val arr = JSONArray(json)
    for (i in 0 until arr.length()) {
        val o = arr.optJSONObject(i) ?: continue
        val uri = runCatching { URI(o.optString("url")) }.getOrNull() ?: continue
        val host = uri.host ?: continue
        if (!host.lowercase().endsWith(".local")) continue
        val ip = resolveLocalHost(host) ?: continue
        val newHost = if (ip.contains(":")) "[$ip]" else ip
        val fallback = URI(uri.scheme, null, newHost, uri.port, uri.path, uri.query, uri.fragment).toString()
        o.put("fallbackUrl", fallback)
    }
    arr.toString()
}.getOrDefault(json)

/** First IPv4 address of a host, else a non-link-local IPv6 one. */
private fun resolveLocalHost(host: String): String? = runCatching {
    val addrs = InetAddress.getAllByName(host)
    val v4 = addrs.firstOrNull { it is Inet4Address }
    val v6 = addrs.firstOrNull { it is Inet6Address && !it.isLinkLocalAddress }
    (v4 ?: v6)?.hostAddress
}.getOrNull()
