package io.evcc.wear

import android.app.Application
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.wear.tiles.TileService
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Polls the selected server (see [ServerStore]) every 10s while the app is in
 * the foreground, and performs optimistic mode switches. Mirrors SiteModel
 * (Swift) in the iOS watch app (evcc-io/app#349).
 */
class SiteViewModel(app: Application) : AndroidViewModel(app) {
    private val _site = MutableStateFlow<SiteState?>(null)
    val site: StateFlow<SiteState?> = _site

    private val _lastUpdate = MutableStateFlow<Long?>(null)
    val lastUpdate: StateFlow<Long?> = _lastUpdate

    private val _unreachable = MutableStateFlow(false)
    val unreachable: StateFlow<Boolean> = _unreachable

    private val _pendingModes = MutableStateFlow<Map<Int, String>>(emptyMap())
    val pendingModes: StateFlow<Map<Int, String>> = _pendingModes

    private val _pendingAlwaysCharge = MutableStateFlow<Map<Int, Boolean>>(emptyMap())
    val pendingAlwaysCharge: StateFlow<Map<Int, Boolean>> = _pendingAlwaysCharge

    private val _modeFailed = MutableStateFlow(false)
    val modeFailed: StateFlow<Boolean> = _modeFailed
    fun modeFailedAcknowledged() { _modeFailed.value = false }

    val serverState: StateFlow<ServerStore.State> = ServerStore.flow(app)
        .stateIn(viewModelScope, SharingStarted.Eagerly, ServerStore.State(emptyList(), null, null))

    private var pollJob: Job? = null
    private val currentServerId = MutableStateFlow<String?>(null)
    private var active = false
    private var reloadedSurfaces = false

    init {
        viewModelScope.launch {
            serverState.map { it.selected }.distinctUntilChanged { a, b -> a?.id == b?.id }
                .collectLatest { server -> restartPolling(server) }
        }
    }

    fun setActive(isActive: Boolean) {
        if (active == isActive) return
        active = isActive
        if (isActive) reloadedSurfaces = false
        restartPolling(serverState.value.selected)
    }

    fun selectServer(id: String?) {
        viewModelScope.launch {
            ServerStore.select(getApplication(), id)
            refreshSurfaces(getApplication())
        }
    }

    private val _openLoadpoint = MutableStateFlow<Int?>(null)

    /** API index of the loadpoint page to show, or [OVERVIEW]. */
    val openLoadpoint: StateFlow<Int?> = _openLoadpoint
    fun openLoadpointDone() { _openLoadpoint.value = null }

    /** A tap on the tile or a complication, which may be set to another server. */
    fun open(serverId: String?, loadpoint: Int) {
        viewModelScope.launch {
            if (serverId != null) {
                if (ServerStore.current(getApplication()).selected?.id != serverId) {
                    ServerStore.select(getApplication(), serverId)
                    refreshSurfaces(getApplication())
                }
                currentServerId.first { it == serverId }
            }
            _openLoadpoint.value = loadpoint
        }
    }

    /** The loadpoint tile follows the loadpoint page last opened. */
    fun loadpointOpened(index: Int) {
        val server = serverState.value.selected ?: return
        viewModelScope.launch {
            if (ServerStore.lastLoadpoint(getApplication(), server.id) == index) return@launch
            ServerStore.setLastLoadpoint(getApplication(), server.id, index)
            TileService.getUpdater(getApplication()).requestUpdate(LoadpointTileService::class.java)
        }
    }

    private fun restartPolling(server: SyncedServer?) {
        pollJob?.cancel()
        if (server == null) {
            currentServerId.value = null
            _site.value = null
            _unreachable.value = false
            return
        }
        if (server.id != currentServerId.value) {
            currentServerId.value = server.id
            _site.value = null // never the previous server's loadpoints
            _pendingModes.value = emptyMap()
            _unreachable.value = false
            reloadedSurfaces = false
            viewModelScope.launch {
                val cached = SiteCache.get(getApplication(), server.id)
                _site.value = cached?.first
                _lastUpdate.value = cached?.second
            }
        }
        if (!active) return
        pollJob = viewModelScope.launch {
            while (true) {
                refresh(server)
                delay(POLL_INTERVAL_MS)
            }
        }
    }

    private suspend fun refresh(server: SyncedServer) {
        if (server.id != currentServerId.value) return
        val outcome = withContext(Dispatchers.IO) { ApiClient.site(server) }
        if (server.id != currentServerId.value) return
        when (outcome) {
            is FetchOutcome.Success -> {
                val parsed = SiteState.parse(outcome.json)
                if (parsed != null) {
                    _site.value = parsed
                    _lastUpdate.value = System.currentTimeMillis()
                    _unreachable.value = false
                    SiteCache.set(getApplication(), server.id, outcome.json)
                    if (!reloadedSurfaces) {
                        reloadedSurfaces = true
                        refreshSurfaces(getApplication())
                    }
                } else {
                    _unreachable.value = true
                }
            }
            FetchOutcome.NoData, FetchOutcome.Failure -> _unreachable.value = true
        }
    }

    /** Optimistic: shows the new mode right away, reverts on failure. */
    suspend fun setMode(index: Int, mode: String) {
        val server = serverState.value.selected ?: return
        _pendingModes.value = _pendingModes.value + (index to mode)
        val ok = withContext(Dispatchers.IO) { ApiClient.setMode(server, index, mode) }
        vibrate(success = ok)
        if (ok) {
            refresh(server)
            refreshSurfaces(getApplication())
        } else {
            _modeFailed.value = true
        }
        _pendingModes.value = _pendingModes.value - index
    }

    /** Tapping the already-selected Smart mode again toggles always charge
     *  (docs/watch.md decision 13). Optimistic, same pattern as [setMode]. */
    suspend fun toggleAlwaysCharge(index: Int, active: Boolean) {
        val server = serverState.value.selected ?: return
        val next = !active
        _pendingAlwaysCharge.value = _pendingAlwaysCharge.value + (index to next)
        val ok = withContext(Dispatchers.IO) { ApiClient.setAlwaysCharge(server, index, if (next) "on" else "off") }
        vibrate(success = ok)
        if (ok) {
            refresh(server)
            refreshSurfaces(getApplication())
        } else {
            _modeFailed.value = true
        }
        _pendingAlwaysCharge.value = _pendingAlwaysCharge.value - index
    }

    private fun vibrate(success: Boolean) {
        val app = getApplication<Application>()
        val vibrator = if (Build.VERSION.SDK_INT >= 31) {
            app.getSystemService(VibratorManager::class.java)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            app.getSystemService(Vibrator::class.java)
        }
        runCatching {
            val effect = VibrationEffect.createPredefined(
                if (success) VibrationEffect.EFFECT_CLICK else VibrationEffect.EFFECT_DOUBLE_CLICK,
            )
            vibrator?.vibrate(effect)
        }
    }

    companion object {
        const val OVERVIEW = -1
        private const val POLL_INTERVAL_MS = 10_000L
    }
}
