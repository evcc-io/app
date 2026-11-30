package io.evcc.wear

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Co2
import androidx.compose.material.icons.filled.Payments
import androidx.compose.material.icons.filled.WbSunny
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material.CircularProgressIndicator
import androidx.wear.compose.material.Icon
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.Text

private enum class ForecastType { SOLAR, PRICE, CO2 }

/**
 * Forecast page: solar/price/CO2 side by side (docs/watch.md decision 12),
 * picked with a small icon row since labels would not fit three-wide on a
 * round screen (decision 16: numbers over text). Each type shows its
 * current/today value plus a range, the same shape as the forecast widgets
 * (decision 1) without their chart, which needs more width than this screen
 * has. A type is only offered when the site has that forecast configured.
 */
@Composable
fun ForecastScreen(solar: SolarVM?, price: SeriesVM?, co2: SeriesVM?, loading: Boolean) {
    val available = remember(solar, price, co2) {
        buildList {
            if (solar != null) add(ForecastType.SOLAR)
            if (price != null) add(ForecastType.PRICE)
            if (co2 != null) add(ForecastType.CO2)
        }
    }
    var selected by remember { mutableStateOf<ForecastType?>(null) }
    LaunchedEffect(available) {
        if (selected !in available) selected = available.firstOrNull()
    }

    Column(
        modifier = Modifier.fillMaxSize().padding(horizontal = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        if (available.isEmpty()) {
            if (loading) {
                CircularProgressIndicator(progress = 0f)
            } else {
                MessageScreen(
                    title = stringResource(R.string.widget_noData_title),
                    message = stringResource(R.string.widget_noData_body),
                )
            }
            return@Column
        }

        if (available.size > 1) {
            Row(horizontalArrangement = Arrangement.spacedBy(14.dp), modifier = Modifier.padding(bottom = 10.dp)) {
                available.forEach { type ->
                    val isSelected = type == selected
                    Icon(
                        iconFor(type),
                        contentDescription = stringResource(labelRes(type)),
                        tint = if (isSelected) MaterialTheme.colors.onSurface else MaterialTheme.colors.onSurfaceVariant,
                        modifier = Modifier.size(18.dp).clickable { selected = type },
                    )
                }
            }
        }

        when (selected) {
            ForecastType.SOLAR -> solar?.let { SolarForecastContent(it) }
            ForecastType.PRICE -> price?.let { SeriesForecastContent(it) }
            ForecastType.CO2 -> co2?.let { SeriesForecastContent(it) }
            null -> {}
        }
    }
}

@Composable
private fun SolarForecastContent(vm: SolarVM) {
    val (value, unit) = splitValueUnit(Format.fmtWh(vm.todayRemainingWh))
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Row(verticalAlignment = Alignment.Bottom) {
            Text(value, style = MaterialTheme.typography.display2, fontWeight = FontWeight.Bold)
            Text(" $unit", style = MaterialTheme.typography.caption1, color = MaterialTheme.colors.onSurfaceVariant)
        }
        Text(
            stringResource(R.string.widget_solar_remaining),
            style = MaterialTheme.typography.caption2,
            color = MaterialTheme.colors.onSurfaceVariant,
        )
        if (vm.tomorrowWh > 0.5) {
            Text(
                "${stringResource(R.string.widget_solar_tomorrow)}: ${Format.fmtWh(vm.tomorrowWh)}",
                style = MaterialTheme.typography.caption2,
                color = MaterialTheme.colors.onSurfaceVariant,
                modifier = Modifier.padding(top = 8.dp),
            )
        }
    }
}

@Composable
private fun SeriesForecastContent(vm: SeriesVM) {
    fun fmt(v: Double) = if (vm.currency != null) Format.fmtPricePerKWh(v, vm.currency) else Format.fmtCo2(v)
    val (value, unit) = splitValueUnit(vm.current?.let(::fmt) ?: "-")
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Row(verticalAlignment = Alignment.Bottom) {
            Text(value, style = MaterialTheme.typography.display2, fontWeight = FontWeight.Bold)
            Text(" $unit", style = MaterialTheme.typography.caption1, color = MaterialTheme.colors.onSurfaceVariant)
        }
        Text(
            stringResource(R.string.widget_now),
            style = MaterialTheme.typography.caption2,
            color = MaterialTheme.colors.onSurfaceVariant,
        )
        Spacer(Modifier.height(8.dp))
        Text(
            "${fmt(vm.minV)} … ${fmt(vm.maxV)}",
            style = MaterialTheme.typography.caption2,
            color = MaterialTheme.colors.onSurfaceVariant,
        )
    }
}

private fun iconFor(type: ForecastType): ImageVector = when (type) {
    ForecastType.SOLAR -> Icons.Filled.WbSunny
    ForecastType.PRICE -> Icons.Filled.Payments
    ForecastType.CO2 -> Icons.Filled.Co2
}

private fun labelRes(type: ForecastType): Int = when (type) {
    ForecastType.SOLAR -> R.string.widget_type_solar
    ForecastType.PRICE -> R.string.widget_type_price
    ForecastType.CO2 -> R.string.widget_type_co2
}
