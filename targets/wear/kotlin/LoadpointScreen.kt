package io.evcc.wear

import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.Text

/**
 * One loadpoint: status and charge level centred on top, mode switch below, on
 * one screen with no scrolling (docs/watch.md decision 13). Unlike the iOS
 * watch app's left/right split (evcc-io/app#349): on a round screen each half
 * is too narrow for the status text.
 *
 * Tapping the already-selected Smart mode again toggles always charge (shown
 * as the chip label "<mode> ∞"). Servers from before the smart mode redesign
 * are read-only: a hint to update evcc replaces the mode switch.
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
    val accent = Color(Theme.statusColor(active = true, heating))
    val currentMode = pendingMode ?: loadpoint.mode
    val alwaysChargeOn = pendingAlwaysCharge ?: alwaysChargeActive(loadpoint)
    val title = headline(loadpoint, stringResource(R.string.widget_loadpoint_name))

    // Keeps text and buttons inside the round bezel; the first and last line
    // sit where the circle is narrower.
    val config = LocalConfiguration.current
    val side = if (config.isScreenRound) (config.screenWidthDp * 0.1f).dp else 6.dp

    Column(
        modifier = Modifier.fillMaxSize()
            .alpha(if (unreachable) 0.5f else 1f)
            .padding(start = side, end = side, top = 24.dp, bottom = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text(
            title,
            style = MaterialTheme.typography.caption1,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = side),
        )
        Text(
            statusLabel(LocalContext.current, st, heating),
            style = MaterialTheme.typography.caption2,
            color = if (st.active) accent else MaterialTheme.colors.onSurfaceVariant,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = side / 3),
        )
        Row {
            ValueWithUnit(m.value, m.unit, MaterialTheme.typography.title2)
            if (st.active) {
                val (power, unit) = Format.fmtW(loadpoint.chargePower ?: 0.0).split(" ")
                ValueWithUnit(power, unit, MaterialTheme.typography.button, Modifier.padding(start = 12.dp))
            }
        }
        LoadpointProgressBar(loadpoint)
        StaleFooter(unreachable, lastUpdateMillis)
        if (!smartModeServer(loadpoint)) {
            Text(
                stringResource(R.string.watch_legacyHint),
                style = MaterialTheme.typography.caption1,
                color = MaterialTheme.colors.onSurfaceVariant,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 10.dp),
            )
            return@Column
        }
        // The second row is inset, where the circle narrows.
        listOf(listOf("off", "smart"), listOf("now")).forEachIndexed { i, row ->
            Row(
                modifier = Modifier.fillMaxWidth()
                    .padding(horizontal = if (i == 0) side * 0.35f else side * 0.75f)
                    .padding(top = if (i == 0) 8.dp else 6.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
            ) {
                row.forEach { mode ->
                    val selected = mode == currentMode
                    val togglesAlwaysCharge = selected && mode == "smart"
                    ModeChip(
                        label = modeLabel(mode, loadpoint, selected && alwaysChargeOn),
                        selected = selected,
                        accent = accent,
                        enabled = !unreachable,
                        modifier = (if (row.size == 1) Modifier.fillMaxWidth(0.55f) else Modifier.weight(1f)).height(30.dp),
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
    }
}

/** Value in white, followed by its unit smaller and gray on the same baseline. */
@Composable
private fun RowScope.ValueWithUnit(value: String, unit: String, style: TextStyle, modifier: Modifier = Modifier) {
    Text(value, style = style, fontWeight = FontWeight.SemiBold, modifier = modifier.alignByBaseline())
    Text(
        " $unit",
        style = MaterialTheme.typography.caption2,
        fontWeight = FontWeight.SemiBold,
        color = MaterialTheme.colors.onSurfaceVariant,
        modifier = Modifier.alignByBaseline(),
    )
}

@Composable
private fun modeLabel(mode: String, lp: Loadpoint, showAlwaysCharge: Boolean): String =
    modeLabel(LocalContext.current, mode, lp, showAlwaysCharge)

fun modeLabel(context: Context, mode: String, lp: Loadpoint, showAlwaysCharge: Boolean): String {
    val res = when (mode) {
        "off" -> if (lp.chargerFeatureContinuous) R.string.widget_mode_normal else R.string.widget_mode_off
        "now" -> when {
            lp.chargerFeatureContinuous -> R.string.widget_mode_boost
            lp.chargerFeatureSwitchDevice -> R.string.widget_mode_on
            else -> R.string.widget_mode_now
        }
        "smart" -> R.string.widget_mode_smart
        else -> R.string.widget_mode_now
    }
    val label = context.getString(res)
    return if (showAlwaysCharge) "$label ∞" else label
}

fun statusLabel(context: Context, s: LpStatus, heating: Boolean): String = context.getString(
    when (s) {
        LpStatus.DISCONNECTED -> R.string.widget_lpstatus_disconnected
        LpStatus.CONNECTED -> if (heating) R.string.widget_lpheat_connected else R.string.widget_lpstatus_connected
        LpStatus.WAIT_FOR_VEHICLE -> if (heating) R.string.widget_lpheat_waitForVehicle else R.string.widget_lpstatus_waitForVehicle
        LpStatus.FINISHED -> R.string.widget_lpstatus_finished
        LpStatus.CHARGING -> R.string.widget_lpstatus_charging
        LpStatus.HEATING -> R.string.widget_lpheat_charging
    },
)
