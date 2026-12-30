import ExpoModulesCore

struct TabItem: Record {
  @Field var key = ""
  @Field var title = ""
  @Field var icon = ""
  @Field var badgeColor: UIColor?
}

public class NativeTabBarModule: Module {
  public func definition() -> ModuleDefinition {
    Name("NativeTabBar")
    View(NativeTabBarView.self) {
      Events("onTabPress", "onInsetsChange")
      Prop("tabs") { (view: NativeTabBarView, tabs: [TabItem]) in view.items = tabs }
      Prop("selected") { (view: NativeTabBarView, key: String?) in view.selected = key }
      Prop("disabled") { (view: NativeTabBarView, disabled: Bool) in view.disabled = disabled }
      Prop("activeColor") { (view: NativeTabBarView, color: UIColor?) in view.activeColor = color }
      OnViewDidUpdateProps { $0.update() }
    }
  }
}

// Empty pages: the web UI below stays visible, only the bar itself takes touches.
private class TabPage: UIViewController {
  let key: String
  var onInsetsChange: ((UIEdgeInsets) -> Void)?

  init(key: String) {
    self.key = key
    super.init(nibName: nil, bundle: nil)
  }

  required init?(coder: NSCoder) { fatalError() }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    reportInsets()
  }

  override func viewSafeAreaInsetsDidChange() {
    super.viewSafeAreaInsetsDidChange()
    reportInsets()
  }

  private func reportInsets() {
    if view.window != nil { onInsetsChange?(view.safeAreaInsets) }
  }
}

class NativeTabBarView: ExpoView, UITabBarControllerDelegate {
  let onTabPress = EventDispatcher()
  let onInsetsChange = EventDispatcher()

  var items: [TabItem] = []
  var selected: String?
  var disabled = false
  var activeColor: UIColor?

  private let controller = UITabBarController()
  private var lastInsets: UIEdgeInsets?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    controller.delegate = self
    controller.view.backgroundColor = .clear
  }

  func update() {
    var pages = (controller.viewControllers ?? []).compactMap { $0 as? TabPage }
    if pages.map(\.key) != items.map(\.key) {
      pages = items.map { item in
        let page = TabPage(key: item.key)
        page.onInsetsChange = { [weak self] in self?.report($0) }
        return page
      }
      controller.setViewControllers(pages, animated: false)
    }
    for (page, item) in zip(pages, items) {
      page.tabBarItem.title = item.title
      page.tabBarItem.image = UIImage(systemName: item.icon)
      page.tabBarItem.badgeColor = item.badgeColor
      page.tabBarItem.badgeValue = item.badgeColor == nil ? nil : ""
    }
    if let page = pages.first(where: { $0.key == selected }), controller.selectedViewController != page {
      controller.selectedViewController = page
    }
    controller.view.tintColor = activeColor
    controller.tabBar.tintColor = activeColor
    controller.view.tintAdjustmentMode = disabled ? .dimmed : .automatic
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
    guard !disabled, let hit = super.hitTest(point, with: event),
      let page = controller.selectedViewController?.view
    else { return nil }
    // everything around or inside the empty page belongs to the web UI
    return page.isDescendant(of: hit) || hit.isDescendant(of: page) ? nil : hit
  }

  func tabBarController(_ tabBarController: UITabBarController, shouldSelect viewController: UIViewController) -> Bool {
    guard let page = viewController as? TabPage else { return false }
    onTabPress(["key": page.key])
    // opens a menu, the web UI reports if one of its pages becomes active
    return page.key != "more"
  }

  private var parentViewController: UIViewController? {
    sequence(first: self as UIResponder, next: \.next).lazy.compactMap { $0 as? UIViewController }.first
  }

  private func report(_ insets: UIEdgeInsets) {
    guard insets != lastInsets else { return }
    lastInsets = insets
    onInsetsChange(["top": insets.top, "bottom": insets.bottom, "left": insets.left, "right": insets.right])
  }
}
