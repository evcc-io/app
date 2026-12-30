import ExpoModulesCore

struct NavItem: Record {
  @Field var id = ""
  @Field var label = ""
  @Field var icon = "" // png data url, alpha mask at 3x
  @Field var badge: String?
  @Field var badgeColor: UIColor? // of the text
  @Field var action = false // press doesn't move the selection
}

public class NativeNavModule: Module {
  public func definition() -> ModuleDefinition {
    Name("NativeNav")
    View(NativeNavView.self) {
      Events("onNavPress", "onNavLayout")
      Prop("items") { (view: NativeNavView, items: [NavItem]) in view.items = items }
      Prop("active") { (view: NativeNavView, id: String) in view.active = id }
      Prop("revision") { (_: NativeNavView, _: Int) in }
      Prop("barHidden") { (view: NativeNavView, hidden: Bool) in view.barHidden = hidden }
      Prop("dark") { (view: NativeNavView, dark: Bool) in view.dark = dark }
      Prop("activeColor") { (view: NativeNavView, color: UIColor?) in view.activeColor = color }
      OnViewDidUpdateProps { $0.update() }
    }
  }
}
