import ExpoModulesCore
import WatchConnectivity

public class WatchSyncModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WatchSync")

    OnCreate {
      WatchSyncSession.shared.activate()
    }

    OnAppEntersForeground {
      WatchSyncSession.shared.refresh()
    }

    Function("setServers") { (servers: String, activeServerId: String?) in
      WatchSyncSession.shared.update(servers: servers, activeServerId: activeServerId)
    }
  }
}

/// Sends the latest server list as application context: delivered even when the
/// watch is out of reach, only the newest one counts. Kept around to re-send
/// once the session activates or the watch app gets installed.
// Mutable session state is confined to queue.
final class WatchSyncSession: NSObject, WCSessionDelegate, @unchecked Sendable {
  static let shared = WatchSyncSession()

  private let queue = DispatchQueue(label: "io.evcc.watchsync")
  private var context: [String: Any]?
  private var generation = UUID()
  private var probe: Task<Void, Never>?
  private var servers: [[String: Any]] = []

  func activate() {
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  func update(servers: String, activeServerId: String?) {
    queue.async {
      self.servers = (try? JSONSerialization.jsonObject(with: Data(servers.utf8)) as? [[String: Any]]) ?? []
      var ctx: [String: Any] = ["servers": servers]
      if let activeServerId { ctx["activeServerId"] = activeServerId }
      self.context = ctx
      self.flush()
    }
  }

  func refresh() {
    queue.async { self.flush() }
  }

  private func flush() {
    probe?.cancel()
    generation = UUID()
    let current = generation
    guard let context, WCSession.isSupported() else { return }
    let session = WCSession.default
    guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled
    else { return }
    try? session.updateApplicationContext(context)
    let list = servers
    probe = Task {
      var enriched = list
      var changed = false
      for i in list.indices {
        guard !Task.isCancelled else { return }
        if let hint = await WatchRead().hint(list[i]) {
          enriched[i]["watchHint"] = hint
          changed = true
        }
      }
      guard changed, let data = try? JSONSerialization.data(withJSONObject: enriched) else { return }
      self.queue.async {
        guard self.generation == current, var updated = self.context else { return }
        updated["servers"] = String(decoding: data, as: UTF8.self)
        try? WCSession.default.updateApplicationContext(updated)
      }
    }
  }

  // The watch can request a fixed read only, never a URL, query or command.
  func session(_ session: WCSession, didReceiveMessage message: [String: Any],
               replyHandler: @escaping ([String: Any]) -> Void) {
    queue.async {
      guard let id = message["readSite"] as? String, let url = message["url"] as? String,
            let server = self.servers.first(where: { $0["id"] as? String == id && $0["url"] as? String == url })
      else { replyHandler([:]); return }
      Task {
        guard let data = await WatchRead().read(server, metadata: false), data.count < 60000
        else { replyHandler([:]); return }
        replyHandler(["site": data])
      }
    }
  }

  func session(
    _ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?
  ) {
    queue.async { self.flush() }
  }

  func sessionWatchStateDidChange(_ session: WCSession) {
    queue.async { self.flush() }
  }

  func sessionDidBecomeInactive(_ session: WCSession) {}

  // Switching to another paired watch: reactivate for the new one.
  func sessionDidDeactivate(_ session: WCSession) {
    session.activate()
  }
}

/// Only the phone looks up a .local name. Bind the hint to the actual peer of
/// the metadata request, not a second DNS lookup that could return another IP.
private final class WatchRead: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
  private var peer: String?

  func urlSession(_ session: URLSession, task: URLSessionTask,
                  didFinishCollecting metrics: URLSessionTaskMetrics) {
    if let transaction = metrics.transactionMetrics.last, !transaction.isProxyConnection {
      peer = transaction.remoteAddress
    }
  }

  func urlSession(_ session: URLSession, task: URLSessionTask,
                  willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil)
  }

  static func components(_ server: [String: Any]) -> URLComponents? {
    guard let raw = server["url"] as? String, let url = URLComponents(string: raw),
          url.host?.lowercased().hasSuffix(".local") == true,
          url.scheme == "http" || url.scheme == "https",
          url.user == nil, url.password == nil, url.query == nil, url.fragment == nil else { return nil }
    return url
  }

  static func usesPhone(_ server: [String: Any]) -> Bool {
    components(server)?.scheme == "https" || server["authRequired"] as? Bool != false
  }

  func read(_ server: [String: Any], metadata: Bool) async -> Data? {
    guard var url = Self.components(server), metadata != Self.usesPhone(server) else { return nil }
    if metadata && !["", "/"].contains(url.path) { return nil }
    if !url.path.hasSuffix("/") { url.path += "/" }
    url.path += "api/state"
    let jq = metadata ? "{siteTitle,version,titles:[.loadpoints[] | .title]}" :
      "{siteTitle,pvPower,homePower,gridPower:.grid.power,batterySoc:.battery.soc,batteryPower:.battery.power,loadpoints}"
    url.queryItems = [URLQueryItem(name: "jq", value: jq)]
    guard let id = server["id"] as? String, let endpoint = url.url else { return nil }
    let backoffKey = "watch.read.pause.\(id)"
    guard Date().timeIntervalSince1970 >= UserDefaults.standard.double(forKey: backoffKey) else { return nil }
    var request = URLRequest(url: endpoint, timeoutInterval: 8)
    if !metadata, server["authRequired"] as? Bool == true {
      guard let user = server["username"] as? String, !user.isEmpty,
            let password = server["password"] as? String else { return nil }
      request.setValue("Basic " + Data("\(user):\(password)".utf8).base64EncodedString(),
                       forHTTPHeaderField: "Authorization")
    }
    let config = URLSessionConfiguration.ephemeral
    config.urlCredentialStorage = nil
    config.httpCookieStorage = nil
    config.urlCache = nil
    let session = URLSession(configuration: config, delegate: self, delegateQueue: nil)
    defer { session.finishTasksAndInvalidate() }
    guard let (data, response) = try? await session.data(for: request),
          let status = (response as? HTTPURLResponse)?.statusCode else { return nil }
    if status == 401 || status == 429 {
      UserDefaults.standard.set(Date().timeIntervalSince1970 + 60, forKey: backoffKey)
    }
    return status == 200 ? data : nil
  }

  func hint(_ server: [String: Any]) async -> [String: Any]? {
    struct Metadata: Decodable {
      let siteTitle: String
      let version: String
      let titles: [String?]
    }
    guard let data = await read(server, metadata: true), let peer,
          let info = try? JSONDecoder().decode(Metadata.self, from: data) else { return nil }
    return ["ip": peer, "issued": Date().timeIntervalSince1970, "siteTitle": info.siteTitle,
            "version": info.version, "titles": info.titles]
  }
}
