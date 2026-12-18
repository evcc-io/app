package io.evcc.wear

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.compose.runtime.DisposableEffect

/**
 * Entry point: the server list comes from the phone (see
 * [WatchSyncListenerService]), so there's no on-watch setup beyond picking a
 * server when more than one is synced. Counterpart of WatchApp.swift in the
 * iOS watch app (evcc-io/app#349).
 */
class MainActivity : ComponentActivity() {
    private val viewModel: SiteViewModel by viewModels()

    private fun readIntent(intent: Intent) {
        if (!intent.hasExtra(EXTRA_LOADPOINT)) return
        viewModel.open(intent.getStringExtra(EXTRA_SERVER), intent.getIntExtra(EXTRA_LOADPOINT, SiteViewModel.OVERVIEW))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        readIntent(intent)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) readIntent(intent)
        setContent {
            EvccWearTheme {
                val lifecycleOwner = LocalLifecycleOwner.current
                DisposableEffect(lifecycleOwner) {
                    val observer = LifecycleEventObserver { _, event ->
                        when (event) {
                            Lifecycle.Event.ON_RESUME -> viewModel.setActive(true)
                            Lifecycle.Event.ON_PAUSE -> viewModel.setActive(false)
                            else -> Unit
                        }
                    }
                    lifecycleOwner.lifecycle.addObserver(observer)
                    onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
                }
                WearApp(viewModel)
            }
        }
    }

    companion object {
        /** API index of the loadpoint page to open on, or [SiteViewModel.OVERVIEW]. */
        const val EXTRA_LOADPOINT = "loadpoint"

        /** Id of the server to switch to, the selected one if missing. */
        const val EXTRA_SERVER = "server"
    }
}
