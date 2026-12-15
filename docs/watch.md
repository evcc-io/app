# Watch Apps

Concept, decisions and intended behavior of the Apple Watch and Wear OS apps. Everything applies to both platforms unless a platform is named. Screens and states are drawn in the design canvas: [evcc Watch Concept](https://claude.ai/artifact/Y6p66wCVXsHwcmFu347Ai3).

## Scope

### Focused, not a port of the web UI

The watch covers: current energy flow (solar, home, grid, battery), loadpoints with status, changing the charge mode including always charge, the forecast (solar, price, CO₂, as in the forecast widgets), and complications. Everything else (plans, limits, vehicle selection, sessions, configuration) stays in the phone app.

Why: a watch is for a glance and one quick action. Watches have no WebView, so every feature is native code on two platforms that has to follow the web UI by hand.

### Surfaces

|                      | watchOS            | Wear OS |
| -------------------- | ------------------ | ------- |
| App                  | ✓                  | ✓       |
| Complications        | ✓                  | ✓       |
| Forecast at a glance | Smart Stack widget | Tile    |

## Platforms

### Native per platform, built on the widget code

The watchOS app is SwiftUI, the Wear OS app is Kotlin with Compose for Wear OS. Both reuse the widget layer of their platform (API client, loadpoint model, formatting, colors, strings), see [widgets.md](widgets.md). Shared Swift lives in `targets/_shared`.

Why: React Native does not run on either watch. Reusing the widget layer keeps status logic, wording and formatting identical across widget, complication and app.

### watchOS 26 is the minimum

The watchOS app and its complications require watchOS 26. Watches that cannot run it are not supported.

Why: the app is built and tested on watchOS 26 and later only. The first reason, complication settings in the watch face editor, is gone since the picker offers presets. Whether to lower the minimum is open.

### Wear OS ships through Google Play only

The Wear OS app is a separate artifact under the same package name and store listing as the phone app, released on Play's dedicated Wear OS track. The phone-side sync dependency is excluded from F-Droid builds. Other watch platforms (Garmin, Fitbit, Amazfit, Huawei) are out of scope.

Why: phone-to-watch sync needs Google Play services and matching signing keys, neither of which the F-Droid build has. Every other watch platform would be a separate app on its own SDK.

## Servers

### Set up on the phone, fetch on the watch

Servers are added in the phone app only and synced to the watch (WatchConnectivity on iOS, Wearable Data Layer on Android). The watch then talks to evcc directly and works without the phone nearby.

Why: the phone app is not running in the background, so it cannot relay requests. Entering URLs and credentials on a watch is not reasonable.

Consequences: credentials are stored on the watch. A watch away from the home network reaches only servers with a remote URL, same as the phone. watchOS cannot resolve `.local` names, so the phone resolves them and syncs the IP as fallback.

### Servers have a stable id

Every server has a persistent unique id, used by widgets, complications, sync and deep links. Ids are consecutive numbers, assigned when a server is added and never reused, also not after the server was removed. Servers that existed before ids were introduced keep their former list position as id.

Why: widgets, complications, sync and deep links all hold a server reference. A change to the server list on the phone must not silently repoint them. Continuing the position numbering keeps existing widgets working without a migration on the widget side; not reusing ids keeps a surface that still points at a removed server from showing a newer one.

### Server switcher only with several servers

With more than one synced server, the overview shows the server name and a list button that opens the server list. Neither shows on the other pages or with a single server. Picking a server returns to its overview. The list points to the phone app for adding servers. There is no swipe gesture for switching servers.

Why: most users have one server and should never see a picker. Switching is rare, and a sideways swipe for it would collide with the forecast paging and the system's back gesture, and could change the house being shown by accident.

## App

### One vertical list of pages

The app is a single vertical sequence: overview, one page per loadpoint (connected first), forecast. It is moved with the crown or by swiping, and always opens on the overview. Tapping the chargers or heaters row on the overview jumps to the first page of that kind.

Why: one axis driven by the crown is what both platforms expect. The overview is the obvious place to start; the forecast is also reachable directly from its Smart Stack widget or tile.

### Overview: one row per value

The overview shows one row per value in a fixed order: production, battery, grid, then after a divider consumption, chargers, heaters. Each row is icon, name and power, with the power right-aligned. There is no energy flow bar. In the battery row the power is the main value like in every other row, with the charge level as a smaller, grey value before it. Chargers and heaters are always one summed row each, also with a single device, and always show power rather than a status; their label is singular with one device and plural otherwise, as in the web UI. The chargers row uses the default vehicle icon. Rows for things the site does not have are left out, rows at 0 W turn grey. The grid icon is yellow only while exporting. On Wear OS the rows that do not fit the round screen follow on scroll.

Why: rows keep every value next to its name and survive long translations. Summed rows match the web UI's energy flow and keep the overview the same height however many loadpoints exist; the individual loadpoints follow as their own pages. With the battery's power as its main value, all power values sit in one column.

### Loadpoint page fits without scrolling

A loadpoint page shows status, charge level, power and vehicle together with the mode switch, on one screen. The loadpoint name is the page title beside the clock. The remaining time is left out. The page scrolls only when its content does not fit, with a small watch and large text. On watchOS the values are on the left and the modes stacked on the right. On Wear OS the charge level runs along the edge of the screen, with the values centred and the modes below.

- Heaters show the temperature instead of the charge level, in orange, with their own mode names.
- Without a known charge level or limit, the page shows the charged energy. While charging, the bar is fully striped, as in the web UI.
- While charging, the stripes of the bar move, as in the web UI.

Why: status and mode belong together, and the mode must be reachable without scrolling.

### Charge modes

The watch offers off, smart and fast, with the device-specific names (on, normal, boost). Tapping the already selected Smart mode toggles always charge, shown as ∞ on the button. Devices without always charge ignore the second tap. A failed mode change makes the switch jump back, with a short notice and a haptic.

Why: always charge belongs to Smart since the mode redesign, so it gets no control of its own. A wrong tap is harmless, because ∞ shows at once and another tap undoes it.

### Servers with legacy modes are read-only

For a server from before the mode redesign, the loadpoint page shows status and values as usual, and a hint to update evcc takes the place of the mode switch. The legacy modes are neither shown nor selectable.

Why: supporting both sets doubles the mode switch for a shrinking group of servers. Read-only keeps the status useful for them. The widgets keep their legacy support, see [widgets.md](widgets.md).

### Forecast page

The forecast page shows the next 48 hours, as in the forecast widgets. Solar, price and CO₂ sit side by side and are changed by swiping sideways. Solar shows the energy remaining today and tomorrow's total, price and CO₂ the current value with range and average. Types the server has no data for are left out.

### States

- **Nothing synced yet**: on first launch, before the phone has sent a server. Points to the phone app.
- **First load**: a loading state only until the first answer. Later opens show the last values at once.
- **Stale**: last values with their age and an offline mark. The modes are locked.
- **Unreachable, nothing cached**: same wording as the widget. A failed sign-in uses the same layout with its own text.

## Complications

### One complication per data point

Loadpoint, home battery, solar and grid are separate complications rather than one with a "value" setting. Same reasoning as [widgets.md](widgets.md) decision 4. There is no energy flow complication: several values plus a bar are too much for one slot, the app's overview covers it.

Complications are not live, see [widgets.md](widgets.md) decision 3. They lead with slow-moving values (charge level, status) and have states for not set up, stale, disconnected and no charge level. On tinted watch faces gauges, arrows and icons carry the meaning, not colour.

### Loadpoint complication

The loadpoint complication comes in every form the watch face offers: circular, corner, rectangular and inline. A tap opens the app on that server and loadpoint. A bolt marks charging and is absent otherwise; the circular form shows a vehicle or heater symbol in its place when idle. The inline form puts the numbers before the name.

Why: these are fixed symbols rather than the loadpoint's own icon, because evcc's icon list is configurable and the watch would have to mirror it. The system cuts the inline form at the end, so the name has to come last.

### Picked per server and loadpoint

On watchOS the complication picker lists one loadpoint complication per server and loadpoint, each rendered with that loadpoint's current values and named "Loadpoint · Server" (the server only with several servers). There are no separate settings and no "Automatic" option, a complication always names what it shows. Disabled loadpoints are left out. The other complications are offered once per server. While no server is known, the picker shows a fixed example: a vehicle with its charge level, charging.

Why: picking a rendered example is quicker than filling in two settings. The list is built from what the watch app last saw, so a server has to be opened on the watch once before its loadpoints are offered.

On Wear OS a configuration activity offers server and loadpoint, saved per slot. The server step is skipped when only one server exists.

Why: most users have one server and one or two loadpoints and should never see a picker. Users with several can pin a complication to a specific server and loadpoint.

## Forecast outside the app

### watchOS: Smart Stack widgets

Solar, price and CO₂ are separate Smart Stack widgets showing the next 48 hours with one headline value (solar: remaining today; price and CO₂: current slot). A tap opens the forecast page. They have states for no data, unreachable and not set up.

### Wear OS: tiles, for the forecast only

Wear OS has three forecast tiles (solar, price, CO₂). Each can be added once and follows the phone's active server. A tap opens the app. There is no loadpoint tile; loadpoints are covered by the complication and the app.

Why: the public Tiles API has no per-instance configuration (each tile can be added once, without settings; only an undocumented manifest flag exists), so a tile cannot be pinned to a server or loadpoint the way a complication can. The forecast needs neither a loadpoint nor, for most users, a server choice, and a complication cannot show a chart. Tiles also use their own UI toolkit, so each one is extra code rather than a reused app screen.

## Display rules

### Units per value, direction as an arrow

Each power value picks its own unit, following the web UI's formatter: W below 1000 W, kW from there, and zero as 0.0 kW. Direction is an arrow attached to the power, never a sign: on the battery ↑ charging and ↓ discharging, on the grid ↓ export and ↑ import. The grid is always labelled "Grid", not "Grid import" or "Grid export".

Why: there is no room for a second label or a legend, a minus sign is easy to miss at this size, and tinted watch faces remove the colours that carry direction in the web UI. Per-value units differ from the web UI's energy flow, which uses one unit for all rows; on the watch a small value next to a large one would otherwise read as "0.3 kW".

### Text gives way, numbers do not

Where space is tight, names, labels and status text shorten with an ellipsis. Numbers, units, arrows and the ∞ are never cut, wrapped or pushed out of place. Mode names shrink to fit their button before they are cut.

Why: translations and user-chosen names vary in length and cannot be designed for one by one. A shortened label is still understood from its icon and position; a clipped or shifted value is wrong.

## Open

- **Mode switch on Wear OS**: three modes side by side do not fit longer translations. Stacking them as on watchOS is the likely answer.
- **Minimum watchOS**: 26 was chosen for complication settings in the watch face editor, which the presets replaced. A lower minimum is possible but untested.
- **Icons**: evcc's own icons, the system's symbols, or a mix. The watchOS app currently uses evcc's icons for production, battery and grid and system symbols for consumption, chargers and heaters.
- **Sizes and text lengths**: German and other long translations beyond the examples checked, smaller watch sizes, always-on display.
