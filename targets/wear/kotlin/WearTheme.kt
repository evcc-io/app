package io.evcc.wear

import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.wear.compose.material.Colors
import androidx.wear.compose.material.MaterialTheme

/** Wear Compose MaterialTheme wired to [Theme]'s ARGB tokens. */
@Composable
fun EvccWearTheme(content: @Composable () -> Unit) {
    val colors = Colors(
        primary = Color(Theme.EVCC_GREEN),
        primaryVariant = Color(Theme.EVCC_GREEN_DARKER),
        secondary = Color(Theme.EVCC_ORANGE),
        secondaryVariant = Color(Theme.EVCC_ORANGE),
        background = Color.Black,
        surface = Color(Theme.CARD),
        error = Color(Theme.EVCC_ORANGE),
        onPrimary = Color.Black,
        onSecondary = Color.Black,
        onBackground = Color(Theme.TEXT_PRIMARY),
        onSurface = Color(Theme.TEXT_PRIMARY),
        onSurfaceVariant = Color(Theme.TEXT_SECONDARY),
        onError = Color.Black,
    )
    MaterialTheme(colors = colors, content = content)
}
