import AppIntents
import SwiftUI
import WidgetKit

@main
struct EvccWatchWidgetBundle: WidgetBundle {
  var body: some Widget {
    LoadpointComplication()
  }
}

/// Configured in the watch face editor (watchOS 26). Unset, empty or 0 means
/// "Automatic", which is also what an untouched complication shows.
struct LoadpointComplicationIntent: WidgetConfigurationIntent {
  static var title: LocalizedStringResource = "widget.loadpoint.name"
  static var description = IntentDescription("widget.loadpoint.description")

  @Parameter(title: "widget.config.server", optionsProvider: ServerOptions())
  var server: String?

  @Parameter(title: "widget.config.loadpoint", optionsProvider: LoadpointOptions())
  var loadpoint: Int?

  /// The pinned loadpoint as 1-based API index, nil for automatic.
  var pinnedLoadpoint: Int? { loadpoint.flatMap { $0 > 0 ? $0 : nil } }
}

struct ServerOptions: DynamicOptionsProvider {
  func results() async throws -> IntentItemCollection<String> {
    let automatic = IntentItem<String>(
      "", title: "watch.config.automatic", subtitle: "watch.config.automaticServer")
    return IntentItemCollection(sections: [
      IntentItemSection(items: [automatic] + WatchServerStore.servers().map { server in
        IntentItem<String>(
          server.id,
          title: LocalizedStringResource(stringLiteral: server.displayTitle),
          subtitle: LocalizedStringResource(stringLiteral: URL(string: server.url)?.host ?? server.url))
      })
    ])
  }
}

/// Loadpoints of the chosen server by name, disabled ones left out.
struct LoadpointOptions: DynamicOptionsProvider {
  @IntentParameterDependency<LoadpointComplicationIntent>(\.$server)
  var dependency

  func results() async throws -> IntentItemCollection<Int> {
    var items = [IntentItem<Int>(
      0, title: "watch.config.automatic", subtitle: "watch.config.automaticLoadpoint")]
    guard let server = WatchServerStore.server(id: dependency?.server) else {
      return IntentItemCollection(sections: [IntentItemSection(items: items)])
    }
    switch await ApiClient.fetch(server, jq: ".loadpoints", as: [Loadpoint].self) {
    case .success(let lps), .readOnly(let lps):
      items += lps.active.map { index, lp in
        let name = lp.title?.trimmingCharacters(in: .whitespaces) ?? ""
        let vehicle = lp.vehicleTitle?.trimmingCharacters(in: .whitespaces) ?? ""
        return IntentItem<Int>(
          index + 1,
          title: name.isEmpty ? "widget.loadpoint.name" : LocalizedStringResource(stringLiteral: name),
          subtitle: vehicle.isEmpty ? nil : LocalizedStringResource(stringLiteral: vehicle))
      }
    case .failure, .noData: break
    }
    return IntentItemCollection(sections: [IntentItemSection(items: items)])
  }
}

enum ComplicationState {
  case loadpoint(LoadpointVM, stale: Bool)
  case unreachable
  case notConfigured
}

struct ComplicationEntry: TimelineEntry {
  let date: Date
  let state: ComplicationState
  // Opens the watch app on this server and loadpoint.
  var url: URL? = nil
}

/// The loadpoint a complication showed last, with its 1-based API index.
struct ShownLoadpoint: Codable {
  let index: Int
  let loadpoint: Loadpoint

  /// Automatic: the first one charging, otherwise connected, otherwise the first.
  static func select(_ loadpoints: [Loadpoint], pinned: Int?) -> ShownLoadpoint? {
    if let pinned {
      guard pinned > 0, loadpoints.indices.contains(pinned - 1),
            loadpoints[pinned - 1].disabled != true else { return nil }
      return ShownLoadpoint(index: pinned, loadpoint: loadpoints[pinned - 1])
    }
    let active = loadpoints.active
    let pick = active.first { $0.element.charging == true }
      ?? active.first { $0.element.connected == true }
      ?? active.first
    return pick.map { ShownLoadpoint(index: $0.offset + 1, loadpoint: $0.element) }
  }
}

struct ComplicationProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> ComplicationEntry {
    ComplicationEntry(date: .now, state: .notConfigured)
  }

  func snapshot(for configuration: LoadpointComplicationIntent, in context: Context) async -> ComplicationEntry {
    await load(configuration)
  }

  func timeline(for configuration: LoadpointComplicationIntent, in context: Context) async -> Timeline<ComplicationEntry> {
    Timeline(entries: [await load(configuration)], policy: .after(.now.addingTimeInterval(15 * 60)))
  }

  // No presets: the watch face editor offers the settings.
  func recommendations() -> [AppIntentRecommendation<LoadpointComplicationIntent>] { [] }

  private func load(_ config: LoadpointComplicationIntent) async -> ComplicationEntry {
    guard let server = WatchServerStore.server(id: config.server) else {
      return ComplicationEntry(date: .now, state: .notConfigured)
    }
    let pinned = config.pinnedLoadpoint
    let cacheKey = "complication.\(server.id).\(pinned.map(String.init) ?? "auto")"
    let shown: ShownLoadpoint
    let stale: Bool
    switch await ApiClient.fetch(server, jq: ".loadpoints", as: [Loadpoint].self) {
    case .success(let list), .readOnly(let list):
      guard let selection = ShownLoadpoint.select(list, pinned: pinned) else {
        UserDefaults.standard.removeObject(forKey: cacheKey)
        return ComplicationEntry(date: .now, state: .notConfigured)
      }
      shown = selection
      stale = false
      UserDefaults.standard.set(try? JSONEncoder().encode(shown), forKey: cacheKey)
    case .noData:
      UserDefaults.standard.removeObject(forKey: cacheKey)
      return ComplicationEntry(date: .now, state: .notConfigured)
    case .failure:
      guard let data = UserDefaults.standard.data(forKey: cacheKey),
            let cached = try? JSONDecoder().decode(ShownLoadpoint.self, from: data),
            cached.loadpoint.disabled != true else {
        return ComplicationEntry(date: .now, state: .unreachable)
      }
      shown = cached
      stale = true
    }
    var link = URLComponents(string: "evcc://loadpoint")
    link?.queryItems = [URLQueryItem(name: "server", value: server.id),
                        URLQueryItem(name: "loadpoint", value: "\(shown.index)")]
    return ComplicationEntry(
      date: .now, state: .loadpoint(LoadpointVM.build(from: shown.loadpoint), stale: stale),
      url: link?.url)
  }
}

struct LoadpointComplication: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: "EvccLoadpointComplication", intent: LoadpointComplicationIntent.self,
                           provider: ComplicationProvider()) { entry in
      ComplicationView(entry: entry)
        .widgetURL(entry.url)
        .containerBackground(.fill.tertiary, for: .widget)
    }
    .configurationDisplayName(LocalizedStringResource("widget.loadpoint.name"))
    .description(LocalizedStringResource("widget.loadpoint.description"))
    .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryRectangular, .accessoryInline])
  }
}

struct ComplicationView: View {
  let entry: ComplicationEntry
  @Environment(\.widgetFamily) private var family

  var body: some View {
    switch entry.state {
    case .loadpoint(let vm, let stale):
      switch family {
      case .accessoryCircular: circular(vm, stale: stale)
      case .accessoryCorner: corner(vm, stale: stale)
      case .accessoryInline: inline(vm, stale: stale)
      default: rectangular(vm, stale: stale)
      }
    case .unreachable:
      placeholder("wifi.slash", L.t("widget.unreachable.title"))
    case .notConfigured:
      placeholder("iphone", L.t("watch.empty.title"))
    }
  }

  private func accent(_ vm: LoadpointVM) -> Color { vm.heating ? .evccOrange : .evccDarkGreen }

  /// evcc's lightning marks charging. One fixed icon: evcc's per-loadpoint icon list is not mirrored.
  private func lightning(size: CGFloat) -> some View {
    Image(decorative: "lightning")
      .resizable()
      .scaledToFit()
      .frame(width: size, height: size)
  }

  /// SF Symbol for text the system draws (corner, inline): offline when stale, a bolt while charging.
  private func symbol(_ vm: LoadpointVM, stale: Bool) -> String? {
    stale ? "wifi.slash" : vm.status.active ? "bolt.fill" : nil
  }

  /// Circular: offline, lightning, or the device when there is nothing else to
  /// mark (SF Symbols there, evcc's car turns to mush at this size).
  @ViewBuilder
  private func mark(_ vm: LoadpointVM, stale: Bool, size: CGFloat) -> some View {
    if !stale && vm.status.active {
      lightning(size: size)
    } else {
      Image(systemName: stale ? "wifi.slash" : vm.heating ? "flame.fill" : "car.fill")
        .font(.system(size: size, weight: .semibold))
    }
  }

  // 270° arc filled to the value. Drawn by hand: the system's open gauge only
  // marks the value with a dot, its filled one is a closed ring.
  private func arc(_ value: Double, color: Color) -> some View {
    let line = StrokeStyle(lineWidth: 5, lineCap: .round)
    return ZStack {
      Circle().trim(from: 0, to: 0.75).stroke(color.opacity(0.3), style: line)
      Circle().trim(from: 0, to: 0.75 * value).stroke(color, style: line).widgetAccentable()
    }
    .rotationEffect(.degrees(135))
    .padding(2.5)
  }

  // Charge level as an arc with the mark in its gap. Without a charge level
  // the charged energy takes the place of the arc.
  @ViewBuilder
  private func circular(_ vm: LoadpointVM, stale: Bool) -> some View {
    let color = stale ? Color.bsGrayMedium : accent(vm)
    let disconnected = vm.status == .disconnected
    if vm.fill != nil || disconnected {
      arc(disconnected ? 0 : vm.fill ?? 0, color: color)
        .overlay {
          Text(disconnected ? "–" : vm.metricValue)
            .font(.system(size: 20, weight: .bold))
            .monospacedDigit()
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .padding(.horizontal, 6)
            .offset(y: -1)
        }
        .overlay(alignment: .bottom) {
          mark(vm, stale: stale, size: 11).foregroundStyle(color).widgetAccentable()
        }
    } else {
      VStack(spacing: 0) {
        mark(vm, stale: stale, size: 12).foregroundStyle(color).widgetAccentable()
        Text(vm.metricValue)
          .font(.system(size: 16, weight: .bold))
          .monospacedDigit()
          .lineLimit(1)
          .minimumScaleFactor(0.7)
        Text(vm.metricUnit).font(.system(size: 10, weight: .bold)).foregroundStyle(.secondary)
      }
    }
  }

  // Name with the value at the right, the charge level as a bar below.
  private func rectangular(_ vm: LoadpointVM, stale: Bool) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack(alignment: .firstTextBaseline, spacing: 4) {
        Group {
          if stale {
            Image(systemName: "wifi.slash").font(.footnote.weight(.semibold))
          } else if vm.status.active {
            lightning(size: 14).alignmentGuide(.firstTextBaseline) { $0[.bottom] - 2 }
          }
        }
        .foregroundStyle(accent(vm))
        .widgetAccentable()
        Text(name(vm))
          .font(.footnote.weight(.semibold))
          .lineLimit(1)
          .frame(maxWidth: .infinity, alignment: .leading)
        HStack(alignment: .firstTextBaseline, spacing: 2) {
          Text(vm.metricValue).font(.footnote.weight(.bold)).monospacedDigit()
          Text(vm.metricUnit).font(.footnote)
        }
        .fixedSize()
      }
      // Without a charge level the bar is full while charging, empty otherwise.
      let color = stale ? Color.bsGrayMedium : accent(vm)
      ProgressBar(fill: vm.fill ?? (vm.status.active ? 1 : 0), color: color,
                  striped: vm.status.active && !stale,
                  stripe: vm.heating ? .orangeStripe : .evccDarkerGreen,
                  track: color.opacity(0.3))
        .widgetAccentable()
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  @ViewBuilder
  private func placeholder(_ symbol: String, _ text: String) -> some View {
    if family == .accessoryInline {
      Label(text, systemImage: symbol)
    } else {
      VStack(spacing: 2) {
        Image(systemName: symbol)
        if family == .accessoryRectangular {
          Text(text).font(.caption).lineLimit(2)
        }
      }
    }
  }

  private func name(_ vm: LoadpointVM) -> String {
    vm.title.isEmpty ? L.t("widget.loadpoint.name") : vm.title
  }

  // The value in the corner, the charge level as the curved bar along the bezel.
  private func corner(_ vm: LoadpointVM, stale: Bool) -> some View {
    let value = Text("\(vm.metricValue) \(vm.metricUnit)")
    return Group {
      if let symbol = symbol(vm, stale: stale) {
        Text("\(Image(systemName: symbol)) \(value)")
      } else {
        value
      }
    }
    .font(.system(size: 14, weight: .bold))
    .monospacedDigit()
    .widgetCurvesContent()
    .widgetLabel {
      if let fill = vm.fill {
        ProgressView(value: fill).tint(stale ? Color.bsGrayMedium : accent(vm))
          .widgetAccentable()
      } else {
        Text(name(vm))
      }
    }
  }

  // One line that the system cuts at the end: numbers first, the name gives way.
  @ViewBuilder
  private func inline(_ vm: LoadpointVM, stale: Bool) -> some View {
    let power = vm.status.active ? " · \(vm.power.value) \(vm.power.unit)" : ""
    let text = "\(vm.metricValue) \(vm.metricUnit)\(power) · \(name(vm))"
    if let symbol = symbol(vm, stale: stale) {
      Label(text, systemImage: symbol)
    } else {
      Text(text)
    }
  }
}
