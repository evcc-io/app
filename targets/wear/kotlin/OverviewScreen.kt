package io.evcc.wear

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListState
import androidx.wear.compose.material.CircularProgressIndicator
import androidx.wear.compose.material.MaterialTheme
import kotlin.math.abs

/**
 * Site overview: one row per source and consumer. Chargers and heaters are one
 * summed row each, left out when the site has none. Mirrors OverviewPage
 * (Swift) in the iOS watch app.
 */
@Composable
fun OverviewScreen(
    site: SiteState?,
    unreachable: Boolean,
    lastUpdateMillis: Long?,
    listState: ScalingLazyListState,
    // Leaves room for the server chip above the first row.
    serverChip: Boolean,
    /** Tap on the chargers or heaters row. */
    onSelect: (heating: Boolean) -> Unit,
) {
    if (site == null && !unreachable) {
        CircularProgressIndicator(progress = 0f, modifier = Modifier.fillMaxSize())
        return
    }
    if (site == null) {
        MessageScreen(
            title = stringResource(R.string.widget_unreachable_title),
            message = stringResource(R.string.widget_unreachable_body),
        )
        return
    }

    // evcc: positive grid power = import, positive battery power = discharge.
    val grid = site.gridPower ?: 0.0
    val exporting = grid < 0
    val battery = site.batterySoc
    val batteryWatts = site.batteryPower ?: 0.0
    val activeLoadpoints = site.loadpoints.filter { !it.disabled }
    val neutral = MaterialTheme.colors.onSurface
    // Keeps the left-aligned rows clear of the round bezel.
    val side = (LocalConfiguration.current.screenWidthDp * 0.13f).dp

    ScalingLazyColumn(
        modifier = Modifier.fillMaxSize().alpha(if (unreachable) 0.5f else 1f),
        state = listState,
        autoCentering = null,
        contentPadding = PaddingValues(start = side, end = side, top = if (serverChip) 68.dp else 36.dp, bottom = 40.dp),
    ) {
        item {
            FlowRow(R.drawable.ic_evcc_sun, Color(Theme.EVCC_GREEN), stringResource(R.string.watch_flow_pv), site.pvPower ?: 0.0)
        }
        if (battery != null) {
            item {
                // Below 50 W the battery counts as idle.
                val labelRes = when {
                    batteryWatts > 50 -> R.string.watch_flow_batteryDischarge
                    batteryWatts < -50 -> R.string.watch_flow_batteryCharge
                    else -> R.string.watch_flow_battery
                }
                FlowRow(
                    R.drawable.ic_evcc_battery,
                    Color(Theme.EVCC_GREEN_DARKER),
                    stringResource(labelRes),
                    abs(batteryWatts),
                    soc = battery,
                )
            }
        }
        item {
            val labelRes = when {
                grid == 0.0 -> R.string.watch_flow_grid
                exporting -> R.string.watch_flow_gridExport
                else -> R.string.watch_flow_gridImport
            }
            FlowRow(
                R.drawable.ic_evcc_grid,
                if (exporting) Color(Theme.EVCC_YELLOW) else neutral,
                stringResource(labelRes),
                abs(grid),
            )
        }
        item {
            FlowRow(R.drawable.ic_evcc_home, neutral, stringResource(R.string.watch_flow_home), site.homePower ?: 0.0)
        }
        for (heating in listOf(false, true)) {
            val lps = activeLoadpoints.filter { it.chargerFeatureHeating == heating }
            if (lps.isEmpty()) continue
            item {
                FlowRow(
                    if (heating) R.drawable.ic_evcc_heater else R.drawable.ic_evcc_car,
                    neutral,
                    pluralLabel(
                        stringResource(if (heating) R.string.watch_flow_heaters else R.string.watch_flow_loadpoints),
                        lps.size,
                    ),
                    lps.sumOf { it.chargePower ?: 0.0 },
                    modifier = Modifier.clickable { onSelect(heating) },
                )
            }
        }
        item { StaleFooter(unreachable, lastUpdateMillis) }
    }
}

/** Picks the form for [count] from an i18next "singular | plural" string. */
fun pluralLabel(raw: String, count: Int): String {
    val forms = raw.split("|").map { it.trim() }
    return forms[if (count == 1) 0 else forms.lastIndex]
}
