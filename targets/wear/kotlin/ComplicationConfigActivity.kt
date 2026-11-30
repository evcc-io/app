package io.evcc.wear

import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.ChipDefaults
import androidx.wear.compose.material.ListHeader
import androidx.wear.compose.material.Text
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

// Standard Wear complications configuration contract (unchanged since the
// original wearable-support-library complications API; androidx kept the
// same extra/action strings for compatibility with every watch face editor).
private const val EXTRA_CONFIG_COMPLICATION_ID = "android.support.wearable.complications.EXTRA_CONFIG_COMPLICATION_ID"
private const val EXTRA_CONFIG_PROVIDER_COMPONENT = "android.support.wearable.complications.EXTRA_CONFIG_PROVIDER_COMPONENT"

/**
 * Shared configuration screen for all four complications (docs/watch.md
 * decision 5): pick a server, or leave it "Automatic" (the phone's active
 * one); the loadpoint complication asks a second question, the loadpoint (or
 * "Automatic": first charging, else connected, else first). Declared once in
 * the manifest per complication service via the `PROVIDER_CONFIG_ACTION`
 * meta-data, all pointing at this same activity.
 */
class ComplicationConfigActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val complicationId = intent.getIntExtra(EXTRA_CONFIG_COMPLICATION_ID, -1)
        val provider = intent.getParcelableExtra<ComponentName>(EXTRA_CONFIG_PROVIDER_COMPONENT)
        val isLoadpoint = provider?.className == LoadpointComplicationService::class.java.name

        setContent {
            EvccWearTheme {
                ComplicationConfigScreen(
                    isLoadpoint = isLoadpoint,
                    onDone = { serverId, loadpointIndex ->
                        if (complicationId >= 0) {
                            ComplicationConfigStore.set(this, complicationId, serverId, loadpointIndex)
                        }
                        setResult(Activity.RESULT_OK, Intent().putExtra(EXTRA_CONFIG_COMPLICATION_ID, complicationId))
                        finish()
                    },
                )
            }
        }
    }
}

@Composable
private fun ComplicationConfigScreen(isLoadpoint: Boolean, onDone: (String?, Int?) -> Unit) {
    val context = LocalContext.current
    var servers by remember { mutableStateOf<List<SyncedServer>>(emptyList()) }
    var pickingLoadpoint by remember { mutableStateOf(false) }
    var chosenServerId by remember { mutableStateOf<String?>(null) }
    var loadpoints by remember { mutableStateOf<List<Loadpoint>>(emptyList()) }

    LaunchedEffect(Unit) {
        servers = ServerStore.current(context).servers
    }

    if (!pickingLoadpoint) {
        ScalingLazyColumn(modifier = Modifier.fillMaxSize()) {
            item { ListHeader { Text(stringResource(R.string.widget_config_server)) } }
            item {
                Chip(
                    onClick = { if (isLoadpoint) { chosenServerId = null; pickingLoadpoint = true } else onDone(null, null) },
                    label = { Text(stringResource(R.string.wear_config_automatic)) },
                    colors = ChipDefaults.secondaryChipColors(),
                )
            }
            items(servers.size) { i ->
                val server = servers[i]
                Chip(
                    onClick = {
                        if (isLoadpoint) { chosenServerId = server.id; pickingLoadpoint = true } else onDone(server.id, null)
                    },
                    label = { Text(server.displayTitle, maxLines = 2) },
                    colors = ChipDefaults.secondaryChipColors(),
                )
            }
        }
    } else {
        LaunchedEffect(chosenServerId, servers) {
            val server = chosenServerId?.let { id -> servers.firstOrNull { it.id == id } } ?: ServerStore.current(context).selected
            loadpoints = server?.let { s ->
                val out = withContext(Dispatchers.IO) { ApiClient.site(s) }
                (out as? FetchOutcome.Success)?.json?.let { SiteState.parse(it) }?.loadpoints?.filter { !it.disabled }
            } ?: emptyList()
        }
        ScalingLazyColumn(modifier = Modifier.fillMaxSize()) {
            item { ListHeader { Text(stringResource(R.string.widget_config_loadpoint)) } }
            item {
                Chip(
                    onClick = { onDone(chosenServerId, null) },
                    label = { Text(stringResource(R.string.wear_config_automatic)) },
                    colors = ChipDefaults.secondaryChipColors(),
                )
            }
            items(loadpoints.size) { i ->
                val lp = loadpoints[i]
                Chip(
                    onClick = { onDone(chosenServerId, i) },
                    label = { Text(headline(lp, stringResource(R.string.widget_loadpoint_name)), maxLines = 2) },
                    colors = ChipDefaults.secondaryChipColors(),
                )
            }
        }
    }
}
