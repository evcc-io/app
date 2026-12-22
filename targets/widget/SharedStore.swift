import Foundation

/// One server as mirrored from the React Native app into the shared App Group.
/// Written by `utils/widgetSync.ts` via `ExtensionStorage.set("servers", JSON.stringify(...))`.
struct StoredServer: Codable, Identifiable {
  let id: String
  let title: String?
  let url: String
  let username: String?
  let password: String?
  let authRequired: Bool?
  let externalAuth: Bool?

  var displayTitle: String {
    if let t = title, !t.trimmingCharacters(in: .whitespaces).isEmpty { return t }
    return url
  }
}

/// Reads the server list the app writes into the shared App Group container.
enum SharedStore {
  static let appGroup = "group.io.evcc.app"

  private static var defaults: UserDefaults? { UserDefaults(suiteName: appGroup) }

  /// `ExtensionStorage.set(key, string)` stores a plain string, so read it back
  /// as a string and decode the JSON ourselves.
  static func servers() -> [StoredServer] {
    guard let json = defaults?.string(forKey: "servers"),
          let data = json.data(using: .utf8),
          let list = try? JSONDecoder().decode([StoredServer].self, from: data)
    else { return [] }
    return list
  }

  static func activeServerId() -> String? {
    defaults?.string(forKey: "activeServerId")
  }

  static func defaultServer() -> StoredServer? {
    let all = servers()
    if let id = activeServerId(), let match = all.first(where: { $0.id == id }) {
      return match
    }
    return all.first
  }

  /// Resolve the server selected in the widget config. Only a widget without a
  /// selection follows the active one; a removed server is not replaced.
  static func server(id: String?) -> StoredServer? {
    guard let id, !id.isEmpty else { return defaultServer() }
    return servers().first(where: { $0.id == id })
  }

  /// Timestamp of the last mode change made from the widget, so the loadpoint
  /// provider can schedule quick follow-up reloads (vehicles react slowly).
  static func markModeChanged() {
    defaults?.set(Date().timeIntervalSince1970, forKey: "lastModeChange")
  }

  // A proxy can require login for writes only. The app clears this flag
  // when the corresponding server is online again.
  static func requireModeLogin(_ server: StoredServer) {
    defaults?.set(server.url, forKey: "modeLogin.\(server.id)")
  }

  static func needsModeLogin(_ server: StoredServer) -> Bool {
    server.externalAuth == true && defaults?.string(forKey: "modeLogin.\(server.id)") == server.url
  }

  /// Last successful loadpoint fetch, shown (marked stale) when a fetch fails.
  static func cacheLoadpoint(_ lp: Loadpoint, serverId: String, index: Int) {
    defaults?.set(try? JSONEncoder().encode(lp), forKey: "loadpoint.\(serverId).\(index)")
  }

  static func clearCachedLoadpoint(serverId: String, index: Int) {
    defaults?.removeObject(forKey: "loadpoint.\(serverId).\(index)")
  }

  static func cachedLoadpoint(serverId: String, index: Int) -> Loadpoint? {
    guard let data = defaults?.data(forKey: "loadpoint.\(serverId).\(index)") else { return nil }
    return try? JSONDecoder().decode(Loadpoint.self, from: data)
  }

  static func secondsSinceModeChange() -> TimeInterval? {
    let t = defaults?.double(forKey: "lastModeChange") ?? 0
    return t > 0 ? Date().timeIntervalSince1970 - t : nil
  }
}
