import Foundation

enum FetchOutcome<T> {
  case success(T)
  case noData   // reachable, but the requested slice is null / empty
  case loginRequired
  case failure  // network or auth error
}

/// A proxy redirect requires interactive login in the app.
private final class RejectRedirects: NSObject, URLSessionTaskDelegate {
  func urlSession(_ session: URLSession, task: URLSessionTask,
                  willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest) async -> URLRequest? {
    nil
  }
}

/// Minimal evcc API client (GET jq slices of /api/state + POST actions).
enum ApiClient {
  struct LoginRequired: LocalizedError {
    var errorDescription: String? { L.t("widget.loginRequired.body") }
  }

  private static let proxySession: URLSession = {
    let config = URLSessionConfiguration.ephemeral
    config.httpCookieStorage = HTTPCookieStorage.sharedCookieStorage(
      forGroupContainerIdentifier: SharedStore.appGroup)
    return URLSession(configuration: config, delegate: RejectRedirects(), delegateQueue: nil)
  }()

  private static func base(_ server: StoredServer) -> String {
    var b = server.url
    while b.hasSuffix("/") { b.removeLast() }
    return b
  }

  // Same UA suffix as the app's WebView (utils/constants.ts)
  private static let userAgent =
    "evcc/\(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "")"

  private static func applyHeaders(_ req: inout URLRequest, _ server: StoredServer) {
    req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
    if server.authRequired == true, let u = server.username, !u.isEmpty, let p = server.password {
      let token = Data("\(u):\(p)".utf8).base64EncodedString()
      req.setValue("Basic \(token)", forHTTPHeaderField: "Authorization")
    }
  }

  /// evcc blocks remote logins after 10 failures per minute: after a 401/429,
  /// pause requests to that server for a minute instead of adding to it.
  private static func backoffKey(_ server: StoredServer) -> String {
    "backoff.\(base(server))|\(server.username ?? "")"
  }

  private static func backedOff(_ server: StoredServer) -> Bool {
    Date().timeIntervalSince1970 < UserDefaults.standard.double(forKey: backoffKey(server))
  }

  // Some proxies return a login form with HTTP 200, even for POSTs.
  private static func isHTML(_ response: HTTPURLResponse, data: Data) -> Bool {
    if response.mimeType == "text/html" || response.mimeType == "application/xhtml+xml" { return true }
    let prefix = String(decoding: data.prefix(256), as: UTF8.self)
    return prefix.trimmingCharacters(in: .whitespacesAndNewlines).hasPrefix("<")
  }

  private static func send(_ request: URLRequest, to server: StoredServer) async throws -> Data? {
    let proxy = server.externalAuth == true
    let session = proxy ? proxySession : URLSession.shared
    guard !backedOff(server), let (data, response) = try? await session.data(for: request),
          let http = response as? HTTPURLResponse else { return nil }
    let code = http.statusCode
    if proxy && [301, 302, 303, 307, 308, 401, 403].contains(code) {
      throw LoginRequired()
    }
    if code == 401 || code == 429 {
      UserDefaults.standard.set(Date().timeIntervalSince1970 + 60, forKey: backoffKey(server))
    }
    guard (200..<300).contains(code) else { return nil }
    if proxy && isHTML(http, data: data) { throw LoginRequired() }
    return data
  }

  static func request(_ server: StoredServer, jq: String) -> URLRequest? {
    guard var comps = URLComponents(string: base(server) + "/api/state") else { return nil }
    comps.queryItems = [URLQueryItem(name: "jq", value: jq)]
    // URLComponents keeps "+" literal, the server would read it as a space
    comps.percentEncodedQuery = comps.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
    guard let url = comps.url else { return nil }
    var req = URLRequest(url: url, timeoutInterval: 15)
    req.cachePolicy = .reloadIgnoringLocalCacheData
    applyHeaders(&req, server)
    return req
  }

  static func fetch<T: Decodable>(_ server: StoredServer, jq: String, as type: T.Type) async -> FetchOutcome<T> {
    guard let req = request(server, jq: jq) else { return .failure }
    do {
      guard let data = try await send(req, to: server) else { return .failure }
      if let s = String(data: data, encoding: .utf8)?
        .trimmingCharacters(in: .whitespacesAndNewlines),
        s.isEmpty || s == "null" || s == "[]" || s == "{}" {
        return .noData
      }
      let decoded = try EvccJSON.decoder.decode(T.self, from: data)
      return .success(decoded)
    } catch is LoginRequired {
      return .loginRequired
    } catch {
      return .failure
    }
  }

  /// POST to an API path (e.g. "/api/loadpoints/1/mode/pv"). Returns success.
  @discardableResult
  static func post(_ server: StoredServer, path: String) async throws -> Bool {
    let p = path.hasPrefix("/") ? path : "/" + path
    guard let url = URL(string: base(server) + p) else { return false }
    var req = URLRequest(url: url, timeoutInterval: 15)
    req.httpMethod = "POST"
    applyHeaders(&req, server)
    return try await send(req, to: server) != nil
  }
}
