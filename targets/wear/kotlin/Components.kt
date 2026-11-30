package io.evcc.wear

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PhoneIphone
import androidx.compose.material.icons.filled.WifiOff
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.ChipDefaults
import androidx.wear.compose.material.Icon
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.Text
import java.text.DateFormat
import java.util.Date

/**
 * One energy-flow row on the overview page: icon, name, power - power
 * right-aligned, name truncates first (docs/watch.md decision 11/16). A row
 * at ~0 W greys out entirely (decision 11). [detail] (the battery charge
 * level) renders before the power value when [detailBeforeValue] is set,
 * after it otherwise. [arrow] (a "↓"/"↑" glyph, docs/watch.md decision 15)
 * marks a row whose direction can flip - battery charge/discharge, grid
 * import/export - right before the value, same convention as the grid/
 * battery complications; the row's own icon stays fixed either way.
 */
@Composable
fun FlowRow(
    symbol: ImageVector,
    color: Color,
    label: String,
    watts: Double,
    detail: String? = null,
    detailBeforeValue: Boolean = false,
    arrow: String? = null,
) {
    val active = watts > 0.5
    val rowColor = if (active) color else MaterialTheme.colors.onSurfaceVariant
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(symbol, contentDescription = null, tint = rowColor, modifier = Modifier.size(16.dp).padding(end = 6.dp))
        Text(
            label,
            style = MaterialTheme.typography.caption2,
            color = rowColor,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        if (detail != null && detailBeforeValue) {
            Text(
                "$detail ",
                style = MaterialTheme.typography.caption2,
                color = MaterialTheme.colors.onSurfaceVariant,
            )
        }
        Text(
            (if (arrow != null) "$arrow " else "") + Format.fmtW(watts),
            fontWeight = FontWeight.SemiBold,
            style = MaterialTheme.typography.body2,
            color = if (active) MaterialTheme.colors.onSurface else MaterialTheme.colors.onSurfaceVariant,
        )
        if (detail != null && !detailBeforeValue) {
            Text(
                " $detail",
                style = MaterialTheme.typography.caption2,
                color = MaterialTheme.colors.onSurfaceVariant,
            )
        }
    }
}

/** One mode-selector chip. Opaque background so a translucent fill wouldn't
 *  pick up the page's tinted background (ported rule from the iOS layout). */
@Composable
fun ModeChip(label: String, selected: Boolean, accent: Color, enabled: Boolean, onClick: () -> Unit) {
    Chip(
        onClick = onClick,
        enabled = enabled,
        label = { Text(label, fontWeight = FontWeight.SemiBold, fontSize = 13.sp) },
        colors = if (selected) {
            ChipDefaults.chipColors(backgroundColor = accent, contentColor = Color.Black)
        } else {
            ChipDefaults.chipColors(backgroundColor = Color(0xFF2A2A2C), contentColor = Color(0xFF9A9A9A))
        },
        modifier = Modifier.fillMaxWidth(),
    )
}

/** Charge/heat progress strip on the loadpoint screen (docs/watch.md decision
 *  13): [fill] fraction when known (soc or heating temp range), a full bar
 *  while charging without one (kWh-only metric), nothing at all when idle and
 *  unknown. Colored via [Theme.barFill], same rule as the widget's
 *  ProgressBarRenderer - just without its diagonal charging stripe, not worth
 *  the extra draw code at this size. */
@Composable
fun LoadpointProgressBar(connected: Boolean, heating: Boolean, active: Boolean, fill: Double?) {
    val fraction = (fill ?: (if (active) 1.0 else return)).coerceIn(0.0, 1.0).toFloat()
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 4.dp, bottom = 2.dp)
            .height(5.dp)
            .clip(RoundedCornerShape(2.5.dp))
            .background(Color(Theme.track(dark = true))),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth(fraction)
                .fillMaxHeight()
                .background(Color(Theme.barFill(connected, heating, dark = true))),
        )
    }
}

/** Thin separator between the "in" flows (production/battery/grid) and the
 *  "out" flows (consumption/chargers/heaters) on the overview page - same
 *  distinction as Energyflow/Visualization.vue's "In"/"Out" labels, without
 *  repeating the text since the icons already read top-to-bottom as a flow. */
@Composable
fun FlowDivider() {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp)
            .height(1.dp)
            .background(MaterialTheme.colors.onSurfaceVariant.copy(alpha = 0.3f)),
    )
}

/** "Unreachable since <time>" footer, shown under stale data. */
@Composable
fun StaleFooter(unreachable: Boolean, lastUpdateMillis: Long?) {
    if (!unreachable || lastUpdateMillis == null) return
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Start) {
        Icon(
            Icons.Filled.WifiOff,
            contentDescription = null,
            tint = MaterialTheme.colors.onSurfaceVariant,
            modifier = Modifier.padding(end = 4.dp),
        )
        Text(
            DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(lastUpdateMillis)),
            style = MaterialTheme.typography.caption2,
            color = MaterialTheme.colors.onSurfaceVariant,
        )
    }
}

/** Centered icon + title + message, used for "unreachable" and "no server synced". */
@Composable
fun MessageScreen(
    title: String,
    message: String,
    icon: ImageVector = Icons.Filled.WifiOff,
) {
    Column(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(icon, contentDescription = null, tint = MaterialTheme.colors.onSurfaceVariant)
        Text(title, style = MaterialTheme.typography.title3, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 6.dp))
        Text(
            message,
            style = MaterialTheme.typography.caption1,
            color = MaterialTheme.colors.onSurfaceVariant,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 2.dp),
        )
    }
}

/** No server synced from the phone yet. Mirrors EmptyStateView (Swift). */
@Composable
fun EmptyStateScreen() {
    MessageScreen(
        title = stringResource(R.string.wear_empty_title),
        message = stringResource(R.string.wear_empty_body),
        icon = Icons.Filled.PhoneIphone,
    )
}
