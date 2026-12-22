import SwiftUI
import WidgetKit

enum WidgetState {
  case solar(SolarVM)
  case series(SeriesVM, ForecastDataType)  // price / co2 / feedin
  case noData(ForecastDataType)
  case loginRequired(ForecastDataType)
  case unreachable(ForecastDataType)
  case notConfigured
}

struct ForecastEntry: TimelineEntry {
  let date: Date
  let state: WidgetState
  let serverId: String?  // for the deep link, so tapping switches the app's server
}

private func nextReload() -> Date {
  Calendar.current.date(byAdding: .minute, value: 60, to: .now) ?? .now.addingTimeInterval(3600)
}

private func singleTimeline(_ entry: ForecastEntry) -> Timeline<ForecastEntry> {
  Timeline(entries: [entry], policy: .after(nextReload()))
}

// MARK: - Solar provider

struct SolarProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> ForecastEntry {
    ForecastEntry(date: .now, state: .notConfigured, serverId: nil)
  }

  func snapshot(for configuration: ConfigurationAppIntent, in context: Context) async -> ForecastEntry {
    await load(configuration)
  }

  func timeline(for configuration: ConfigurationAppIntent, in context: Context) async -> Timeline<ForecastEntry> {
    singleTimeline(await load(configuration))
  }

  private func load(_ config: ConfigurationAppIntent) async -> ForecastEntry {
    guard let server = SharedStore.server(id: config.server) else {
      return ForecastEntry(date: .now, state: .notConfigured, serverId: nil)
    }
    let state: WidgetState
    // newer evcc versions send the timeseries as .forecast.solar and the daily values as .forecast.solarDetails.days
    let solar = "(.forecast|if (.solar|type)==\"array\" then {scale:.solarDetails.scale,tomorrow:.solarDetails.days[1],timeseries:.solar} else .solar end)"
    switch await ApiClient.fetch(
      server, jq: "{adjusted:.solarAdjusted,timezone:.timezone,solar:\(solar)}", as: SolarPayload.self)
    {
    case .success(let p):
      state = p.solar
        .flatMap { SolarVM.build(solar: $0, adjusted: p.adjusted ?? false, timezone: p.timezone) }
        .map(WidgetState.solar) ?? .noData(.solar)
    case .noData: state = .noData(.solar)
    case .loginRequired: state = .loginRequired(.solar)
    case .failure: state = .unreachable(.solar)
    }
    return ForecastEntry(date: .now, state: state, serverId: server.id)
  }
}

// MARK: - Price / CO₂ / feed-in provider

struct ForecastProvider: AppIntentTimelineProvider {
  let dataType: ForecastDataType

  func placeholder(in context: Context) -> ForecastEntry {
    ForecastEntry(date: .now, state: .notConfigured, serverId: nil)
  }

  func snapshot(for configuration: ConfigurationAppIntent, in context: Context) async -> ForecastEntry {
    await load(configuration)
  }

  func timeline(for configuration: ConfigurationAppIntent, in context: Context) async -> Timeline<ForecastEntry> {
    singleTimeline(await load(configuration))
  }

  private func load(_ config: ConfigurationAppIntent) async -> ForecastEntry {
    guard let server = SharedStore.server(id: config.server) else {
      return ForecastEntry(date: .now, state: .notConfigured, serverId: nil)
    }
    let state: WidgetState
    switch dataType {
    case .price: state = await series(server, slotsJq: ".forecast.grid", type: .price)
    case .feedin: state = await series(server, slotsJq: ".forecast.feedin", type: .feedin)
    case .co2: state = await series(server, slotsJq: ".forecast.co2", type: .co2)
    case .solar: state = .noData(.solar)  // solar has its own provider
    }
    return ForecastEntry(date: .now, state: state, serverId: server.id)
  }

  // price + feed-in carry the site currency so evcc's price rules apply, CO₂ has none
  private func series(_ server: StoredServer, slotsJq: String, type: ForecastDataType) async -> WidgetState {
    let jq = "{currency:.currency,timezone:.timezone,slots:\(slotsJq)}"
    switch await ApiClient.fetch(server, jq: jq, as: SeriesPayload.self) {
    case .success(let p):
      guard let slots = p.slots else { return .noData(type) }
      let currency = type == .co2 ? nil : p.currency ?? "EUR"
      return SeriesVM.build(from: slots, currency: currency, timezone: p.timezone)
        .map { WidgetState.series($0, type) } ?? .noData(type)
    case .noData: return .noData(type)
    case .loginRequired: return .loginRequired(type)
    case .failure: return .unreachable(type)
    }
  }
}

// MARK: - Four dedicated widgets (one per data type)

struct SolarWidget: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: "EvccSolarWidget", intent: ConfigurationAppIntent.self,
                           provider: SolarProvider()) { entry in
      ForecastWidgetView(entry: entry)
    }
    .configurationDisplayName(LocalizedStringResource("widget.name.solar"))
    .description(LocalizedStringResource("widget.description.solar"))
    .supportedFamilies([.systemMedium])
  }
}

struct PriceWidget: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: "EvccPriceWidget", intent: ConfigurationAppIntent.self,
                           provider: ForecastProvider(dataType: .price)) { entry in
      ForecastWidgetView(entry: entry)
    }
    .configurationDisplayName(LocalizedStringResource("widget.name.price"))
    .description(LocalizedStringResource("widget.description.price"))
    .supportedFamilies([.systemMedium])
  }
}

struct Co2Widget: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: "EvccCo2Widget", intent: ConfigurationAppIntent.self,
                           provider: ForecastProvider(dataType: .co2)) { entry in
      ForecastWidgetView(entry: entry)
    }
    .configurationDisplayName(LocalizedStringResource("widget.name.co2"))
    .description(LocalizedStringResource("widget.description.co2"))
    .supportedFamilies([.systemMedium])
  }
}

struct FeedinWidget: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: "EvccFeedinWidget", intent: ConfigurationAppIntent.self,
                           provider: ForecastProvider(dataType: .feedin)) { entry in
      ForecastWidgetView(entry: entry)
    }
    .configurationDisplayName(LocalizedStringResource("widget.name.feedin"))
    .description(LocalizedStringResource("widget.description.feedin"))
    .supportedFamilies([.systemMedium])
  }
}
