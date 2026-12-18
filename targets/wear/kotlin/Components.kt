package io.evcc.wear

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.annotation.DrawableRes
import androidx.compose.foundation.background
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.ChipDefaults
import androidx.wear.compose.material.Icon
import androidx.wear.compose.material.LocalContentColor
import androidx.wear.compose.material.LocalTextStyle
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.Text
import java.text.DateFormat
import java.util.Date

/**
 * One energy-flow row on the overview page: evcc icon, label above the value.
 * Sources carry their energy color, consumers stay neutral; a row at 0 W turns
 * grey. With [soc] (battery) the charge level is the main value, the power
 * follows smaller, and the icon outline is filled to the charge level.
 */
@Composable
fun FlowRow(
    @DrawableRes icon: Int,
    color: Color,
    label: String,
    watts: Double,
    modifier: Modifier = Modifier,
    soc: Double? = null,
) {
    val secondary = MaterialTheme.colors.onSurfaceVariant
    val idle = watts == 0.0 && soc == null
    val tint = if (idle) secondary else color
    Row(
        modifier = modifier.fillMaxWidth().padding(vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            painterResource(icon),
            contentDescription = null,
            tint = tint,
            modifier = Modifier.size(24.dp).drawBehind {
                if (soc == null) return@drawBehind
                // Same geometry as the web UI's battery icon, on its 48 unit grid.
                val unit = size.width / 48
                val height = soc.coerceIn(0.0, 100.0).toFloat() * 0.22f * unit
                drawRect(tint, Offset(18 * unit, 38 * unit - height), Size(12 * unit, height))
            },
        )
        Column(modifier = Modifier.padding(start = 8.dp)) {
            Text(
                label,
                style = MaterialTheme.typography.caption1,
                color = secondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Row {
                Text(
                    soc?.let { Format.fmtPercentage(it) } ?: Format.fmtW(watts),
                    style = MaterialTheme.typography.title3,
                    fontWeight = FontWeight.SemiBold,
                    color = if (idle) secondary else MaterialTheme.colors.onSurface,
                    modifier = Modifier.alignByBaseline(),
                )
                if (soc != null) {
                    Text(
                        Format.fmtW(watts),
                        style = MaterialTheme.typography.caption1,
                        color = secondary,
                        modifier = Modifier.padding(start = 5.dp).alignByBaseline(),
                    )
                }
            }
        }
    }
}

/** One mode-selector chip. Opaque background so a translucent fill wouldn't
 *  pick up the page's tinted background (ported rule from the iOS layout).
 *  Long names shrink, then shorten; the ∞ for always charge always stays. */
@Composable
fun ModeChip(label: String, alwaysCharge: Boolean, selected: Boolean, accent: Color, enabled: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Chip(
        onClick = onClick,
        enabled = enabled,
        label = {
            val style = LocalTextStyle.current.copy(color = LocalContentColor.current, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, letterSpacing = 0.sp)
            Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(2.dp, Alignment.CenterHorizontally), Alignment.CenterVertically) {
                BasicText(
                    label,
                    style = style,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    autoSize = TextAutoSize.StepBased(minFontSize = 9.sp, maxFontSize = 13.sp, stepSize = 0.5.sp),
                    modifier = Modifier.weight(1f, fill = false),
                )
                if (alwaysCharge) Text("∞", style = style)
            }
        },
        colors = if (selected) {
            ChipDefaults.chipColors(backgroundColor = accent, contentColor = Color.Black)
        } else {
            ChipDefaults.chipColors(backgroundColor = Color(0xFF2A2A2C), contentColor = Color(0xFF9A9A9A))
        },
        // Two share a row: less side padding than the default.
        contentPadding = PaddingValues(horizontal = 4.dp),
        modifier = modifier,
    )
}

/** Charge level bar, see [ProgressBar]. The stripes move while charging. */
@Composable
fun LoadpointProgressBar(loadpoint: Loadpoint) {
    val style = ProgressBar.style(loadpoint) ?: return
    val phase = if (style.striped) {
        rememberInfiniteTransition(label = "stripes").animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(tween(ProgressBar.STRIPE_PERIOD_MS, easing = LinearEasing)),
            label = "stripes",
        )
    } else {
        null
    }
    Canvas(modifier = Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 2.dp).height(ProgressBar.HEIGHT_DP.dp)) {
        ProgressBar.draw(drawContext.canvas.nativeCanvas, size.width, density, style, phase?.value ?: 0f)
    }
}

/** "Unreachable since <time>" footer, shown under stale data. */
@Composable
fun StaleFooter(unreachable: Boolean, lastUpdateMillis: Long?) {
    if (!unreachable || lastUpdateMillis == null) return
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Start) {
        Icon(
            painterResource(R.drawable.ic_offline),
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
    @DrawableRes icon: Int = R.drawable.ic_offline,
) {
    Column(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(painterResource(icon), contentDescription = null, tint = MaterialTheme.colors.onSurfaceVariant)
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
        title = stringResource(R.string.watch_empty_title),
        message = stringResource(R.string.watch_empty_body),
        icon = R.drawable.ic_phone,
    )
}
