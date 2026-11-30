package io.evcc.wear

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material.Text
import kotlin.math.abs

/**
 * Rendition of the web UI's energy-flow bar (docs/watch.md decision 11):
 * segments sized by each source's share of the site's current consumption,
 * same formulas/order/colors as Energyflow/Visualization.vue's "in" bar
 * (self-pv, self-battery, grid-import, pv-export). Tall enough to also carry
 * each segment's power value, like Visualization.vue's own AnimatedNumber -
 * hidden below [MIN_WIDTH_FOR_VALUE] since a round watch screen has far less
 * width to share between segments than the web bar does. The "unknown power"
 * segment (input/output mismatch) is left out: a rare edge case not worth
 * the extra state on this screen.
 *
 * Unlike the web bar, battery *charging* also gets its own segment here
 * (same slot/color as discharge - the two never coexist): charge and
 * discharge power are excluded from/folded into "self" funding respectively,
 * so the split stays accurate instead of silently vanishing into whichever
 * segment paid for it, which was the whole point of asking for this.
 */
@Composable
fun EnergyFlowBar(
    pvPower: Double,
    homePower: Double,
    gridPower: Double,
    batteryPower: Double,
    loadpointsPower: Double,
    modifier: Modifier = Modifier,
) {
    val gridImport = maxOf(0.0, gridPower)
    val pvExport = maxOf(0.0, -gridPower)
    val pvProduction = abs(pvPower)
    val batteryDischarge = maxOf(0.0, batteryPower)
    val batteryCharge = maxOf(0.0, -batteryPower)
    // battery charge is a destination, not a funding source - excluded here so
    // it gets its own segment below instead of inflating selfPv/gridImport.
    val consumption = homePower + loadpointsPower
    val selfPv = minOf(pvProduction, consumption)
    val batterySegment = if (batteryDischarge > 0.5) minOf(batteryDischarge, consumption - selfPv) else batteryCharge
    val total = gridImport + selfPv + batterySegment + pvExport

    val segments = listOf(
        Theme.EVCC_GREEN to selfPv,
        Theme.EVCC_GREEN_DARKER to batterySegment,
        Theme.GRAY_MEDIUM to gridImport,
        Theme.EVCC_YELLOW to pvExport,
    ).filter { it.second > 0.5 }

    BoxWithConstraints(modifier = modifier.fillMaxWidth().height(28.dp)) {
        val barWidth = maxWidth
        Row(modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(8.dp))) {
            if (total <= 0.5 || segments.isEmpty()) {
                Box(
                    modifier = Modifier.fillMaxWidth().fillMaxHeight()
                        .background(Color(Theme.GRAY_MEDIUM).copy(alpha = 0.3f)),
                )
            } else {
                segments.forEach { (color, value) ->
                    val fraction = (value / total).toFloat().coerceAtLeast(0.001f)
                    val segmentWidth = barWidth * fraction
                    Box(
                        modifier = Modifier.weight(fraction).fillMaxHeight().background(Color(color)),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (segmentWidth >= MIN_WIDTH_FOR_VALUE) {
                            Text(
                                text = Format.fmtW(value, withUnit = segmentWidth >= MIN_WIDTH_FOR_UNIT),
                                color = Color.Black,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                overflow = TextOverflow.Clip,
                            )
                        }
                    }
                }
            }
        }
    }
}

private val MIN_WIDTH_FOR_VALUE: Dp = 36.dp
private val MIN_WIDTH_FOR_UNIT: Dp = 56.dp
