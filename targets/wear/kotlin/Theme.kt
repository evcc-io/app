package io.evcc.wear

/**
 * evcc brand + energy color tokens as raw ARGB ints, for protolayout
 * (`ColorBuilders.argb(...)`) and as `Color(Theme.X)` in Compose. Values
 * mirror targets/android-widget/kotlin/Theme.kt (widget #255) and
 * targets/widget/Colors.swift. Dark only: Wear OS has no light theme.
 */
object Theme {
    const val EVCC_GREEN = 0xFF0FDE41.toInt()        // brand green
    const val EVCC_GREEN_DARKER = 0xFF0BA631.toInt() // battery, stripes
    const val EVCC_ORANGE = 0xFFFF9000.toInt()       // heating
    private const val ORANGE_STRIPE = 0xFFCC7400.toInt()
    const val EVCC_YELLOW = 0xFFFAF000.toInt()       // grid export, --evcc-yellow
    const val GRAY_MEDIUM = 0xFF93949E.toInt()       // inactive

    const val CARD = 0xFF1C1C1E.toInt()
    const val TEXT_PRIMARY = 0xFFFFFFFF.toInt()
    const val TEXT_SECONDARY = 0xB3FFFFFF.toInt() // 70% white
    const val TRACK = 0xFF38383A.toInt()

    /** gray unless active; brand green unless heating, then orange. */
    fun statusColor(active: Boolean, heating: Boolean): Int = when {
        !active -> GRAY_MEDIUM
        heating -> EVCC_ORANGE
        else -> EVCC_GREEN
    }

    /** Darker stripe on the bar while charging or heating. */
    fun barStripe(heating: Boolean): Int = if (heating) ORANGE_STRIPE else EVCC_GREEN_DARKER
}
