import ExpoModulesCore

// Empty page: the web UI below stays visible and gets all touches outside the bar.
private class NavPage: UIViewController {
  let id: String
  var icon = ""
  var onLayout: (() -> Void)?

  init(id: String) {
    self.id = id
    super.init(nibName: nil, bundle: nil)
  }

  required init?(coder: NSCoder) { fatalError() }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    onLayout?()
  }

  override func viewSafeAreaInsetsDidChange() {
    super.viewSafeAreaInsetsDidChange()
    onLayout?()
  }
}

// A real tab bar controller, because the system only places its bar: at the bottom on iPhone, at the
// top on iPad, next to the camera on foldables.
class NativeNavView: ExpoView, UITabBarControllerDelegate {
  let onNavPress = EventDispatcher()
  let onNavLayout = EventDispatcher()

  var items: [NavItem] = []
  var active = ""
  var barHidden = false
  var dark = false
  var activeColor: UIColor?

  private let controller = UITabBarController()
  private var isBarHidden = false
  private var needsReport = false
  private var lastLayout: (insets: UIEdgeInsets, edge: String?)?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    controller.delegate = self
    controller.view.backgroundColor = .clear
    if #unavailable(iOS 26) {
      // without scrolling content the bar would turn transparent
      controller.tabBar.scrollEdgeAppearance = controller.tabBar.standardAppearance
    }
  }

  func update() {
    controller.overrideUserInterfaceStyle = dark ? .dark : .light
    controller.view.tintColor = activeColor
    controller.tabBar.tintColor = activeColor

    // always new pages, foldables don't move the ones that change their position
    let changed = items.map(\.id) != self.pages.map(\.id)
    let pages = changed ? items.map { makePage($0.id) } : self.pages
    for (page, item) in zip(pages, items) {
      let tab = page.tabBarItem!
      if tab.title != item.label {
        tab.title = item.label
        tab.accessibilityLabel = item.label
      }
      if page.icon != item.icon {
        page.icon = item.icon
        tab.image = Self.image(item.icon)
      }
      tab.badgeColor = .clear
      tab.badgeValue = item.badge
      tab.accessibilityValue = "" // VoiceOver would read out the badge's symbol
      if let color = item.badgeColor {
        for state in [UIControl.State.normal, .selected] {
          tab.setBadgeTextAttributes([.foregroundColor: color, .font: UIFont.systemFont(ofSize: 10)], for: state)
        }
      }
    }
    if changed {
      controller.setViewControllers(pages, animated: false)
    }
    if let page = pages.first(where: { $0.id == active }), controller.selectedViewController != page {
      controller.selectedViewController = page
    }
    if isBarHidden != barHidden {
      isBarHidden = barHidden
      if #available(iOS 18, *) {
        controller.setTabBarHidden(barHidden, animated: window != nil)
      } else {
        controller.tabBar.isHidden = barHidden
      }
    }
    setNeedsReport()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      controller.willMove(toParent: nil)
      controller.view.removeFromSuperview()
      controller.removeFromParent()
    } else if controller.parent == nil, let parent = parentViewController {
      parent.addChild(controller)
      controller.view.frame = bounds
      controller.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      addSubview(controller.view)
      controller.didMove(toParent: parent)
    }
  }

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    guard !barHidden, let hit = super.hitTest(point, with: event),
      let page = controller.selectedViewController?.view
    else { return nil }
    return page.isDescendant(of: hit) || hit.isDescendant(of: page) ? nil : hit
  }

  func tabBarController(
    _ tabBarController: UITabBarController, shouldSelect viewController: UIViewController
  ) -> Bool {
    guard let page = viewController as? NavPage else { return false }
    onNavPress(["id": page.id])
    return items.first { $0.id == page.id }?.action != true
  }

  private var pages: [NavPage] {
    (controller.viewControllers ?? []).compactMap { $0 as? NavPage }
  }

  private func makePage(_ id: String) -> NavPage {
    let page = NavPage(id: id)
    page.onLayout = { [weak self] in self?.setNeedsReport() }
    return page
  }

  // a rotation passes through several inconsistent layouts, only the final one counts
  private func setNeedsReport() {
    if needsReport { return }
    needsReport = true
    DispatchQueue.main.async { [weak self] in
      self?.needsReport = false
      self?.report()
    }
  }

  private func report() {
    // before iOS 18 the pages keep the space of a hidden bar
    let view = barHidden ? self : controller.selectedViewController?.view
    guard window != nil, let insets = view?.safeAreaInsets else { return }
    let edge = edge(insets)
    if let last = lastLayout, last == (insets, edge) { return }
    lastLayout = (insets, edge)
    onNavLayout([
      "insets": ["top": insets.top, "bottom": insets.bottom, "left": insets.left, "right": insets.right],
      "edge": edge ?? NSNull(),
    ])
  }

  private func edge(_ insets: UIEdgeInsets) -> String? {
    if barHidden { return nil }
    let bar = controller.tabBar.convert(controller.tabBar.bounds, to: self)
    if bar.height > bar.width { return bar.midX < bounds.midX ? "left" : "right" }
    // iPads draw their bar at the top, the frame of the tab bar doesn't tell
    return insets.top > safeAreaInsets.top ? "top" : "bottom"
  }

  private var parentViewController: UIViewController? {
    sequence(first: self as UIResponder, next: \.next).lazy.compactMap { $0 as? UIViewController }.first
  }

  private static func image(_ dataUrl: String) -> UIImage? {
    guard let comma = dataUrl.firstIndex(of: ","),
      let data = Data(base64Encoded: String(dataUrl[dataUrl.index(after: comma)...]))
    else { return nil }
    return UIImage(data: data, scale: 3)?.withRenderingMode(.alwaysTemplate)
  }
}
