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
  failure). The loadpoint page does not scroll: status and charge level
  centred on top, mode switch below in two rows (`docs/watch.md`
  decision 13) - tapping the already-selected Smart mode again toggles
  always charge (shown as "Smart ∞"). Mirrors `targets/watch/*.swift`
  (WatchApp, Pages, SiteModel, ServerList) from the iOS PR. No forecast
  page for now.
- **Tile** (`androidx.wear.tiles` + `androidx.wear.protolayout`) - one
  loadpoint tile, the counterpart of the Apple Watch loadpoint
  complication. It follows the selected server and shows the loadpoint last
  opened in the app; the Tiles API has no per-instance configuration. No forecast
  tiles for now.
- **Complications** (decisions 5/6) - one `ComplicationDataSourceService`
  each for loadpoint and home battery, configurable to a server and
  (loadpoint only) a loadpoint. No "Automatic" option. No solar or grid
  power: complications update every 15 minutes at best, too slow for kW.
- **Phone -> watch sync**: a new Expo module (`modules/watch-sync`, Android
  only for now) hands the server list to the watch via the Wearable Data
  Layer (`DataClient.putDataItem`, urgent + persisted - same delivery
  guarantee as the iOS side's `WCSession.updateApplicationContext`),
  triggered from the existing `utils/widgetSync.ts` call site. A
  `WearableListenerService` on the watch stores it in a `DataStore`
  (`ServerStore.kt`).

## What's shared with the Android widget (#255)

`ApiClient.kt`, `Format.kt`, `Loadpoint.kt` and the pure view-model helpers
(`status()` / `metric()` / `smartModeServer()`) are ported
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
- **Tile has no per-instance config.** The Tiles API has no configuration
  entry point, so the loadpoint tile can't be pinned to a server or
  loadpoint the way a complication can. It follows the selected server and
  shows the loadpoint last opened in the app; before that, the first
  charging, else first connected, else first loadpoint. A
  tap opens that loadpoint's page; mode switching happens in the app.
- **Server switcher is a top-center `CompactChip` that hides on scroll, not
  iOS's `.topBarLeading` toolbar icon.** Tried matching iOS exactly (moved it
  to top-start) after seeing it live - rejected, moved back to centered. It
  also only shows while the overview list is at the top, otherwise it would
  float over the rows.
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
  AndroidManifest.xml       MainActivity, LoadpointTileService, WatchSyncListenerService
  src/main/java/io/evcc/wear/
    ApiClient.kt            ported from targets/android-widget/kotlin (copied at prebuild)
    Format.kt
    Loadpoint.kt
    SiteState.kt
    ServerStore.kt          multi-server DataStore, populated by WatchSyncListenerService
    WatchSyncListenerService.kt
    SiteViewModel.kt        polling + optimistic mode/always-charge switch + haptics
    Theme.kt / WearTheme.kt
    ProgressBar.kt          striped charge level bar for page and tile
    Components.kt / OverviewScreen.kt / LoadpointScreen.kt / ServerPickerScreen.kt
    WearApp.kt / MainActivity.kt
    LoadpointTileService.kt / LoadpointTileLayout.kt / TileCommon.kt
    BatteryComplicationService.kt / LoadpointComplicationService.kt
    ComplicationCommon.kt / ComplicationConfigStore.kt / ComplicationConfigActivity.kt
    WearApplication.kt
  src/main/res/values*/strings.xml   generated from the widget's xcstrings + i18n/*.json "wear" keys
  src/main/res/mipmap-anydpi-v26/ic_launcher*.xml   adaptive icon from targets/wear/icon/, layers in targets/wear/drawable/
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
- [x] **Overview layout**: follows the Apple Watch app (evcc-io/app#349) -
      no energy-flow bar, stacked rows (label above value) with evcc's own
      icons at 24 dp in the order production/battery/grid/consumption/
      chargers/heaters. Direction is in the label ("Grid import"/"Grid
      export", "Battery charging"/"discharging"), no arrows. Battery shows
      the charge level as the main value, power smaller after it. Sources
      carry their energy color (grid yellow only while exporting), consumers
      stay neutral, a row at 0 W turns grey. Charger/heater rows are summed,
      labelled singular/plural by device count and jump to the first
      loadpoint page of that kind.
- [x] **Complications** (decisions 5/6): two `ComplicationDataSourceService`s
      (`Battery`/`LoadpointComplicationService`) as RANGED_VALUE (ring with
      icon and value) or SHORT_TEXT (icon and value), updated every 15
      minutes, on app open and after a mode change, sharing one `ComplicationConfigActivity` for the
      server/loadpoint picker. A tap opens the app on that server and loadpoint
      (battery: overview). When the server does not answer, the last value
      stays with the offline icon (`SiteCache`, shared with the app).
      No "Automatic" option, as on watchOS; steps
      with a single choice are skipped.
      Per-instance config is a small SharedPreferences map keyed by the
      complication instance id (`ComplicationConfigStore`). Compiles against
      the real `androidx.wear.watchface:watchface-complications-data-source`
      API (not guessed - class/method names come from inspecting the
      resolved 1.2.1 AAR directly), and `adb shell dumpsys package` confirms
      the components register with the correct Wear OS intent-filters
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
- [ ] **Forecast**: page and tiles (solar, price, CO2) were built and then
      dropped for now, to come back in a later PR. They are in this branch's
      history.
- [x] **Loadpoint tile**: `LoadpointTileService`/`LoadpointTileLayout`, the
      counterpart of the Apple Watch loadpoint complication's rectangular
      form, with the elements of the small iOS loadpoint widget, centred: name, status (up
      to two lines), value with the charge level bar, power and mode. The bar
      (`ProgressBar.kt`, shared with the loadpoint page) is striped while
      charging; the tile gets it as an image. When the server does not
      answer, the last values stay with a gray bar, the offline icon and
      their time in place of power and mode. No
      per-instance config: follows the selected server and shows the
      loadpoint last opened in the app (stored per server), else the
      "Automatic" pick (first charging, else first connected, else first). A tap opens that loadpoint's page
      (`MainActivity.EXTRA_LOADPOINT`).
      Verified on a Galaxy Watch (SM-L320) against the demo server.
- [x] **Legacy charge modes**: servers from before the smart mode redesign
      are read-only. The loadpoint page shows a hint to update evcc instead
      of the mode switch, the tile leaves the mode out.
- [x] Verify the Data Layer sync round-trip against a real paired phone +
      watch - confirmed over wireless adb (OPPO CPH2449 + Pixel Watch 3).
- [x] Tile preview artwork: `targets/wear/tile-preview/tile_preview_loadpoint.png`
      is a pre-rendered mockup with sample values, committed like the
      launcher icon - the Tiles API's PREVIEW meta-data only accepts a static
      drawable. Launcher icon: an adaptive icon (`targets/wear/icon/`) built
      like the phone's: `assets/adaptive-icon.png` resized per density as
      the foreground, on the phone icon's dark background. A vector
      foreground made the Wear OS launcher fall back to a generic icon.
- [ ] Embed `:wear` into the phone app's AAB so Play installs it onto a
      paired watch automatically (decision 7), instead of shipping a
      separate APK.
- [ ] Non-English/German locale strings come from Weblate once this merges,
      same as the rest of the app's translations.
