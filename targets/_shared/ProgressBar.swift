import SwiftUI

/// Charge level bar of the loadpoint widget and complication, striped while charging.
struct ProgressBar: View {
  let fill: Double
  let color: Color
  let striped: Bool
  let stripe: Color
  let track: Color
  // Moving stripes as in the web UI. Apps only: widgets render a still image.
  var animated = false

  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  private static let band: CGFloat = 5
  private static let period = 0.6  // seconds per stripe

  var body: some View {
    GeometryReader { geo in
      ZStack(alignment: .leading) {
        Capsule().fill(track)
        fillView
          .frame(width: max(0, min(1, fill)) * geo.size.width)
          .clipShape(Capsule())
      }
    }
    .frame(height: 6)
  }

  @ViewBuilder private var fillView: some View {
    if !striped {
      Rectangle().fill(color)
    } else if animated && !reduceMotion {
      // Phase from the clock, not from view state: survives redraws and the app going inactive.
      TimelineView(.animation) { timeline in
        let t = timeline.date.timeIntervalSinceReferenceDate
        stripes(phase: t.truncatingRemainder(dividingBy: Self.period) / Self.period)
      }
    } else {
      stripes(phase: 0)
    }
  }

  // phase 0...1 slides the pattern right by one stripe period.
  private func stripes(phase: Double) -> some View {
    Canvas { ctx, size in
      ctx.fill(Path(CGRect(origin: .zero, size: size)), with: .color(color))
      let band = Self.band
      var x = -size.height - band * 2 + phase * band * 2
      while x < size.width {
        var p = Path()
        // Slanted like the web UI's bar: top left to bottom right.
        p.move(to: CGPoint(x: x, y: 0))
        p.addLine(to: CGPoint(x: x + band, y: 0))
        p.addLine(to: CGPoint(x: x + size.height + band, y: size.height))
        p.addLine(to: CGPoint(x: x + size.height, y: size.height))
        p.closeSubpath()
        ctx.fill(p, with: .color(stripe))
        x += band * 2
      }
    }
  }
}
