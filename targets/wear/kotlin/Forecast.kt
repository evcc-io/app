package io.evcc.wear

import org.json.JSONArray
import org.json.JSONObject

/**
 * Solar forecast timeseries point. Ported from targets/widget/Models.swift's
 * SolarPoint: newer evcc versions send `[ts, val]` (unix seconds, W); older
 * ones send `{ts, val}`.
 */
data class SolarPoint(val tsMillis: Long, val watts: Double) {
    companion object {
        fun parse(el: Any?): SolarPoint? = when (el) {
            is JSONArray -> runCatching {
                SolarPoint((el.getDouble(0) * 1000).toLong(), el.getDouble(1))
            }.getOrNull()
            is JSONObject -> runCatching {
                SolarPoint((el.getDouble("ts") * 1000).toLong(), el.getDouble("val"))
            }.getOrNull()
            else -> null
        }
    }
}

/** `.forecast.solar`. Ported from targets/widget/Models.swift's SolarForecast. */
data class SolarForecast(
    val scale: Double?,
    val tomorrowWh: Double?,
    val timeseries: List<SolarPoint>,
) {
    companion object {
        fun parse(o: JSONObject): SolarForecast {
            val ts = (o.optJSONArray("timeseries") ?: JSONArray()).let { arr ->
                (0 until arr.length()).mapNotNull { SolarPoint.parse(arr.get(it)) }
            }
            val tomorrow = o.optJSONObject("tomorrow")
            return SolarForecast(
                scale = if (o.has("scale") && !o.isNull("scale")) o.optDouble("scale") else null,
                tomorrowWh = tomorrow?.let { if (it.has("energy") && !it.isNull("energy")) it.optDouble("energy") else null },
                timeseries = ts,
            )
        }
    }
}

/**
 * One price/CO2/feed-in slot. Ported from targets/widget/Models.swift's
 * ForecastSlot: newer evcc versions send `[start, end, value]` (unix
 * seconds); older ones send `{start, end, value}` with ISO-8601 strings -
 * the app only targets newer evcc (same assumption as SolarPoint above), so
 * only the array form plus a unix-seconds object form are handled.
 */
data class ForecastSlot(val startMillis: Long, val value: Double) {
    companion object {
        fun parse(el: Any?): ForecastSlot? = when (el) {
            is JSONArray -> runCatching {
                ForecastSlot((el.getDouble(0) * 1000).toLong(), el.getDouble(2))
            }.getOrNull()
            is JSONObject -> runCatching {
                ForecastSlot((el.getDouble("start") * 1000).toLong(), el.getDouble("value"))
            }.getOrNull()
            else -> null
        }

        fun parseArray(a: JSONArray?): List<ForecastSlot> =
            (0 until (a?.length() ?: 0)).mapNotNull { parse(a!!.get(it)) }
    }
}

/** GET `{adjusted:.solarAdjusted,solar:.forecast.solar}` response. */
object Forecast {
    const val SOLAR_JQ = "{adjusted:.solarAdjusted,solar:.forecast.solar}"

    // one combined query for the forecast page: solar + price (grid import) + co2.
    const val ALL_JQ = "{adjusted:.solarAdjusted,solar:.forecast.solar," +
        "currency:.currency,price:.forecast.grid,co2:.forecast.co2}"

    // single-series queries for the price/CO2 tiles (ForecastTileService's pattern).
    const val PRICE_JQ = "{currency:.currency,slots:.forecast.grid}"
    const val CO2_JQ = ".forecast.co2"

    fun parseSolar(json: String): Pair<SolarForecast, Boolean>? = runCatching {
        val o = JSONObject(json)
        val solar = o.optJSONObject("solar") ?: return null
        SolarForecast.parse(solar) to o.optBoolean("adjusted", false)
    }.getOrNull()

    /** Parses a [PRICE_JQ] `{currency, slots}` response. */
    fun parsePrice(json: String, nowMillis: Long = System.currentTimeMillis()): SeriesVM? = runCatching {
        val o = JSONObject(json)
        val currency = o.optString("currency").takeIf { it.isNotEmpty() } ?: "EUR"
        SeriesVM.build(ForecastSlot.parseArray(o.optJSONArray("slots")), currency, nowMillis)
    }.getOrNull()

    /** Parses a [CO2_JQ] bare-array response. */
    fun parseCo2(json: String, nowMillis: Long = System.currentTimeMillis()): SeriesVM? = runCatching {
        SeriesVM.build(ForecastSlot.parseArray(JSONArray(json)), null, nowMillis)
    }.getOrNull()

    /** Parses an [ALL_JQ] response into (solarVM, priceVM, co2VM); any of the
     *  three may be null if the site has no such forecast configured. */
    fun parseAll(json: String, nowMillis: Long = System.currentTimeMillis()): Triple<SolarVM?, SeriesVM?, SeriesVM?> = runCatching {
        val o = JSONObject(json)
        val solarVM = o.optJSONObject("solar")?.let { SolarForecast.parse(it) }
            ?.let { SolarVM.build(it, o.optBoolean("adjusted", false), nowMillis) }
        val currency = o.optString("currency").takeIf { it.isNotEmpty() } ?: "EUR"
        val priceVM = ForecastSlot.parseArray(o.optJSONArray("price"))
            .let { SeriesVM.build(it, currency, nowMillis) }
        val co2VM = ForecastSlot.parseArray(o.optJSONArray("co2"))
            .let { SeriesVM.build(it, null, nowMillis) }
        Triple(solarVM, priceVM, co2VM)
    }.getOrDefault(Triple(null, null, null))
}

/** Current/min/max/avg over the 48h window for price, CO2 or feed-in.
 *  `currency == null` means CO2. Ported from targets/widget/Models.swift's
 *  SeriesVM.build. [series] is the same window's raw values, for the tile's
 *  forecast chart (ChartRenderer), times included so it can draw day
 *  dividers/weekday labels like the widget's own chart does. */
data class SeriesVM(
    val current: Double?,
    val minV: Double,
    val maxV: Double,
    val avg: Double,
    val currency: String?,
    val series: List<Pair<Long, Double>>,
) {
    companion object {
        fun build(slots: List<ForecastSlot>, currency: String?, nowMillis: Long = System.currentTimeMillis()): SeriesVM? {
            if (slots.isEmpty()) return null
            val endMillis = nowMillis + 48L * 3600 * 1000
            val windowed = slots.filter { it.startMillis >= nowMillis && it.startMillis < endMillis }
            if (windowed.isEmpty()) return null
            val raws = windowed.map { it.value }
            val avg = raws.sum() / raws.size
            val current = windowed.firstOrNull { it.startMillis <= nowMillis } ?: windowed.first()
            val series = windowed.map { it.startMillis to it.value }
            return SeriesVM(current.value, raws.min(), raws.max(), avg, currency, series)
        }
    }
}

/** Today-remaining + tomorrow solar energy, plus the forecast's current power.
 *  Ported from targets/widget/Models.swift's SolarVM.build. [series] is the
 *  same 48h window's scaled power values (with times), for the tile's
 *  forecast chart. */
data class SolarVM(
    val currentPowerW: Double?,
    val todayRemainingWh: Double,
    val tomorrowWh: Double,
    val series: List<Pair<Long, Double>>,
) {
    companion object {
        fun build(f: SolarForecast, adjusted: Boolean, nowMillis: Long = System.currentTimeMillis()): SolarVM? {
            if (f.timeseries.isEmpty()) return null
            val scale = if (adjusted) (f.scale ?: 1.0) else 1.0
            val endMillis = nowMillis + 48L * 3600 * 1000
            val nextMidnight = java.util.Calendar.getInstance().apply {
                timeInMillis = nowMillis
                set(java.util.Calendar.HOUR_OF_DAY, 0)
                set(java.util.Calendar.MINUTE, 0)
                set(java.util.Calendar.SECOND, 0)
                set(java.util.Calendar.MILLISECOND, 0)
                add(java.util.Calendar.DAY_OF_MONTH, 1)
            }.timeInMillis
            val divider = if (nextMidnight > nowMillis && nextMidnight < endMillis) nextMidnight else endMillis

            val inWindow = f.timeseries.filter { it.tsMillis >= nowMillis && it.tsMillis < endMillis }
            if (inWindow.isEmpty()) return null
            val todayItems = inWindow.filter { it.tsMillis < divider }
            // 15-min slots -> 0.25h; matches the iOS port's own assumption.
            val todayRemainingWh = todayItems.sumOf { it.watts * scale * 0.25 }
            val tomorrowWh = (f.tomorrowWh ?: 0.0) * scale
            val currentPowerW = f.timeseries.lastOrNull { it.tsMillis <= nowMillis }?.watts?.times(scale)
            return SolarVM(currentPowerW, todayRemainingWh, tomorrowWh, inWindow.map { it.tsMillis to it.watts * scale })
        }
    }
}
