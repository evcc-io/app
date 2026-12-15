import Foundation
import WatchKit
import WidgetKit

/// Subset of /api/state shown on the watch.
struct SiteState: Codable {
  let siteTitle: String?
  let pvPower: Double?
  let homePower: Double?
  let gridPower: Double?
  let batterySoc: Double?
  let batteryPower: Double?
  let loadpoints: [Loadpoint]?

  static let jq =
    "{siteTitle, pvPower, homePower, gridPower: .grid.power, batterySoc: .battery.soc, batteryPower: .battery.power, loadpoints}"
}

/// Polls the selected server while the app is in the foreground. Keeps the last
/// good state (also across launches) so a short outage shows stale values
/// instead of an empty screen.
@MainActor
final class SiteModel: ObservableObject {
  @Published private(set) var state: SiteState?
  @Published private(set) var lastUpdate: Date?
  @Published private(set) var unreachable = false
  @Published private(set) var errorDetail: String?
  @Published private(set) var pendingModes: [Int: String] = [:]
  @Published var modeFailed = false

  /// The server rejected the credentials, as opposed to not answering.
  var authFailed: Bool { unreachable && errorDetail == "HTTP 401" }

  private var serverId: String?
  private var complicationKey: String?
  private static let interval: Duration = .seconds(10)

  func poll(_ server: StoredServer) async {
    if serverId != server.id {
      serverId = server.id
      pendingModes = [:]
      unreachable = false
      (state, lastUpdate) = Self.cached(server.id)
    }
    while !Task.isCancelled {
      await refresh(server)
      try? await Task.sleep(for: Self.interval)
    }
  }

  func refresh(_ server: StoredServer) async {
    switch await ApiClient.fetch(server, jq: SiteState.jq, as: SiteState.self) {
    case .success(let s):
      guard server.id == serverId else { return }
      state = s
      lastUpdate = Date()
      unreachable = false
      Self.cache(s, server.id)
      // Complications show mode and status: reload them when either changes.
      let key = (s.loadpoints ?? [])
        .map { "\($0.mode ?? "")\($0.charging == true)\($0.connected == true)\($0.enabled == true)" }
        .joined(separator: "|")
      if key != complicationKey {
        complicationKey = key
        WidgetCenter.shared.reloadAllTimelines()
      }
      // The complication picker offers one preset per loadpoint, by name.
      let titles = Dictionary(uniqueKeysWithValues: (s.loadpoints ?? []).active.map {
        (String($0.offset + 1), $0.element.title?.trimmingCharacters(in: .whitespaces) ?? "")
      })
      if LoadpointTitles.set(titles, serverId: server.id) {
        WidgetCenter.shared.invalidateConfigurationRecommendations()
      }
    case .noData, .failure:
      // A poll cancelled by the wrist going down is not an outage.
      guard !Task.isCancelled, server.id == serverId else { return }
      unreachable = true
      // Requests pause after a failure: the pause itself says nothing new.
      let detail = FetchDiagnostics.shared.get(server.url)
      if detail != "backoff" { errorDetail = detail ?? "no data" }
    }
  }

  /// Optimistic: shows the new mode right away, reverts on failure.
  func setMode(_ server: StoredServer, lp index: Int, mode: String) async {
    pendingModes[index] = mode
    await post(server, "/api/loadpoints/\(index + 1)/mode/\(mode)")
    pendingModes[index] = nil
  }

  func setAlwaysCharge(_ server: StoredServer, lp index: Int, on: Bool) async {
    await post(server, "/api/loadpoints/\(index + 1)/alwayscharge/\(on ? "on" : "off")")
  }

  private func post(_ server: StoredServer, _ path: String) async {
    if await ApiClient.post(server, path: path) {
      WKInterfaceDevice.current().play(.success)
      await refresh(server)
    } else {
      WKInterfaceDevice.current().play(.failure)
      modeFailed = true
    }
  }

  private static func cacheKey(_ id: String) -> String { "site.\(id)" }

  private static func cache(_ s: SiteState, _ id: String) {
    UserDefaults.standard.set(try? JSONEncoder().encode(s), forKey: cacheKey(id))
    UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: cacheKey(id) + ".at")
  }

  private static func cached(_ id: String) -> (SiteState?, Date?) {
    guard let data = UserDefaults.standard.data(forKey: cacheKey(id)),
          let s = try? JSONDecoder().decode(SiteState.self, from: data)
    else { return (nil, nil) }
    let t = UserDefaults.standard.double(forKey: cacheKey(id) + ".at")
    return (s, t > 0 ? Date(timeIntervalSince1970: t) : nil)
  }
}
