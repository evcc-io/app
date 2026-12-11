# Wear OS companion app

Branch: `feat/wear-os-companion-app` (off `main`).

Goal: the Android counterpart of the iOS Apple Watch companion app
(evcc-io/app#349, fixes evcc-io/app#348) - site overview plus one page per
charging point with charge level, power, status and the charge mode switch,
on the wrist, synced from the phone app instead of configured separately.

Governing decisions: `docs/watch.md` (evcc-io/app#367, accepted). Where this
plan and that doc disagree, the doc wins - this file tracks how far the
Wear OS side has caught up to it, not the other way round.

## Delivery: standalone companion app + tile

- **App** (Compose for Wear OS) - the primary surface. A swipeable pager:
  site overview, then one page per loadpoint (connected first), with a
  server switcher when more than one server is synced. Polls every 10s while
  in the foreground; mode switches are optimistic (haptic, reverts on
  failure). The loadpoint page is a non-scrolling left/right split (status +
  charge level on the left, mode switch on the right, `docs/watch.md`
  decision 13) - tapping the already-selected Smart mode again toggles
  always charge (shown as "Smart ∞"). Mirrors `targets/watch/*.swift`
  (WatchApp, Pages, SiteModel, ServerList) from the iOS PR. The pager's last
  page is the forecast (decision 1/12): solar/price/CO2 picked with a small
  icon row, each showing current/today value plus a range.
- **Tile** (`androidx.wear.tiles` + `androidx.wear.protolayout`) - the
  forecast only, per `docs/watch.md` decision 10: there is no loadpoint
  tile, loadpoints are covered by the complications and the app. Solar,
  price and CO2 each get their own tile, following the phone's active
  server (the Tiles API has no per-instance configuration, same reasoning
  as decision 10).
- **Complications** (decisions 5/6) - one `ComplicationDataSourceService`
  per data point (loadpoint, home battery, solar, grid), each configurable
  to a server and (loadpoint only) a loadpoint, defaulting to "Automatic".
- **Phone -> watch sync**: a new Expo module (`modules/watch-sync`, Android
  only for now) hands the server list to the watch via the Wearable Data
  Layer (`DataClient.putDataItem`, urgent + persisted - same delivery
  guarantee as the iOS side's `WCSession.updateApplicationContext`),
  triggered from the existing `utils/widgetSync.ts` call site. A
  `WearableListenerService` on the watch stores it in a `DataStore`
  (`ServerStore.kt`).

## What's shared with the Android widget (#255)

`ApiClient.kt`, `Format.kt`, `Loadpoint.kt` and the pure view-model helpers
(`status()` / `metric()` / `modes()` / `smartModeServer()`) are ported
verbatim from `targets/android-widget/kotlin/`, same as planned in the first
version of this doc - including the 401/429 login backoff (more important
here than for the widget, which polls every 30 min against this app's 10s).
Disabled loadpoints (bare placeholders in the API, evcc-io/app#349) are
filtered out the same way the iOS watch app's `.active` does, for the
pager's page list. `Theme.kt`'s ARGB tokens are reused for both the tile
(protolayout) and the Compose app (wrapped in `Color(...)`). Mode/status
string keys (`widget_mode_*`, `widget_lpstatus_*`, `widget_lpheat_*`,
`widget_loadpoint_name`, `widget_unreachable_*`, `widget_noData_*`,
`widget_config_*`) are reused from the widget's `Localizable.xcstrings`
catalog, so no new translation work was needed for those. The new `wear.*`
strings are compiled into that same catalog by `scripts/build-widget-strings.mts`
(`npm run widget:strings`), same mechanism and sourcing the Apple Watch app
uses for its `watch.*` keys: energy-flow labels (`wear.flow.*`) reuse the evcc
daemon's own translations (`../evcc/i18n`, `main.energyflow.*`) instead of
being re-translated here, so they're already in every locale evcc supports;
only the truly app-only strings (`wear.empty.*`, `wear.modeFailed`) are
authored by hand in `i18n/en.json` / `de.json` (then Weblate for the rest).
`scripts/wearModule/withWearModule.ts`'s `loadTranslations()` just reads all
of it straight out of the catalog, like the widget plugin does.

## Deliberate differences from the iOS watch app

- **No `.local` hostname fallback resolution.** iOS resolves a discovered
  `evcc.local` to an IP on the phone and syncs both, because watchOS can't
  resolve Bonjour names. The Android widget (#255) this is ported from
  doesn't carry a fallback URL either, and `SyncedServer` has no field for
  one; `ApiClient.kt` just uses the synced URL as-is, matching that
  precedent. Revisit together if this turns out to be a real pain point in
  practice.
- **"Mode change failed" auto-dismisses instead of requiring a tap.** iOS
  shows a blocking `.alert` the user has to dismiss. Wear Compose's
  `Alert`/`Dialog` API couldn't be verified against a real build here, so
  `WearApp.kt` uses a plain `Chip` banner that both auto-dismisses after
  2.5s and can be tapped away - safer to get right without a device, at
  the cost of matching iOS's exact interaction.
- **Server list (incl. basic-auth password) is in plain DataStore, not an
  encrypted store.** iOS keeps it in the Keychain specifically because the
  phone app, widget extension and watch app are three separate OS sandboxes
  that need a shared access group to pass secrets between them. On Android,
  the widget's own precedent (`SharedStore.kt`, `#255`) already relies on
  plain per-app storage because widget and phone app share one process/UID;
  `:wear` is a separate package on a separate device, so that exact rationale
  doesn't carry over, but nothing beyond Android's normal per-app sandboxing
  protects the synced password at rest. Worth an `androidx.security.crypto`
  pass if this bothers you more than the equivalent gap already accepted for
  the widget.
- **Tile has no stale-data fallback.** The iOS complication caches the last
  fetch and shows it with a `stale` flag on failure. `ForecastTileService`
  just returns `Unreachable` on any fetch failure - no local cache for the
  tile's own (non-polled, on-demand) fetch path. Would need a small
  DataStore-backed cache if this turns out to matter in practice (the tile
  only refreshes every 60 min, so a single bad fetch is more visible than it
  would be for the 10s-polled app).
- **Tile is forecast-only, no per-instance config.** `docs/watch.md` decision
  10 settled this: the Tiles API has no per-instance configuration entry
  point, so a tile can't be pinned to a server or loadpoint the way a
  watchOS complication can - it just follows the phone's active server.
  This is why the old per-loadpoint tile was dropped rather than given a
  config activity.
- **Tile taps open the app, nothing else.** The forecast tile's only action
  is a tap into `MainActivity`. Mode switching happens in the app.
- **Complications are SHORT_TEXT only, no icon.** `ShortTextComplicationData`
  (value + description) keeps each complication to one Kotlin class instead
  of also building `MonochromaticImage` art per data point; revisit if a
  real watch face makes a bare-text complication look out of place next to
  icon-bearing ones.
- **Server switcher is a top-center `CompactChip` that hides on scroll, not
  iOS's `.topBarLeading` toolbar icon.** Tried matching iOS exactly (moved it
  to top-start) after seeing it live - rejected, moved back to centered. It
  also only shows at rest at the very top of the overview list (`WearApp.kt`
  snapshots `listState`'s resting `centerItemIndex`/`centerItemScrollOffset`
  on first composition and compares against that, since `ScalingLazyColumn`
  auto-centers its first item rather than resting at offset 0) - otherwise it
  floats over the energy-flow bar as soon as you scroll.
- **v1 is a separate installable APK, not embedded in the phone app's Play
  listing.** The iOS watch app ships inside the same App Store product
  (an embedded watchOS target). The Android equivalent - an embedded Wear
  APK inside the phone app's AAB, auto-installed onto a paired watch by Play
  - needs Gradle task wiring between the `:app` and `:wear` modules _and_
    Play Console configuration, neither of which can be verified here. `:wear`
    builds as its own module in the same Gradle project
    (`./gradlew :wear:assembleRelease`) and would ship the same way the phone
    app's direct APK already does (GitHub Releases) until embedding lands.

## Module layout (created by the config plugin at prebuild)

```
:wear                       new Gradle module, com.android.application, standalone
  AndroidManifest.xml       MainActivity, ForecastTileService, WatchSyncListenerService
  src/main/java/io/evcc/wear/
    ApiClient.kt            ported from targets/android-widget/kotlin (copied at prebuild)
    Format.kt
    Loadpoint.kt
    Forecast.kt             solar forecast model + SolarVM, ported from targets/widget/Models.swift
    SiteState.kt
    ServerStore.kt          multi-server DataStore, populated by WatchSyncListenerService
    WatchSyncListenerService.kt
    SiteViewModel.kt        polling + optimistic mode/always-charge switch + haptics
    Theme.kt / WearTheme.kt
    Components.kt / EnergyFlowBar.kt / OverviewScreen.kt / LoadpointScreen.kt / ServerPickerScreen.kt
    ForecastScreen.kt
    WearApp.kt / MainActivity.kt
    ForecastTileService.kt / ForecastTileLayout.kt
    PriceTileService.kt / Co2TileService.kt / SeriesTileLayout.kt / TileCommon.kt
    SolarComplicationService.kt / BatteryComplicationService.kt
    GridComplicationService.kt / LoadpointComplicationService.kt
    ComplicationCommon.kt / ComplicationConfigStore.kt / ComplicationConfigActivity.kt
    WearApplication.kt
  src/main/res/values*/strings.xml   generated from the widget's xcstrings + i18n/*.json "wear" keys
  src/main/res/mipmap-*/ic_launcher*.png   copied from targets/wear/icon/ (prebuilt from assets/adaptive-icon.png)
```

## Open TODOs

- [x] Build on a real Gradle toolchain (`./gradlew :wear:assembleDebug` /
      `assembleRelease`) - compiles clean. Verified live on a real phone
      (OPPO CPH2449) + Pixel Watch 3 over wireless adb: phone -> watch sync,
      overview, both loadpoint types (EV charger, heat pump) all render
      correctly against a live server.
- [x] **Loadpoint layout fit.** Verified on-device; the stacked mode chips
      were clipping under the round bezel at the very top, fixed with a
      top/bottom inset on the page (`LoadpointScreen.kt`). Minor cosmetic
      corner graze remains on the chip background, not the label text.
- [x] **Overview layout** (decision 11): energy-flow bar (`EnergyFlowBar.kt`,
      same segment formulas/order/colors as the web UI's
      Energyflow/Visualization.vue "in" bar: self-pv, self-battery,
      grid-import, pv-export), rows reordered to
      production/battery/grid/consumption/chargers/heaters, battery row
      shows charge level before power, charger/heater rows are always-summed
      and grey out at ~0 W. Grid is a single "Grid" label per decision 15
      (was "Grid import"/"Grid export"). Verified live: bar proportions and
      colors track real values, "Radiateurs" (heater) row turns orange when
      active, "Chargeurs" row greys out when idle, French localization for
      the two new row labels (`wear.flow.chargers`/`.heaters`, sourced from
      evcc's `main.energyflow.loadpoints`/`.heaters`) resolved correctly.
      Not ported: the "unknown power" mismatch segment (rare edge case,
      skipped for simplicity).
- [x] **Complications** (decisions 5/6): four `ComplicationDataSourceService`s
      (`Solar`/`Battery`/`Grid`/`LoadpointComplicationService`, all
      SHORT_TEXT) sharing one `ComplicationConfigActivity` for the
      server/loadpoint picker, both defaulting to "Automatic" - first
      charging loadpoint, else connected, else first (`ComplicationCommon`).
      Per-instance config is a small SharedPreferences map keyed by the
      complication instance id (`ComplicationConfigStore`). Compiles against
      the real `androidx.wear.watchface:watchface-complications-data-source`
      API (not guessed - class/method names come from inspecting the
      resolved 1.2.1 AAR directly), and `adb shell dumpsys package` confirms
      all five components register with the correct Wear OS intent-filters
      and `BIND_COMPLICATION_PROVIDER` permission. **Not verified against a
      real watch face editor** - adding a complication to a watch face is a
      user-driven flow on the watch itself, and doing it blind via adb risked
      disturbing your actual daily watch face layout, so this was
      deliberately left for you to try by hand. The manifest's
      `PROVIDER_CONFIG_ACTION`/`ACTION_COMPLICATION_UPDATE_REQUEST` strings
      are the standard (unchanged since the original wearable-support-library
      API) contract, from memory rather than a spec I could check here - if a
      complication fails to appear in the picker, that pairing is the first
      thing to double-check against Android's own complications sample.
- [x] **Price and CO2 forecast tiles.** `PriceTileService`/`Co2TileService` +
      shared `SeriesTileLayout`/`TileCommon` (factored out of
      `ForecastTileLayout`, which now delegates to it too). Feed-in is not
      covered - no feed-in tariff to test against, and the tile would be
      identical to the price one's shape. Verified live on-device: all
      three tiles (solar/price/CO2) added to the watch face carousel and
      confirmed rendering current value + chart.
- [x] **Forecast chart in the tiles** (follow-up to the above, requested
      after seeing the tiles live): each tile's value was there but had no
      graph - `onTileResourcesRequest` was returning an empty resource set
      on all three, so the layout had no bitmap to reference. Added
      `ChartRenderer.kt` (Canvas -> bitmap, same technique as the Android
      home-screen widget's own chart - neither Glance nor protolayout has a
      chart primitive), wired via `TileCommon.imageResource`/`chartImage`/
      `CHART_RESOURCE_ID` into all three services. `SeriesVM`/`SolarVM` now
      keep their 48h window's `(time, value)` pairs (`series`), not just the
      aggregate stats, to feed it. Two more fixes from the first live look:
      resources were cached under a constant version string, so the chart
      would have frozen on its first render forever - `TileCommon.
      resourcesVersion()` now changes every refresh interval; and the chart
      Column had no explicit `expand()` width, so it (and the chart image
      inside it) was only ever as wide as the value text - fixed, chart now
      spans the tile edge-to-edge with weekday dividers + Y-axis labels
      (mirroring the widget's full ChartRenderer, just sized for a tile).
- [x] **Forecast page in the app** (decision 1/12): `ForecastScreen.kt`, last
      page in the pager. Solar/price/CO2 picked with a small icon row
      (decision 16: no room for three text labels), each showing current/
      today value + range, fetched once per server via the new
      `Forecast.ALL_JQ`/`parseAll()` (`{solar, currency, price:
      .forecast.grid, co2: .forecast.co2}` in one request) and `SeriesVM`
      (ported from `targets/widget/Models.swift`). Verified live on the test
      server: all three tabs switch and render correctly (solar "remaining"/
      "Demain", price "48,4 ct/kWh" + range, CO2 "225 g/kWh" + range).
- [ ] **Legacy charge modes** (decision 14): what the watch does for a
      server still reporting pre-redesign modes is explicitly listed as
      undecided in `docs/watch.md`'s Open section. `Loadpoint.kt`'s
      `modes()` currently still offers `pv`/`minpv` for those servers
      (same as the widget) as a placeholder - revisit once that's settled
      upstream, don't preempt it.
- [x] Verify the Data Layer sync round-trip against a real paired phone +
      watch - confirmed over wireless adb (OPPO CPH2449 + Pixel Watch 3).
- [x] Tile preview artwork: `targets/wear/tile-preview/tile_preview_{solar,
      price,co2}.png` are pre-rendered PNG mockups (generated once with
      node-canvas, committed like the launcher icon - not built at prebuild
      time) that reproduce each tile's real layout with sample values
      ("244 Wh restant", "48,4 ct/kWh maintenant", "236 g/kWh maintenant")
      on the same black background and type sizes the real tile uses. Went
      through two worse iterations first (a flat brand color, then the
      launcher icon on that color) before landing here - the Tiles API's
      PREVIEW meta-data only accepts a static drawable, so this is the
      closest a placed tile's preview can get to "what it actually looks
      like" without live rendering. Launcher icon itself is done too -
      `targets/wear/icon/`, resized from the same `assets/icon-light.png`
      the rest of the app uses.
- [ ] Embed `:wear` into the phone app's AAB so Play installs it onto a
      paired watch automatically (decision 7), instead of shipping a
      separate APK.
- [ ] Non-English/German locale strings come from Weblate once this merges,
      same as the rest of the app's translations.
