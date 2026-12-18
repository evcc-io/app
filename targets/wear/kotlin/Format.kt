package io.evcc.wear

import java.util.Locale

/**
 * Kotlin port of a SUBSET of evcc's web formatter (mirrors iOS Format.swift):
 * https://github.com/evcc-io/evcc/blob/master/assets/js/mixins/formatter.ts
 * Numbers use the device locale.
 *
 * Ported from targets/android-widget/kotlin/Format.kt (widget #255), trimmed
 * to what the watch shows.
 */
object Format {
    fun fmtNumber(value: Double, decimals: Int): String =
        String.format(Locale.getDefault(), "%.${decimals}f", value)

    /** Locale dependent, e.g. "72%" (en) or "72 %" (de). */
    fun fmtPercentage(value: Double): String =
        java.text.NumberFormat.getPercentInstance().format(value / 100)

    /** Power in W, auto-scaled to W/kW/MW. */
    fun fmtW(watt: Double): String {
        val unit: String
        val value: Double
        val digits: Int
        when {
            watt >= 10_000_000 -> { unit = "MW"; value = watt / 1_000_000; digits = 1 }
            watt >= 1000 || watt == 0.0 -> { unit = "kW"; value = watt / 1000; digits = 1 }
            else -> { unit = "W"; value = watt; digits = 0 }
        }
        return "${fmtNumber(value, digits)} $unit"
    }
}
