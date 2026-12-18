package io.evcc.wear

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.first

/** Last known site state per server, so a short outage - or relaunching the app -
 *  shows stale values instead of nothing, in the app and in the complications. */
object SiteCache {
    private val Context.cacheDataStore: DataStore<Preferences> by preferencesDataStore(name = "evcc_wear_site_cache")
    private fun jsonKey(id: String) = stringPreferencesKey("site.$id")
    private fun atKey(id: String) = longPreferencesKey("site.$id.at")

    suspend fun get(context: Context, serverId: String): Pair<SiteState, Long>? {
        val p = context.cacheDataStore.data.first()
        val json = p[jsonKey(serverId)] ?: return null
        val at = p[atKey(serverId)] ?: return null
        val state = SiteState.parse(json) ?: return null
        return state to at
    }

    suspend fun set(context: Context, serverId: String, json: String) {
        context.cacheDataStore.edit { p ->
            p[jsonKey(serverId)] = json
            p[atKey(serverId)] = System.currentTimeMillis()
        }
    }
}
