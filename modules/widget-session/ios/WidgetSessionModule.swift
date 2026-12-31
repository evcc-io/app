import ExpoModulesCore
import WebKit
import WidgetKit

private let appGroup = "group.io.evcc.app"

public final class WidgetSessionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WidgetSession")

    Function("configure") { (urls: [String]) in
      DispatchQueue.main.async { WidgetSessions.shared.configure(urls) }
    }

    Function("refresh") { (serverId: String) in
      DispatchQueue.main.async {
        UserDefaults(suiteName: appGroup)?.removeObject(forKey: "modeLogin.\(serverId)")
        WidgetSessions.shared.refresh()
      }
    }
  }
}

// WKWebView and the WidgetKit extension have separate cookie stores. Only
// persistent cookies applicable to a configured proxy's API can be shared.
@MainActor
private final class WidgetSessions: NSObject, WKHTTPCookieStoreObserver {
  static let shared = WidgetSessions()
  private let storage = HTTPCookieStorage.sharedCookieStorage(forGroupContainerIdentifier: appGroup)
  private var apiURLs: [URL] = []
  private var generation = 0
  private var needsReload = false

  func configure(_ servers: [String]) {
    let wasObserving = !apiURLs.isEmpty
    apiURLs = servers.compactMap { URL(string: $0) }.flatMap { server in
      [server.appendingPathComponent("api/state"), server.appendingPathComponent("api/loadpoints/")]
    }
    if apiURLs.isEmpty {
      if wasObserving { WKWebsiteDataStore.default().httpCookieStore.remove(self) }
    } else if !wasObserving {
      WKWebsiteDataStore.default().httpCookieStore.add(self)
    }
    refresh()
  }

  func cookiesDidChange(in cookieStore: WKHTTPCookieStore) {
    refresh(forceReload: false)
  }

  func refresh(forceReload: Bool = true) {
    needsReload = needsReload || forceReload
    generation += 1
    let current = generation
    guard !apiURLs.isEmpty else {
      replaceCookies([])
      return
    }
    WKWebsiteDataStore.default().httpCookieStore.getAllCookies { [weak self] cookies in
      guard let self, self.generation == current else { return }
      // Let Foundation apply domain, secure and path rules, including HttpOnly
      // cookies. Never pass cookie values through JS or the server list.
      guard let temporary = URLSessionConfiguration.ephemeral.httpCookieStorage else { return }
      for cookie in cookies where !cookie.isSessionOnly {
        temporary.setCookie(cookie)
      }
      let matching = Set(self.apiURLs.flatMap { temporary.cookies(for: $0) ?? [] })
      self.replaceCookies(matching)
    }
  }

  private func replaceCookies(_ cookies: Set<HTTPCookie>) {
    var previous = storage.cookies ?? []
    for cookie in cookies {
      if let index = previous.firstIndex(where: {
        $0.name == cookie.name && $0.domain == cookie.domain && $0.path == cookie.path
      }) {
        let old = previous.remove(at: index)
        if old.value == cookie.value && old.expiresDate == cookie.expiresDate &&
          old.isSecure == cookie.isSecure && old.isHTTPOnly == cookie.isHTTPOnly { continue }
      }
      storage.setCookie(cookie)
      needsReload = true
    }
    for cookie in previous { storage.deleteCookie(cookie) }
    if needsReload || !previous.isEmpty {
      needsReload = false
      WidgetCenter.shared.reloadAllTimelines()
    }
  }
}
