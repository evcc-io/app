import Foundation
import WatchConnectivity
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
  @Published private(set) var readOnly = false
  @Published private(set) var unreachable = false
  @Published private(set) var errorDetail: String?
  struct Change {
    let mode: String
    let alwaysCharge: Bool?
  }
  @Published private(set) var pending: [Int: Change] = [:]
  @Published var modeFailed = false

  /// The server rejected the credentials, as opposed to not answering.
  var authFailed: Bool { unreachable && errorDetail == "HTTP 401" }

  @Published private(set) var server: StoredServer?
  private var session = UUID()
  private var latestFetch = UUID()
  private var complicationKey: String?
  private static let interval: Duration = .seconds(10)

  func poll(_ server: StoredServer) async {
    guard !Task.isCancelled else { return }
    if self.server != server {
      session = UUID()
      self.server = server
      pending = [:]
      modeFailed = false
      errorDetail = nil
      complicationKey = nil
      (state, lastUpdate) = Self.cached(server.id)
    }
    markStale()
    while !Task.isCancelled {
      if pending.isEmpty { await refresh(server) }
      try? await Task.sleep(for: Self.interval)
    }
  }

  func markStale() {
    latestFetch = UUID()
    unreachable = state != nil
  }

  func canChange(_ server: StoredServer, index: Int) -> Bool {
    guard self.server == server, !readOnly, !unreachable, pending[index] == nil,
          let list = state?.loadpoints, list.indices.contains(index) else { return false }
    return list[index].disabled != true && list[index].alwaysCharge != nil
  }

  private static func viaPhone(_ server: StoredServer) async -> SiteState? {
    guard let url = URLComponents(string: server.url), url.user == nil, url.password == nil,
          server.authRequired == true || url.scheme == "https",
          WCSession.isSupported(), WCSession.default.activationState == .activated,
          WCSession.default.isReachable else { return nil }
    return await withCheckedContinuation { continuation in
      WCSession.default.sendMessage(["readSite": server.id, "url": server.url]) { reply in
        let data = reply["site"] as? Data
        continuation.resume(returning: data.flatMap { try? EvccJSON.decoder.decode(SiteState.self, from: $0) })
      } errorHandler: { _ in
        continuation.resume(returning: nil)
      }
    }
  }

  private func refresh(_ server: StoredServer) async {
    let request = UUID()
    latestFetch = request
    let result = await ApiClient.fetch(server, jq: SiteState.jq, as: SiteState.self) {
      await Self.viaPhone(server)
    }
    guard !Task.isCancelled, request == latestFetch else { return }
    switch result {
    case .success(let s), .readOnly(let s):
      if case .readOnly = result { readOnly = true } else { readOnly = false }
      state = s
      lastUpdate = Date()
      unreachable = false
      errorDetail = nil
      Self.cache(s, server.id)
      // Refresh the timeline when availability or status changes.
      let key = (s.loadpoints ?? [])
        .map { "\($0.mode ?? "")\($0.charging == true)\($0.connected == true)\($0.enabled == true)\($0.disabled == true)" }
        .joined(separator: "|")
      if key != complicationKey {
        complicationKey = key
        WidgetCenter.shared.reloadAllTimelines()
      }
      // The complication picker offers one preset per loadpoint, by name, and per battery.
      let titles = Dictionary(uniqueKeysWithValues: (s.loadpoints ?? []).active.map {
        (String($0.offset + 1), $0.element.title?.trimmingCharacters(in: .whitespaces) ?? "")
      })
      let titlesChanged = LoadpointTitles.set(titles, serverId: server.id)
      if BatteryServers.set(s.batterySoc != nil, serverId: server.id) || titlesChanged {
        WidgetCenter.shared.invalidateConfigurationRecommendations()
      }
    case .noData, .failure:
      unreachable = true
      // Requests pause after a failure: the pause itself says nothing new.
      let detail = FetchDiagnostics.shared.get(server.url)
      if detail != "backoff" { errorDetail = detail ?? "no data" }
    }
  }

  func change(_ server: StoredServer, index: Int, mode: String, alwaysCharge: Bool? = nil) async {
    guard canChange(server, index: index) else { return }
    let currentSession = session
    pending[index] = Change(mode: mode, alwaysCharge: alwaysCharge)
    defer {
      if currentSession == session { pending[index] = nil }
    }
    let action = alwaysCharge.map { $0 ? "alwayscharge/on" : "alwayscharge/off" } ?? "mode/\(mode)"
    let ok = await ApiClient.post(server, path: "/api/loadpoints/\(index + 1)/\(action)")
    guard currentSession == session else { return }
    WKInterfaceDevice.current().play(ok ? .success : .failure)
    if ok {
      await refresh(server)
    } else {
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
