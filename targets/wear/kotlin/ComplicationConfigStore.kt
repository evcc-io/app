package io.evcc.wear

import android.content.Context

/**
 * Per-instance complication config (docs/watch.md decision 5): each
 * complication slot can be pinned to a server and, for the loadpoint
 * complication, a loadpoint - both default to "Automatic" (null here).
 * Keyed by the complication instance id Wear OS assigns per watch-face slot,
 * so two placements of the same complication type can point at different
 * servers/loadpoints. Plain SharedPreferences: a handful of small values,
 * read synchronously from onComplicationRequest, not worth DataStore's
 * Flow/suspend ceremony here.
 */
object ComplicationConfigStore {
    private const val PREFS = "complication_config"

    data class Config(val serverId: String?, val loadpointIndex: Int?)

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun get(context: Context, complicationInstanceId: Int): Config {
        val p = prefs(context)
        val serverId = p.getString("server_$complicationInstanceId", null)
        val loadpointIndex = p.getInt("loadpoint_$complicationInstanceId", -1).takeIf { it >= 0 }
        return Config(serverId, loadpointIndex)
    }

    fun set(context: Context, complicationInstanceId: Int, serverId: String?, loadpointIndex: Int?) {
        prefs(context).edit().apply {
            if (serverId == null) remove("server_$complicationInstanceId") else putString("server_$complicationInstanceId", serverId)
            if (loadpointIndex == null) remove("loadpoint_$complicationInstanceId") else putInt("loadpoint_$complicationInstanceId", loadpointIndex)
        }.apply()
    }
}
