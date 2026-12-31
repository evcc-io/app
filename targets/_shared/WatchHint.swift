#if os(watchOS)
import Foundation
import Network

/// A short-lived routing hint, not proof of identity. Never use it for writes.
struct WatchHint: Codable, Equatable {
  let ip: String
  let issued: Double
  let siteTitle: String
  let version: String
  let titles: [String?]

  private struct Response<Value: Decodable>: Decodable {
    let siteTitle: String
    let version: String
    let titles: [String?]
    let value: Value
  }

  private static let lifetime: TimeInterval = 30 * 60

  private var privateHost: String? {
    if let address = IPv4Address(ip) {
      let bytes = address.rawValue
      if bytes[0] == 10 || (bytes[0] == 172 && (16...31).contains(bytes[1]))
        || (bytes[0] == 192 && bytes[1] == 168) {
        return address.debugDescription
      }
    }
    if let address = IPv6Address(ip), address.rawValue[0] & 0xfe == 0xfc, !ip.contains("%") {
      return "[\(address.debugDescription)]"
    }
    return nil
  }

  func base(for server: StoredServer, now: Date = Date()) -> String? {
    guard (0..<Self.lifetime).contains(now.timeIntervalSince1970 - issued),
          server.authRequired == false, (server.username ?? "").isEmpty, (server.password ?? "").isEmpty,
          var url = URLComponents(string: server.url), url.scheme == "http",
          url.host?.lowercased().hasSuffix(".local") == true,
          url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
          ["", "/"].contains(url.path), let host = privateHost,
          !siteTitle.isEmpty, !version.isEmpty, titles.contains(where: { !($0 ?? "").isEmpty })
    else { return nil }
    url.host = host
    url.path = ""
    return url.string
  }

  func read<T: Decodable>(_ server: StoredServer, jq: String, as type: T.Type) async -> T? {
    // Compare the metadata and the displayed values from the very same response.
    let query = "{siteTitle,version,titles:[.loadpoints[] | .title],value:(\(jq))}"
    guard let base = base(for: server), var url = URLComponents(string: base + "/api/state") else { return nil }
    url.queryItems = [URLQueryItem(name: "jq", value: query)]
    guard let endpoint = url.url else { return nil }
    let config = URLSessionConfiguration.ephemeral
    config.urlCredentialStorage = nil
    config.httpCookieStorage = nil
    config.urlCache = nil
    let session = URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
    defer { session.finishTasksAndInvalidate() }
    guard let (data, response) = try? await session.data(for: URLRequest(url: endpoint, timeoutInterval: 8)),
          (response as? HTTPURLResponse)?.statusCode == 200,
          let result = try? EvccJSON.decoder.decode(Response<T>.self, from: data),
          result.siteTitle == siteTitle, result.version == version, result.titles == titles else { return nil }
    return result.value
  }
}

private final class NoRedirect: NSObject, URLSessionTaskDelegate {
  func urlSession(_ session: URLSession, task: URLSessionTask,
                  willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil)
  }
}
#endif
