package io.evcc.wear

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.BatteryFull
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.EvStation
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.WbSunny
import androidx.compose.material.icons.filled.Whatshot
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListState
import androidx.wear.compose.material.CircularProgressIndicator
import kotlin.math.abs

/**
 * Site overview: the energy-flow bar, then one row per value in the fixed
 * order production/battery/grid/consumption/chargers/heaters (docs/watch.md
 * decision 11). Chargers and heaters are always a single summed row each,
 * shown only when the site has a loadpoint of that kind; every row greys out
 * at ~0 W. Mirrors OverviewPage (Swift) in the iOS watch app (evcc-io/app#349).
 */
@Composable
fun OverviewScreen(
    site: SiteState?,
    unreachable: Boolean,
    lastUpdateMillis: Long?,
    listState: ScalingLazyListState,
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

    val grid = site.gridPower ?: 0.0
    val exporting = grid < 0
    val battery = site.batterySoc
    val batteryWatts = site.batteryPower ?: 0.0
    val activeLoadpoints = site.loadpoints.filter { !it.disabled }
    val chargers = activeLoadpoints.filter { !it.chargerFeatureHeating }
    val heaters = activeLoadpoints.filter { it.chargerFeatureHeating }
    val loadpointsPower = activeLoadpoints.sumOf { it.chargePower ?: 0.0 }

    ScalingLazyColumn(
        modifier = Modifier.fillMaxSize().alpha(if (unreachable) 0.5f else 1f),
        state = listState,
    ) {
        item {
            EnergyFlowBar(
                pvPower = site.pvPower ?: 0.0,
                homePower = site.homePower ?: 0.0,
                gridPower = grid,
                batteryPower = batteryWatts,
                loadpointsPower = loadpointsPower,
                modifier = Modifier.padding(vertical = 6.dp),
            )
        }
        item {
            FlowRow(Icons.Filled.WbSunny, Color(Theme.EVCC_GREEN), stringResource(R.string.wear_flow_pv), site.pvPower ?: 0.0)
        }
        if (battery != null) {
            item {
                val labelRes = when {
                    batteryWatts > 50 -> R.string.wear_flow_batteryDischarge
                    batteryWatts < -50 -> R.string.wear_flow_batteryCharge
                    else -> R.string.wear_flow_battery
                }
                // Decision 15: direction is the arrow next to the value, never the icon -
                // "↓" when power flows from the battery, "↑" when it flows to it.
                val arrow = when {
                    batteryWatts > 50 -> "↓"
                    batteryWatts < -50 -> "↑"
                    else -> null
                }
                FlowRow(
                    Icons.Filled.BatteryFull,
                    Color(Theme.EVCC_GREEN_DARKER),
                    stringResource(labelRes),
                    abs(batteryWatts),
                    detail = "${Format.fmtNumber(battery, 0)} %",
                    detailBeforeValue = true,
                    arrow = arrow,
                )
            }
        }
        item {
            // Decision 15: always "Grid", direction is the arrow next to the value,
            // never the label or the icon - "↓" from the grid, "↑" to the grid.
            FlowRow(
                Icons.Filled.Bolt,
                Color(if (exporting) Theme.EVCC_YELLOW else Theme.GRAY_MEDIUM),
                stringResource(R.string.wear_flow_grid),
                abs(grid),
                arrow = if (exporting) "↑" else "↓",
            )
        }
        item { FlowDivider() }
        item {
            FlowRow(Icons.Filled.Home, Color(Theme.GRAY_MEDIUM), stringResource(R.string.wear_flow_home), site.homePower ?: 0.0)
        }
        if (chargers.isNotEmpty()) {
            item {
                FlowRow(
                    Icons.Filled.EvStation,
                    Color(Theme.EVCC_GREEN),
                    stringResource(R.string.wear_flow_chargers),
                    chargers.sumOf { it.chargePower ?: 0.0 },
                )
            }
        }
        if (heaters.isNotEmpty()) {
            item {
                FlowRow(
                    Icons.Filled.Whatshot,
                    Color(Theme.EVCC_ORANGE),
                    stringResource(R.string.wear_flow_heaters),
                    heaters.sumOf { it.chargePower ?: 0.0 },
                )
            }
        }
        item { StaleFooter(unreachable, lastUpdateMillis) }
    }
}
