# Watch Apps

Concept, decisions and intended behavior of the Apple Watch and Wear OS apps. Everything applies to both platforms unless a platform is named. Screens and states are drawn in the design canvas: [evcc Watch Concept](https://claude.ai/artifact/Y6p66wCVXsHwcmFu347Ai3).

## Scope

### Focused, not a port of the web UI

The watch covers: current energy flow (solar, home, grid, battery), loadpoints with status, changing the charge mode including always charge, the forecast (solar, price, CO₂, as in the forecast widgets), and complications. Everything else (plans, limits, vehicle selection, sessions, configuration) stays in the phone app.

Why: a watch is for a glance and one quick action. Watches have no WebView, so every feature is native code on two platforms that has to follow the web UI by hand.

### Surfaces

|                       | watchOS            | Wear OS |
| --------------------- | ------------------ | ------- |
| App                   | ✓                  | ✓       |
| Complications         | ✓                  | ✓       |
| Forecast at a glance  | Smart Stack widget | Tile    |
| Loadpoint at a glance | Complication       | Tile    |

## Platforms

### Native per platform, built on the widget code

The watchOS app is SwiftUI, the Wear OS app is Kotlin with Compose for Wear OS. Both reuse the widget layer of their platform (API client, loadpoint model, formatting, colors, strings), see [widgets.md](widgets.md). Shared Swift lives in `targets/_shared`.

Why: React Native does not run on either watch. Reusing the widget layer keeps status logic, wording and formatting identical across widget, complication and app.

### watchOS 10 is the minimum

The watchOS app and its complications require watchOS 10.

Why: the complication presets need watchOS 10. An earlier minimum of 26 was only there for complication settings in the watch face editor, which the presets replaced.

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

With more than one synced server, the overview shows the server name and a list button that opens the server list. On watchOS both stay in place while the overview scrolls. On Wear OS they are one button at the top that hides while scrolling, so that it does not cover the rows. Neither shows on the other pages or with a single server. Picking a server returns to its overview. The list points to the phone app for adding servers. There is no swipe gesture for switching servers.

Why: most users have one server and should never see a picker. Switching is rare, and a sideways swipe for it would collide with the paging (the forecast types on watchOS, the pages on Wear OS) and the system's back gesture, and could change the house being shown by accident.

## App

### One list of pages

The app is a single sequence: overview, one page per loadpoint (connected first), forecast. It always opens on the overview. Tapping the chargers or heaters row on the overview jumps to the first page of that kind.

- On watchOS the pages are stacked vertically and moved with the crown or by swiping.
- On Wear OS the pages sit side by side and are moved by swiping sideways, with a page indicator at the bottom. The crown scrolls the current page. Swiping right leaves the app only from the overview.

Why: one flat sequence needs no menu and no back button. watchOS pages vertically with the crown and handles a scrolling page inside that sequence itself. On Wear OS, pages next to each other with an indicator are the familiar pattern, and they keep the vertical axis free for the scrolling overview. The overview is the obvious place to start; the forecast is also reachable directly from its Smart Stack widget or tile.

### Overview: one row per value

The overview shows one row per value in a fixed order: production, battery, grid, consumption, chargers, heaters. Each row has its icon on the left, the name above and the value below in larger text. The page scrolls. There is no energy flow bar. In the battery row the charge level is the main value, with the power as a smaller, grey value after it. Chargers and heaters are always one summed row each, also with a single device, and always show power rather than a status; their label is singular with one device and plural otherwise, as in the web UI. The rows use evcc's own icons, the chargers row the default vehicle icon. Rows for things the site does not have are left out. Rows at 0 W turn grey, except the battery, which keeps showing its charge level. The grid icon is yellow only while exporting.

Why: on the wrist a value has to be read at a glance. Name and power side by side fit one screen and resemble the phone UI, but the text gets too small and fiddly; larger rows are worth the scrolling. At this size evcc's own icons stay legible. Summed rows match the web UI's energy flow and keep the overview the same length however many loadpoints exist; the individual loadpoints follow as their own pages.

### Loadpoint page fits without scrolling

A loadpoint page shows status, charge level, power and vehicle together with the mode switch, on one screen. On watchOS the loadpoint name is the page title beside the clock, on Wear OS it is the first line of the page. The remaining time is left out. The page scrolls only when its content does not fit, with a small watch and large text. On watchOS the values are on the left and the modes stacked on the right. On Wear OS the values are centred on top and the modes sit below in two rows, off and smart next to each other, fast centred underneath. The vehicle name is left out there, the page is too small for it.

- Heaters show the temperature instead of the charge level, in orange, with their own mode names.
- Without a known charge level or limit, the page shows the charged energy. While charging, the bar is fully striped, as in the web UI.
- While charging, the stripes of the bar move, as in the web UI.

Why: status and mode belong together, and the mode must be reachable without scrolling. On a round screen two columns leave too little width for the status text, and three modes in one row cut their names.

### Charge modes

The watch offers off, smart and fast, with the device-specific names (on, normal, boost). Tapping the already selected Smart mode toggles always charge, shown as ∞ on the button. Devices without always charge ignore the second tap. A failed mode change makes the switch jump back, with a short notice and a haptic.

Why: always charge belongs to Smart since the mode redesign, so it gets no control of its own. A wrong tap is harmless, because ∞ shows at once and another tap undoes it.

### Servers with legacy modes are read-only

For a server from before the mode redesign, the loadpoint page shows status and values as usual, and a hint to update evcc takes the place of the mode switch. The legacy modes are neither shown nor selectable, the Wear OS tile leaves the mode out.

Why: supporting both sets doubles the mode switch for a shrinking group of servers. Read-only keeps the status useful for them. The widgets keep their legacy support, see [widgets.md](widgets.md).

### Forecast page

The forecast page shows the next 48 hours, as in the forecast widgets. Solar, price and CO₂ sit side by side. On watchOS they are changed by swiping sideways, on Wear OS by tapping the type icons, since swiping sideways changes the page there. Solar shows the energy remaining today and tomorrow's total, price and CO₂ the current value with range and average. Types the server has no data for are left out.

### States

- **Nothing synced yet**: on first launch, before the phone has sent a server. Points to the phone app.
- **First load**: a loading state only until the first answer. Later opens show the last values at once.
- **Stale**: last values with their age and an offline mark. The modes are locked.
- **Unreachable, nothing cached**: same wording as the widget. A failed sign-in uses the same layout with its own text.

## Complications

### One complication per data point

Loadpoint and home battery are separate complications rather than one with a "value" setting. Same reasoning as [widgets.md](widgets.md) decision 4. There is no energy flow complication: several values plus a bar are too much for one slot, the app's overview covers it.

There are no solar and grid complications. Both platforms update complications at intervals of minutes at best, Wear OS no more often than every 5 minutes and without a guarantee. Solar and grid power change completely within that time, a charge level does not.

Complications are not live, see [widgets.md](widgets.md) decision 3. They lead with slow-moving values (charge level, status) and have states for not set up, stale, disconnected and no charge level. On tinted watch faces gauges, arrows and icons carry the meaning, not colour.

On Wear OS both complications show icon and value with a level filled to the charge level. The watch face decides the form: a ring, a curved bar along the edge, or icon and value alone. They update every 15 minutes, when the app is opened and after a mode change. A tap on the battery opens the overview of that server. While the server does not answer, the last value stays and the offline icon replaces the device icon.

On watchOS the home battery complication comes in the same four forms as the loadpoint complication, with the charge level as the filled part of the ring, the curved bar in the corner or the bar in the rectangular form. A tap opens the overview of that server. A server without a battery shows a dash.

On both platforms it is named "Home battery", the glossary term, where the overview says "Battery". On a watch face a plain "Battery" reads as the watch's own.

### Loadpoint complication

The loadpoint complication comes in every form the watch face offers: circular, corner, rectangular and inline. A tap opens the app on that server and loadpoint. A bolt marks charging and is absent otherwise; the circular form shows a vehicle or heater symbol in its place when idle. The inline form puts the numbers before the name.

Without a charge level it shows the charged energy while a vehicle is connected, otherwise a dash.

Why: these are fixed symbols rather than the loadpoint's own icon, because evcc's icon list is configurable and the watch would have to mirror it. The system cuts the inline form at the end, so the name has to come last.

### Picked per server and loadpoint

On watchOS the complication picker lists one loadpoint complication per server and loadpoint, each rendered with that loadpoint's current values and named "Loadpoint · Server" (the server only with several servers). There are no separate settings and no "Automatic" option, a complication always names what it shows. Disabled loadpoints are left out. The home battery complication is offered once per server that has a battery. While no server is known, the picker shows a fixed example: a vehicle with its charge level, charging.

Why: picking a rendered example is quicker than filling in two settings. The list is built from what the watch app last saw, so a server has to be opened on the watch once before its loadpoints are offered.

On Wear OS a configuration activity offers server and loadpoint, saved per slot. There is no "Automatic" option either. A step with a single choice is skipped, so with one server and one loadpoint no question is asked.

Why: most users have one server and one or two loadpoints and should never see a picker. Users with several can pin a complication to a specific server and loadpoint.

## Forecast outside the app

### watchOS: Smart Stack widgets

Solar, price and CO₂ are separate Smart Stack widgets showing the next 48 hours with one headline value (solar: remaining today; price and CO₂: current slot). A tap opens the forecast page. They have states for no data, unreachable and not set up.

### Wear OS: tiles

Wear OS has three forecast tiles (solar, price, CO₂) and one loadpoint tile. Each can be added once and follows the server selected on the watch. A tap on a forecast tile opens the app.

The loadpoint tile shows the elements of the small iOS loadpoint widget, centred for the round screen: name and status on top, the value with the charge level bar, power and mode at the bottom. The bar is striped while charging, without movement. The status may take two lines. There is no reload button, the tile refreshes by itself. While the server does not answer, the last values stay with a gray bar, and the offline icon with their time replaces power and mode. It shows the loadpoint last opened in the app; until one was opened, the first one charging, else the first connected, else the first. A tap opens that loadpoint's page.

Why: the public Tiles API has no per-instance configuration (each tile can be added once, without settings; only an undocumented manifest flag exists), so a tile cannot be pinned to a server or loadpoint the way a complication can. The forecast needs neither a loadpoint nor, for most users, a server choice, and a complication cannot show a chart. For the loadpoint, the last opened page stands in for the missing setting: opening a loadpoint once in the app picks it for the tile. A loadpoint fixed per instance remains the complication's job. Tiles also use their own UI toolkit, so each one is extra code rather than a reused app screen.

## Display rules

### Units per value, direction in the label

Values are formatted as in the web UI, with a shared formatter that mirrors the web UI's:

- **Power**: each value picks its own unit, W below 1000 W without decimals, kW from there with one decimal, zero as 0.0 kW.
- **Energy**: the same rule, Wh below 1 kWh, kWh from there with one decimal, zero as 0.0 kWh.
- **Charge level**: percent without decimals.
- **Temperature**: °C with one decimal. Fahrenheit is not handled yet.

Decimal separator, spacing and the position of the percent sign follow the device's locale ("61 %" in German, "61%" in English). No value is put together from a number and a hand-written unit.

Direction is never a sign. On the overview it is part of the label, in the web UI's words: "Battery charging" or "Battery discharging", "Grid import" or "Grid export", and plain "Battery" or "Grid" when idle. Complications have no room for that and attach an arrow to the power: ↑ charging and ↓ discharging on the battery.

Why: a minus sign is easy to miss at this size, and tinted watch faces remove the colours that carry direction in the web UI. With the label on its own line the overview has room for the words. Per-value units differ from the web UI's energy flow, which uses one unit for all rows; on the watch a small value next to a large one would otherwise read as "0.3 kW".

### Text gives way, numbers do not

Where space is tight, names, labels and status text shorten with an ellipsis. Numbers, units, arrows and the ∞ are never cut, wrapped or pushed out of place. Mode names shrink to fit their button before they are cut.

Why: translations and user-chosen names vary in length and cannot be designed for one by one. A shortened label is still understood from its icon and position; a clipped or shifted value is wrong.

## Open

- **Forecast not in the first version**: the forecast page, the Smart Stack forecast widgets and the Wear OS forecast tiles follow in a later step. Until then the app ends with the last loadpoint, and the loadpoint tile is the only Wear OS tile.
- **Older watchOS**: the app builds for watchOS 10, but has only been run on the current release.
- **Icons in complications**: the overview uses evcc's own icons, which hold up at its row size. The small complication forms currently use system symbols for vehicle and heater.
- **Sizes and text lengths**: German and other long translations beyond the examples checked, smaller watch sizes, always-on display.
