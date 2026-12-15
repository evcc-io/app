import SwiftUI

/// Site energy flow: production, consumption, grid, battery.
struct OverviewPage: View {
  @ObservedObject var model: SiteModel
  /// Tap on the chargers or heaters row.
  var onSelect: (_ heating: Bool) -> Void = { _ in }

  var body: some View {
    Group {
      if let s = model.state {
        ScrollView {
          VStack(spacing: 0) {
            FlowRow(icon: "sun", color: .evccDarkGreen,
                    label: L.t("watch.flow.pv"), watts: s.pvPower ?? 0)
            if let soc = s.batterySoc {
              batteryRow(soc: soc, watts: s.batteryPower ?? 0)
            }
            gridRow(s.gridPower ?? 0)
            Divider()
            FlowRow(icon: "house.fill", symbol: true, label: L.t("watch.flow.home"), watts: s.homePower ?? 0)
            loadpointsRow(s, heating: false)
            loadpointsRow(s, heating: true)
            StaleFooter(model: model)
          }
          // Keeps the right-aligned values clear of the page indicator.
          .padding(.trailing, 8)
        }
        .opacity(model.unreachable ? 0.5 : 1)
      } else if model.authFailed {
        MessagePage(symbol: "lock", title: L.t("watch.auth.title"), message: L.t("watch.auth.body"))
      } else if model.unreachable {
        MessagePage(symbol: "wifi.slash", title: L.t("widget.unreachable.title"),
                    message: L.t("widget.unreachable.body"), detail: model.errorDetail)
      } else {
        ProgressView()
      }
    }
    .containerBackground(Color.evccDarkGreen.gradient.opacity(0.25), for: .tabView)
  }

  // evcc: positive grid power = import, positive battery power = discharge.
  private func gridRow(_ watts: Double) -> some View {
    let export = watts < 0
    return FlowRow(icon: "powersupply",
                   color: export ? .evccYellow : .primary,
                   label: L.t("watch.flow.grid"), watts: abs(watts),
                   arrow: watts == 0 ? nil : export ? "↓" : "↑",
                   spoken: watts == 0 ? nil : L.t(export ? "watch.flow.gridExport" : "watch.flow.gridImport"))
  }

  // Chargers and heaters are one summed row each, left out when the site has none.
  @ViewBuilder
  private func loadpointsRow(_ s: SiteState, heating: Bool) -> some View {
    let lps = (s.loadpoints ?? []).active.map { $0.element }
      .filter { ($0.chargerFeatureHeating == true) == heating }
    if !lps.isEmpty {
      Button {
        onSelect(heating)
      } label: {
        FlowRow(icon: heating ? "flame.fill" : "car.fill", symbol: true,
                label: L.plural(heating ? "watch.flow.heaters" : "watch.flow.loadpoints", lps.count),
                watts: lps.reduce(0) { $0 + ($1.chargePower ?? 0) })
          .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
    }
  }

  // Below 50 W the battery counts as idle.
  private func batteryRow(soc: Double, watts: Double) -> some View {
    let charge = watts < -50
    let discharge = watts > 50
    return FlowRow(icon: "battery", color: .evccDarkerGreen, label: L.t("watch.flow.battery"),
                   watts: abs(watts), soc: soc,
                   arrow: charge ? "↑" : discharge ? "↓" : nil,
                   spoken: charge ? L.t("watch.flow.batteryCharge")
                     : discharge ? L.t("watch.flow.batteryDischarge") : nil)
  }
}

/// Energy flow icon of the web UI. The battery outline is filled to its charge level.
struct FlowIcon: View {
  let name: String
  // Sources keep evcc icons (SF Symbols has no pylon), consumers use SF Symbols.
  var symbol = false
  var soc: Double? = nil

  var body: some View {
    Group {
      if symbol {
        Image(systemName: name).font(.system(size: 12, weight: .semibold))
      } else {
        Image(decorative: name)
          .resizable()
          .scaledToFit()
          .overlay {
            if let soc {
              // Same geometry as the web UI's battery icon, on its 48 unit grid.
              GeometryReader { geo in
                let unit = geo.size.width / 48
                let height = min(max(soc, 0), 100) * 0.22 * unit
                Rectangle()
                  .frame(width: 12 * unit, height: height)
                  .position(x: 24 * unit, y: 38 * unit - height / 2)
              }
            }
          }
          .frame(width: 17, height: 17)
      }
    }
    .frame(width: 18, height: 14)
  }
}

struct FlowRow: View {
  let icon: String
  var symbol = false
  // Sources carry their energy color, consumers stay neutral.
  var color: Color = .primary
  let label: String
  let watts: Double
  // Battery: the charge level is the smaller value before the power.
  var soc: Double? = nil
  // Direction of the power. VoiceOver reads `spoken` in place of label and arrow.
  var arrow: String? = nil
  var spoken: String? = nil

  // Rows at 0 W turn grey, icon included.
  private var idle: Bool { watts == 0 }

  private var power: some View {
    let value = Format.fmtW(watts, .auto)
    return Text([arrow, value].compactMap { $0 }.joined(separator: " "))
      .monospacedDigit()
      .fixedSize()
      .accessibilityLabel(value)
  }

  // One line: the name gives way, the values never do.
  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 6) {
      FlowIcon(name: icon, symbol: symbol, soc: soc)
        .foregroundStyle(idle ? Color.secondary : color)
        .alignmentGuide(.firstTextBaseline) { $0[.bottom] - 2 }
      Text(label)
        .font(.footnote.weight(.medium))
        .lineLimit(1)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityLabel(spoken ?? label)
      if let soc {
        Text("\(Format.fmtNumber(soc, 0)) %")
          .font(.footnote)
          .foregroundStyle(.secondary)
          .monospacedDigit()
          .fixedSize()
      }
      power.font(.caption2.weight(.semibold))
    }
    .frame(minHeight: 27)
    .foregroundStyle(idle ? Color.secondary : Color.primary)
    .accessibilityElement(children: .combine)
  }
}

/// One loadpoint: vehicle, charge progress, power and mode switch.
struct LoadpointPage: View {
  @ObservedObject var model: SiteModel
  let server: StoredServer
  let index: Int
  let loadpoint: Loadpoint

  private var vm: LoadpointVM { LoadpointVM.build(from: loadpoint) }
  private var currentMode: String? { model.pending[index]?.mode ?? vm.currentMode?.rawValue }

  private var alwaysCharge: Bool { model.pending[index]?.alwaysCharge ?? vm.alwaysChargeActive }

  private var accent: Color { vm.heating ? .evccOrange : .evccDarkGreen }

  private var loadpointTitle: String { loadpoint.title?.trimmingCharacters(in: .whitespaces) ?? "" }

  // The charging point leads, so a vehicle name can't hide where the car is plugged in.
  private var headline: String {
    if !loadpointTitle.isEmpty { return loadpointTitle }
    return vm.title.isEmpty ? L.t("widget.loadpoint.name") : vm.title
  }

  private var vehicle: String? {
    let title = loadpoint.vehicleTitle?.trimmingCharacters(in: .whitespaces) ?? ""
    return title.isEmpty || title == headline ? nil : title
  }

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 6) {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
          Circle()
            .fill(vm.status.active ? accent : Color.bsGrayMedium)
            .frame(width: 6, height: 6)
            .alignmentGuide(.firstTextBaseline) { $0[.bottom] }
          Text(L.t(vm.statusKey))
            .font(.footnote)
            .foregroundStyle(.secondary)
            .lineLimit(1)
        }
        HStack(alignment: .top, spacing: 8) {
          summary.frame(maxWidth: .infinity, alignment: .leading)
          Group {
            if vm.legacyModes { legacyHint } else { modeColumn }
          }
          .frame(maxWidth: .infinity)
        }
        .padding(.top, 4)
        StaleFooter(model: model)
      }
    }
    // Scrolls only when the content does not fit (small watch, large text).
    .scrollBounceBehavior(.basedOnSize)
    // As a navigation title the system would put the name under the clock.
    .toolbar {
      ToolbarItem(placement: .topBarLeading) {
        Text(headline).font(.headline).lineLimit(1)
      }
    }
    .opacity(model.unreachable ? 0.5 : 1)
    .containerBackground(accent.gradient.opacity(0.25), for: .tabView)
  }

  private var summary: some View {
    VStack(alignment: .leading, spacing: 5) {
      HStack(alignment: .firstTextBaseline, spacing: 2) {
        Text(vm.metricValue)
          .font(.system(size: 30, weight: .semibold, design: .rounded))
          .monospacedDigit()
          .lineLimit(1)
          .minimumScaleFactor(0.6)
        Text(vm.metricUnit).font(.footnote).foregroundStyle(.secondary)
      }
      if let fill = vm.fill {
        ProgressBar(fill: fill, color: accent, striped: vm.status.active,
                    stripe: vm.heating ? .orangeStripe : .evccDarkerGreen,
                    track: accent.opacity(0.3), animated: true)
      }
      if vm.status.active {
        Text("\(vm.power.value) \(vm.power.unit)")
          .font(.footnote.weight(.semibold))
          .foregroundStyle(accent)
          .monospacedDigit()
      }
      if let vehicle {
        Text(vehicle)
          .font(.footnote)
          .foregroundStyle(.secondary)
          .lineLimit(2)
      }
    }
  }

  // Servers from before the smart-mode redesign are read-only on the watch.
  private var legacyHint: some View {
    VStack(spacing: 6) {
      Image(systemName: "arrow.up.circle").font(.title3)
      Text(L.t("watch.legacyHint")).font(.footnote).multilineTextAlignment(.center)
    }
    .foregroundStyle(.secondary)
    .padding(.top, 8)
  }

  // Opaque gray: a translucent fill picks up the tinted page background.
  private var modeColumn: some View {
    VStack(spacing: 6) {
      ForEach(vm.modes, id: \.rawValue) { mode in
        let selected = mode.rawValue == currentMode
        // Always charge belongs to Smart: tapping the selected Smart toggles it.
        let smart = mode.rawValue == ChargeMode.smart.rawValue && vm.alwaysChargePossible
        Button {
          guard !selected || smart else { return }
          let toggle = selected && smart ? !alwaysCharge : nil
          Task {
            await model.change(server, index: index, mode: mode.rawValue, alwaysCharge: toggle)
          }
        } label: {
          HStack(spacing: 3) {
            Text(L.t(mode.labelKey)).lineLimit(1).minimumScaleFactor(0.7)
            if selected && smart && alwaysCharge {
              Text("∞").fixedSize().accessibilityLabel(L.t("watch.alwaysCharge"))
            }
          }
          .font(.footnote.weight(.semibold))
          .frame(maxWidth: .infinity)
          .padding(.vertical, 8)
          .foregroundStyle(selected ? Color.onGreen : Color.primary)
          .background(selected ? accent : Color(white: 0.22), in: Capsule())
        }
        .buttonStyle(.plain)
        .disabled(!model.canChange(server, index: index))
        .accessibilityAddTraits(selected ? .isSelected : [])
      }
    }
  }
}

struct StaleFooter: View {
  @ObservedObject var model: SiteModel

  var body: some View {
    if model.readOnly && !model.unreachable {
      Label(L.t("watch.readOnly"), systemImage: "lock")
        .font(.footnote)
        .foregroundStyle(.secondary)
        .padding(.top, 4)
    } else if model.unreachable, let at = model.lastUpdate {
      Label {
        VStack(alignment: .leading) {
          Text(at, style: .relative)
          if model.authFailed {
            Text(L.t("watch.auth.title")).font(.caption2)
          } else if let detail = model.errorDetail {
            Text(detail).font(.caption2).foregroundStyle(.tertiary)
          }
        }
      } icon: {
        Image(systemName: "wifi.slash")
      }
      .font(.footnote)
      .foregroundStyle(.secondary)
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.top, 4)
    }
  }
}

struct MessagePage: View {
  let symbol: String
  let title: String
  let message: String
  var detail: String? = nil

  var body: some View {
    ScrollView {
      VStack(spacing: 6) {
        Image(systemName: symbol).font(.title2).foregroundStyle(.secondary)
        Text(title).font(.headline).multilineTextAlignment(.center)
        Text(message).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
        if let detail {
          Text(detail).font(.caption2).foregroundStyle(.tertiary).multilineTextAlignment(.center)
        }
      }
    }
  }
}
