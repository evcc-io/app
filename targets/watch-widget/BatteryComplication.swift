import AppIntents
import SwiftUI
import WidgetKit

/// Home battery charge level. Picked as a preset per server with a battery,
/// unset means the first server.
struct BatteryComplicationIntent: WidgetConfigurationIntent {
  static var title: LocalizedStringResource = "watch.flow.battery"

  @Parameter(title: "widget.config.server") var server: String?

  init() {}
  init(server: String) { self.server = server }
}

struct BatteryEntry: TimelineEntry {
  enum State {
    // nil: the server has no battery.
    case soc(Double?, stale: Bool)
    case unreachable
    case notConfigured
  }

  let date = Date.now
  let state: State
  var url: URL? = nil

  static let sample = BatteryEntry(state: .soc(75, stale: false))
}

struct BatteryProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> BatteryEntry { .sample }

  func snapshot(for configuration: BatteryComplicationIntent, in context: Context) async -> BatteryEntry {
    context.isPreview && configuration.server == nil ? .sample : await load(configuration)
  }

  func timeline(for configuration: BatteryComplicationIntent, in context: Context) async -> Timeline<BatteryEntry> {
    Timeline(entries: [await load(configuration)], policy: .after(.now.addingTimeInterval(15 * 60)))
  }

  func recommendations() -> [AppIntentRecommendation<BatteryComplicationIntent>] {
    let servers = WatchServerStore.servers()
    return servers.filter { BatteryServers.contains($0.id) }.map { server in
      var name = L.t("watch.flow.battery")
      if servers.count > 1 { name += " · \(server.displayTitle)" }
      return AppIntentRecommendation(intent: BatteryComplicationIntent(server: server.id), description: name)
    }
  }

  private func load(_ config: BatteryComplicationIntent) async -> BatteryEntry {
    guard let server = WatchServerStore.server(id: config.server) else {
      return BatteryEntry(state: .notConfigured)
    }
    let cacheKey = "battery.\(server.id)"
    let state: BatteryEntry.State
    switch await ApiClient.fetch(server, jq: ".battery.soc", as: Double.self) {
    case .success(let soc), .readOnly(let soc):
      UserDefaults.standard.set(soc, forKey: cacheKey)
      state = .soc(soc, stale: false)
    case .noData:
      UserDefaults.standard.removeObject(forKey: cacheKey)
      state = .soc(nil, stale: false)
    case .failure:
      let cached = UserDefaults.standard.object(forKey: cacheKey) as? Double
      state = cached.map { .soc($0, stale: true) } ?? .unreachable
    }
    var link = URLComponents(string: "evcc://overview")
    link?.queryItems = [URLQueryItem(name: "server", value: server.id)]
    return BatteryEntry(state: state, url: link?.url)
  }
}

struct BatteryComplication: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: "EvccBatteryComplication", intent: BatteryComplicationIntent.self,
                           provider: BatteryProvider()) { entry in
      BatteryComplicationView(entry: entry)
        .widgetURL(entry.url)
        .containerBackground(.fill.tertiary, for: .widget)
    }
    .configurationDisplayName(LocalizedStringResource("watch.flow.battery"))
    .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryRectangular, .accessoryInline])
  }
}

struct BatteryComplicationView: View {
  let entry: BatteryEntry
  @Environment(\.widgetFamily) private var family

  var body: some View {
    switch entry.state {
    case .soc(let soc, let stale):
      let color = stale ? Color.bsGrayMedium : .evccDarkerGreen
      let fill = min(max((soc ?? 0) / 100, 0), 1)
      let value = soc.map { Format.fmtPercentage($0) } ?? "–"
      // SF Symbols in the small forms: evcc's battery turns to mush at this size.
      let symbol = stale ? "wifi.slash" : "battery.\(Int((fill * 4).rounded()) * 25)percent"
      switch family {
      case .accessoryCircular:
        ComplicationArc(value: fill, color: color)
          .overlay {
            Text(soc.map { Format.fmtNumber($0, 0) } ?? "–")
              .font(.system(size: 20, weight: .bold))
              .monospacedDigit()
              .minimumScaleFactor(0.7)
              .offset(y: -1)
          }
          .overlay(alignment: .bottom) {
            Image(systemName: symbol).font(.system(size: 10, weight: .semibold))
              .foregroundStyle(color).widgetAccentable()
          }
      case .accessoryCorner:
        Text("\(Image(systemName: symbol)) \(value)")
          .font(.system(size: 14, weight: .bold))
          .monospacedDigit()
          .widgetCurvesContent()
          .widgetLabel {
            ProgressView(value: fill).tint(color).widgetAccentable()
          }
      case .accessoryInline:
        Label("\(value) · \(L.t("watch.flow.battery"))", systemImage: symbol)
      default:
        VStack(alignment: .leading, spacing: 6) {
          HStack(alignment: .firstTextBaseline, spacing: 4) {
            if stale {
              Image(systemName: symbol).font(.footnote.weight(.semibold)).foregroundStyle(color)
            }
            Text(L.t("watch.flow.battery"))
              .font(.footnote.weight(.semibold))
              .lineLimit(1)
              .frame(maxWidth: .infinity, alignment: .leading)
            Text(value).font(.footnote.weight(.bold)).monospacedDigit().fixedSize()
          }
          ProgressBar(fill: fill, color: color, striped: false, stripe: color, track: color.opacity(0.3))
            .widgetAccentable()
        }
      }
    case .unreachable:
      ComplicationPlaceholder(symbol: "wifi.slash", text: L.t("widget.unreachable.title"))
    case .notConfigured:
      ComplicationPlaceholder(symbol: "iphone", text: L.t("watch.empty.title"))
    }
  }
}
