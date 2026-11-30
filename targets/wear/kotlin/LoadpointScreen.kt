package io.evcc.wear

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.Text

/**
 * One loadpoint: status/charge level on the left, mode switch on the right,
 * both on one screen with no scrolling (docs/watch.md decision 13). Mirrors
 * LoadpointPage (Swift) in the iOS watch app (evcc-io/app#349), adapted from
 * the iOS left/right split rather than this app's previous scrolling list.
 *
 * Tapping the already-selected Smart mode again toggles always charge (shown
 * as the chip label "<mode> ∞"); devices without always charge (no
 * `alwaysCharge` field) ignore the second tap, same as decision 13.
 */
@Composable
fun LoadpointScreen(
    loadpoint: Loadpoint,
    index: Int,
    pendingMode: String?,
    pendingAlwaysCharge: Boolean?,
    unreachable: Boolean,
    lastUpdateMillis: Long?,
    onSetMode: (Int, String) -> Unit,
    onToggleAlwaysCharge: (Int, Boolean) -> Unit,
) {
    val m = metric(loadpoint)
    val st = status(loadpoint)
    val heating = loadpoint.chargerFeatureHeating
    val accent = accentColor(heating)
    val currentMode = pendingMode ?: loadpoint.mode
    val alwaysChargeOn = pendingAlwaysCharge ?: alwaysChargeActive(loadpoint)
    val title = headline(loadpoint, stringResource(R.string.widget_loadpoint_name))
    val vehicle = loadpoint.vehicleTitle?.trim()?.takeIf { it.isNotEmpty() && it != title }

    Column(
        modifier = Modifier.fillMaxSize()
            .alpha(if (unreachable) 0.5f else 1f)
            .padding(top = 16.dp, bottom = 2.dp),
    ) {
        Row(modifier = Modifier.fillMaxWidth().weight(1f).padding(horizontal = 6.dp)) {
            Column(
                modifier = Modifier.weight(1f).fillMaxHeight(),
                verticalArrangement = Arrangement.Center,
            ) {
                Text(
                    title,
                    style = MaterialTheme.typography.caption1,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    statusLabel(st, heating),
                    style = MaterialTheme.typography.caption2,
                    color = if (st.active) accent else MaterialTheme.colors.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Row(verticalAlignment = Alignment.Bottom, modifier = Modifier.padding(top = 4.dp)) {
                    Text(m.value, style = MaterialTheme.typography.title2, fontWeight = FontWeight.SemiBold)
                    Text(" ${m.unit}", style = MaterialTheme.typography.caption2, color = MaterialTheme.colors.onSurfaceVariant)
                }
                LoadpointProgressBar(
                    connected = loadpoint.connected,
                    heating = heating,
                    active = st.active,
                    fill = m.fill,
                )
                if (st.active) {
                    Text(
                        Format.fmtW(loadpoint.chargePower ?: 0.0),
                        style = MaterialTheme.typography.caption2,
                        fontWeight = FontWeight.SemiBold,
                        color = accent,
                    )
                }
                if (vehicle != null) {
                    Text(
                        vehicle,
                        style = MaterialTheme.typography.caption2,
                        color = MaterialTheme.colors.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Column(
                modifier = Modifier.weight(1f).fillMaxHeight().padding(start = 4.dp),
                verticalArrangement = Arrangement.Center,
            ) {
                modes(loadpoint).forEach { mode ->
                    val selected = mode == currentMode
                    val togglesAlwaysCharge = selected && mode == "smart" && smartModeServer(loadpoint)
                    ModeChip(
                        label = modeLabel(mode, loadpoint, selected && alwaysChargeOn),
                        selected = selected,
                        accent = accent,
                        enabled = !unreachable,
                        onClick = {
                            when {
                                togglesAlwaysCharge -> onToggleAlwaysCharge(index, alwaysChargeOn)
                                !selected -> onSetMode(index, mode)
                            }
                        },
                    )
                }
            }
        }
        StaleFooter(unreachable, lastUpdateMillis)
    }
}

@Composable
private fun modeLabel(mode: String, lp: Loadpoint, showAlwaysCharge: Boolean): String {
    val res = when (mode) {
        "off" -> if (lp.chargerFeatureContinuous) R.string.widget_mode_normal else R.string.widget_mode_off
        "now" -> when {
            lp.chargerFeatureContinuous -> R.string.widget_mode_boost
            lp.chargerFeatureSwitchDevice -> R.string.widget_mode_on
            else -> R.string.widget_mode_now
        }
        "smart" -> R.string.widget_mode_smart
        "pv" -> R.string.widget_mode_pv
        "minpv" -> R.string.widget_mode_minpv
        else -> R.string.widget_mode_now
    }
    val label = stringResource(res)
    return if (showAlwaysCharge) "$label ∞" else label
}

@Composable
private fun statusLabel(s: LpStatus, heating: Boolean): String {
    val res = when (s) {
        LpStatus.DISCONNECTED -> R.string.widget_lpstatus_disconnected
        LpStatus.CONNECTED -> if (heating) R.string.widget_lpheat_connected else R.string.widget_lpstatus_connected
        LpStatus.WAIT_FOR_VEHICLE -> if (heating) R.string.widget_lpheat_waitForVehicle else R.string.widget_lpstatus_waitForVehicle
        LpStatus.FINISHED -> R.string.widget_lpstatus_finished
        LpStatus.CHARGING -> R.string.widget_lpstatus_charging
        LpStatus.HEATING -> R.string.widget_lpheat_charging
    }
    return stringResource(res)
}
