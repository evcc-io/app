import SwiftUI

@main
struct EvccWatchApp: App {
  @StateObject private var servers = ServerList()

  var body: some Scene {
    WindowGroup {
      ContentView()
        .environmentObject(servers)
    }
  }
}

struct ContentView: View {
  @EnvironmentObject private var servers: ServerList
  @StateObject private var model = SiteModel()
  @Environment(\.scenePhase) private var scenePhase
  @State private var showServers = false
  @State private var page = Self.overviewPage
  // Loadpoint page a complication asked for, kept until that server's pages exist.
  @State private var linkedPage: (serverId: String, index: Int)?

  // Loadpoint pages are tagged with their API index.
  private static let overviewPage = -1

  // Server name and switcher: overview only, and only with several servers.
  private var severalServers: Bool { servers.servers.count > 1 }

  var body: some View {
    NavigationStack {
      if let server = servers.selected {
        pages(server)
          .toolbar {
            if severalServers && page == Self.overviewPage {
              ToolbarItem(placement: .topBarLeading) {
                Button {
                  showServers = true
                } label: {
                  Image(systemName: "server.rack")
                }
                .accessibilityLabel(L.t("widget.config.server"))
              }
            }
          }
          .sheet(isPresented: $showServers) {
            ServerPicker(selectedId: $servers.selectedId, servers: servers.servers)
          }
      } else {
        EmptyStateView()
      }
    }
    .task(id: scenePhase == .active ? servers.selected : nil) {
      guard !Task.isCancelled else { return }
      guard scenePhase == .active, let server = servers.selected else {
        model.markStale()
        return
      }
      await model.poll(server)
    }
    .onChange(of: servers.selected?.id) {
      page = Self.overviewPage
      if linkedPage?.serverId != servers.selected?.id { linkedPage = nil }
      showLinkedPage()
    }
    .onOpenURL(perform: open)
    .onChange(of: model.lastUpdate) { showLinkedPage() }
  }

  /// Tap on a complication: `evcc://loadpoint?server=<id>&loadpoint=<1-based index>`
  /// or `evcc://overview?server=<id>`.
  private func open(_ url: URL) {
    let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
    func value(_ name: String) -> String? { query.first { $0.name == name }?.value }
    linkedPage = nil
    page = Self.overviewPage
    guard url.scheme == "evcc", let id = value("server"),
          servers.servers.contains(where: { $0.id == id }) else { return }
    if url.host == "loadpoint", let index = value("loadpoint").flatMap(Int.init), index > 0 {
      linkedPage = (id, index - 1)
    }
    servers.selectedId = id
    showLinkedPage()
  }

  private func showLinkedPage() {
    guard let linked = linkedPage, linked.serverId == servers.selected?.id,
          model.server == servers.selected, model.state != nil else { return }
    if connectedFirst.contains(where: { $0.offset == linked.index }) { page = linked.index }
    linkedPage = nil
  }

  // The offset stays the loadpoint's API index.
  private var connectedFirst: [(offset: Int, element: Loadpoint)] {
    guard model.server == servers.selected else { return [] }
    let all = (model.state?.loadpoints ?? []).active
    return all.filter { $0.element.connected == true } + all.filter { $0.element.connected != true }
  }

  private func pages(_ server: StoredServer) -> some View {
    TabView(selection: $page) {
      Group {
        if model.server == server {
          OverviewPage(model: model) { heating in
            let first = connectedFirst.first { ($0.element.chargerFeatureHeating == true) == heating }
            if let first { withAnimation { page = first.offset } }
          }
        } else {
          ProgressView()
        }
      }
      .navigationTitle(severalServers ? server.displayTitle : "")
      .tag(Self.overviewPage)
      ForEach(connectedFirst, id: \.offset) { index, lp in
        LoadpointPage(model: model, server: server, index: index, loadpoint: lp)
          .tag(index)
      }
    }
    .tabViewStyle(.verticalPage)
    .alert(L.t("watch.modeFailed"), isPresented: $model.modeFailed) {
      Button("OK", role: .cancel) {}
    }
  }
}

struct ServerPicker: View {
  @Binding var selectedId: String?
  let servers: [StoredServer]
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    List(servers) { server in
      Button {
        selectedId = server.id
        dismiss()
      } label: {
        HStack {
          Text(server.displayTitle).lineLimit(2)
          Spacer()
          if server.id == selectedId {
            Image(systemName: "checkmark").foregroundStyle(Color.evccDarkGreen)
          }
        }
      }
    }
    .navigationTitle(L.t("widget.config.server"))
  }
}

struct EmptyStateView: View {
  var body: some View {
    VStack(spacing: 8) {
      Image(systemName: "iphone")
        .font(.title2)
        .foregroundStyle(Color.evccDarkGreen)
      Text(L.t("watch.empty.title")).font(.headline)
      Text(L.t("watch.empty.body"))
        .font(.footnote)
        .foregroundStyle(.secondary)
        .multilineTextAlignment(.center)
    }
    .padding()
  }
}
