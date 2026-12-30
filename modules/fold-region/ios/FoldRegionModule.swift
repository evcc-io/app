import ExpoModulesCore

public class FoldRegionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FoldRegion")
    View(FoldRegionView.self) {
      Events("onFoldChange")
    }
  }
}

class FoldRegionView: ExpoView {
  let onFoldChange = EventDispatcher()
  private var lastFrame = CGRect.null
  private var lastActive = false
  private var lastVerticalBar = false

  override class var requiresConstraintBasedLayout: Bool { true }

  // UIKit tracks the regions and traits read here and calls this again when they change
  override func updateConstraints() {
    reportFold()
    super.updateConstraints()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    setNeedsUpdateConstraints()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    setNeedsUpdateConstraints()
  }

  private func reportFold() {
    guard window != nil, !bounds.isEmpty else { return }
    var active: ObjCBool = false
    let frame = FoldRegionQuery.foldFrame(in: self, isActive: &active)
    let verticalBar = FoldRegionQuery.hasVerticalBar(in: self)
    guard frame != lastFrame || active.boolValue != lastActive || verticalBar != lastVerticalBar
    else { return }
    lastFrame = frame
    lastActive = active.boolValue
    lastVerticalBar = verticalBar

    if frame.isNull {
      onFoldChange(["fold": NSNull(), "verticalBar": verticalBar])
    } else {
      onFoldChange([
        "fold": [
          "x": frame.minX,
          "y": frame.minY,
          "width": frame.width,
          "height": frame.height,
          "active": active.boolValue,
        ],
        "verticalBar": verticalBar,
      ])
    }
  }
}
