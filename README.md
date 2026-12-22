# evcc Companion App

[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/evcc-io/app/badge)](https://scorecard.dev/viewer/?uri=github.com/evcc-io/app)

Native app wrapper for evcc UI based on [react-native](https://reactnative.dev/) and [expo.dev](https://expo.dev/). It uses [Expo UI](https://docs.expo.dev/versions/latest/sdk/ui/) (SwiftUI / Jetpack Compose) for native components. Native parts are written in TypeScript and kept to a minimum.

## Download the App

| Apple                                                                                                                                                                             | Android                                                                                                                                                                              |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [<img src="assets/badges/apple-appstore.svg" height="47" alt="Download on the App Store" style="height:47px; width: auto;">](https://apps.apple.com/app/evcc-io/id6478510176)     | [<img src="assets/badges/google-play.svg" height="47" alt="Get it on Google Play" style="height:47px; width: auto;">](https://play.google.com/store/apps/details?id=io.evcc.android) |
| [<img src="assets/badges/apple-macstore.svg" height="47" alt="Download on the Mac App Store" style="height:47px; width: auto;">](https://apps.apple.com/app/evcc-io/id6478510176) | [<img src="assets/badges/fdroid.svg" height="47" alt="Get it on F-Droid" style="height:47px; width: auto;">](https://f-droid.org/packages/io.evcc.android)                           |
|                                                                                                                                                                                   | [<img src="assets/badges/github.svg" height="47" alt="Get APK from GitHub" style="height:47px; width: auto;">](https://github.com/evcc-io/app/releases/latest)                       |

## Beta Testing

Want to try new features before release? Join the beta:

- **iOS / macOS:** Apple TestFlight https://testflight.apple.com/join/8Y4elMpv
- **Android (Play Store):** Send an email to [michael@evcc.io](mailto:michael@evcc.io) with the Google account you use for the Play Store to get added as a tester and receive beta versions.
- **Android (APK):** Download the APK from [GitHub Releases](https://github.com/evcc-io/app/releases)

## Features

- Onboarding
  - find evcc instances in local network via mDNS
  - add instance manually via URL
  - custom url scheme to improve setup (see [here](#url-scheme))
  - try the app using the demo instance
- Full screen evcc UI
  - use the app in a full screen web view
  - UI runs in an optimized mode that respects insets (notch, ...)
  - better gesture support (swipe, ...) by disabling browser zoom and overscroll
- Online/offline detection
  - app shows loading screen when instance is not reachable
  - automatic reconnection when instance becomes reachable again
  - avoids missleading situations where the app is shown but not functional
- Configured URL can be changed
  - in offline mode
  - via additional top navigation entry "Change server"
- Self-signed certificates
  - trusts CA certificates the user has installed on the device (Android)
  - lets the app reach evcc behind a TLS proxy with a private CA (see [here](#self-signed-certificates))
- Light and dark mode for native UI
  - based on system settings (not configurable)
- Home screen widgets
  - solar, price, CO₂ and feed-in forecast (iOS)
  - charging point status with quick mode switching (iOS, Android)
  - tap to jump straight into the app

## Screenshots

![iOS Screenshots](./ressources/evcc_app_ios_v1.png)

### Store screenshots

The [screenshot workflow](.github/workflows/screenshots.yml) renders two sets in German and English.

Upload the screenshots to Google Play in this order for each device type. The exported PNGs use the numbered prefixes below, so sorting by name shows the upload order.

| Order | Screenshot        | Filename prefix     | App mode | Title position |
| ----- | ----------------- | ------------------- | -------- | -------------- |
| 1     | Onboarding        | `1-onboarding`      | Light    | Top            |
| 2     | Loadpoints        | `2-demo-loadpoints` | Dark     | Top            |
| 3     | Charging plan     | `3-demo-plan`       | Light    | Bottom         |
| 4     | Charging sessions | `4-demo-sessions`   | Dark     | Top            |
| 5     | Home battery      | `5-demo-battery`    | Light    | Bottom         |
| 6     | Forecast          | `6-demo-forecast`   | Dark     | Top            |
| 7     | Energy            | `7-demo-energy`     | Light    | Bottom         |

- **Light:** light app UI, green background (`#13DC42`), dark title and subtitle (`#000322`)
- **Dark:** dark app UI, blue-black background (`#000322`), green title (`#13DC42`), white subtitle (`#FFFFFF`)

The individual [Appshots configs](e2e/screenshots) set the colors and text position independently from the [Detox test](e2e/screenshots/store.spec.ts).

## URL Scheme

The evcc app registers a `evcc://` URL scheme on your device.
This can be helpful to improve the setup process by providing the users with a link or QR code that prefills the server URL and basic auth credentials (optional).
Especially helpful when dealing with longer URLs for public tunnels or related setups.

The app supports the following URL scheme:

### Add a server

Opens the server entry field with prefilled values.
All params are optional.

```
evcc://server?url=...&title=...&username=...&password=...
```

_Note: Ensure that query values are properly encoded._

**Example:**

![URL Scheme Example](https://api.qrserver.com/v1/create-qr-code/?color=000000&bgcolor=FFFFFF&data=evcc%3A%2F%2Fserver%3Furl%3Dhttps%3A%2F%2Fdemo.evcc.io%26title%3DDemo%2520Server%26username%3Dadmin%26password%3Dsecret&qzone=1&margin=0&size=150x150&ecc=L)

[evcc://server?url=https://demo.evcc.io&title=Demo%20Server&username=admin&password=secret](evcc://server?url=https://demo.evcc.io&title=Demo%20Server&username=admin&password=secret)

### Open the forecast

Navigates to the forecast page. `server` is the id of the saved server, as set by the widgets. If omitted or unknown, the active server is used.

```
evcc://forecast?server=<id>
```

### Open a loadpoint

Navigates to the loadpoints page. `lp` focuses the loadpoint with that 1-based number. If omitted, the current loadpoint is used. `server` as above.

```
evcc://loadpoint?lp=<number>&server=<id>
```

## App logs

Tap **Diagnostics** next to the app version at the bottom of **Change Server**. It opens the system share sheet with a snapshot named `evcc-YYYYMMDD-HHMMSS-app.log`, even when the evcc server is unreachable.

The app keeps up to 128 KiB of recent log entries in its private storage across restarts. Logs contain timestamps, event names, HTTP status codes and error messages. Error messages may contain server addresses or other sensitive details, so review the file before sharing it. Nothing is uploaded automatically. These are companion app logs, not logs from the evcc server.

## Self-signed certificates

To reach evcc behind a TLS proxy that uses a private CA, install the root CA on the device and connect via `https://…`. The certificate must have a SAN matching the hostname or IP you connect to. Plain-HTTP setups keep working unchanged.

- **Android:** _Settings → Security & privacy → More security settings → Encryption & credentials → Install a certificate → CA certificate_ (requires a screen lock). The app opts in to trusting user-installed CAs, so it is honored in both the connection check and the WebView.
- **iOS:** No app-specific step. Install the CA profile, then enable full trust under _Settings → General → About → Certificate Trust Settings_.

## Development

Ensure that you've Node.js and NPM installed. Then install the dependencies:

```bash
npm install
```

Follow the expo instructions to run local simulators for [iOS](https://docs.expo.dev/workflow/ios-simulator/) and [Android](https://docs.expo.dev/workflow/android-studio-emulator/).

Start dev mode to get into an interactive development environment.

```bash
npm run start
```

Or start iOS or Android simulator directly.

```bash
npm run ios
npm run android
```

You can test basic auth locally by with a [caddy server](https://caddyserver.com):

```bash
caddy run
```

It will open a server on http://localhost:7080 with `admin:secret` as basic auth credentials and forward requests to your local evcc instance 7070.

## Build Android APK without EAS

This is how F-Droid builds the APK:

```bash
sed -i '/^\s*\[$/{ N; /\n\s*"expo-camera"/{ :loop; N; /\],$/!b loop; d } }' app.config.ts
touch fdroid-build
npm remove expo-camera
npx expo prebuild --platform android --clean
cd android/app
sed -i -e '/signingConfig /d' build.gradle
./../gradlew :app:assembleRelease
```

## Testing

If you have never tested the app locally on your computer before, follow the instructions below and make sure that `evcc` runs and the app tests successfully. If you encounter any errors, feel free to create an issue.

Once you have successfully tested the app, from now on it will be sufficient to ensure `evcc` runs and simply execute the `npm run test:XXX` command.

### Prerequisites:

#### 1. Install and start `evcc`:

See general [installation instructions](https://docs.evcc.io/docs/installation).

Start evcc in demo mode:

```bash
evcc --demo
```

This will run evcc on port 7070.

#### 2. Install and start `caddy`:

See [installation instructions](https://caddyserver.com/docs/install).

Start caddy:

```bash
caddy run
```

This will run caddy on port 7080.

### Testing Android app _(available on Linux, macOS and Windows)_

#### Create build-type file

For Android-Detox testing the detox scripts (see `./scripts/detox`) have to run.
To do this, you need to create a file called `android-detox-build`:

```
touch android-detox-build
```

#### Emulator (slower):

1. Ensure you have installed [Android Studio](https://developer.android.com/studio).
2. Create a virtual device:

   **ARM 64 systems (Apple Silicon Macs)**

   ```bash
   avdmanager create avd -n test -k "system-images;android-36;google_apis_playstore;arm64-v8a" -d "medium_phone"
   ```

   **x86_64 systems (Linux, Windows, Intel Macs and other):**

   ```bash
   avdmanager create avd -n test -k "system-images;android-36;google_apis_playstore;x86_64" -d "medium_phone"
   ```

3. Prebuild the app:
   ```bash
   npx expo prebuild --platform android
   ```
4. Build and test the app:
   ```bash
   npm run test:android:emulator
   ```

#### Attached device (faster):

1. [Enable Developer options](https://developer.android.com/studio/debug/dev-options#enable) on your device.
2. [Enable debugging](https://developer.android.com/studio/debug/dev-options#Enable-debugging) on your device and ensure you have connected your device to your computer.
3. Prebuild the app:
   ```bash
   npx expo prebuild --platform android
   ```
4. Build and test the app:
   ```bash
   npm run test:android:attached
   ```

### Testing iOS app _(only available on macOS)_

#### Emulator:

1. [Set up Xcode and Watchman](https://docs.expo.dev/get-started/set-up-your-environment/?platform=ios&device=simulated&mode=development-build&buildEnv=local)
2. Install `applesimutils`
   ```bash
   brew tap wix/brew
   brew install applesimutils
   ```
3. Prebuild the app:
   ```bash
   npx expo prebuild --platform ios
   ```
4. Build and test the app:
   ```bash
   npm run test:ios
   ```

### Troubleshooting

If the Android emulator misbehaves (e.g. builds install but the app won't launch), its state may be corrupted. Wipe it and start fresh (`-list-avds` shows your device names):

```bash
$ANDROID_HOME/emulator/emulator -avd test -wipe-data
```

If that doesn't help, delete the virtual device and recreate it (see above).

## White-label builds

The app reads `EVCC_APP_CUSTOM_*` variables when Expo resolves its build configuration. Unset variables use the evcc defaults. The overrides affect the native app, not the evcc web UI served by your instance.

1. Use the Node version in `.node-version` and install dependencies with `npm ci`.
2. Put your artwork and fonts in `custom-assets/`. Copy [`white_label.sh`](./white_label.sh) and adjust the example values. Asset paths are relative to the app repository root.
3. From that root, source your profile in Bash before running Expo. Keep the same variables set for prebuild and bundling.

   ```bash
   source ./white_label.sh
   npx expo config --type public --json
   npx expo prebuild --platform android --clean
   npx expo run:android
   ```

The example covers the app name and platform identifiers, Android launcher icons, web favicon, onboarding SVG, splash images and backgrounds, and light/dark primary colors. Use `#RRGGBB` for colors. Button labels stay white in light mode and dark navy (`#010322`) in dark mode. Choose a light-mode primary dark enough for white text and a dark-mode primary light enough for dark text. For custom native fonts, set `EVCC_APP_CUSTOM_FONT_BOLD` and `EVCC_APP_CUSTOM_FONT_MEDIUM` to static TTF files whose PostScript names match their filenames without `.ttf`. Clean prebuild regenerates the selected native project; use a separate checkout if you have local native changes.

The onboarding SVG is rendered at 88 x 88 px inside the circle. Shapes without their own `fill` are tinted with the theme color; shapes with an explicit `fill` retain it.

Set `EVCC_APP_CUSTOM_SPLASH_IMAGE_WIDTH` to a positive integer to scale the splash image on Android and iOS in both light and dark mode (Expo defaults to 100). Transparent margins are included in this width. Keep the visible artwork inside Android's circular splash safe area to avoid clipping wide logos.

For distribution, choose your own bundle/package identifiers and signing credentials. Set `EVCC_APP_CUSTOM_EXPO_SLUG`, `EVCC_APP_CUSTOM_EXPO_OWNER`, and `EVCC_APP_CUSTOM_EAS_PROJECT_ID` to the slug, account or organization, and ID of your own EAS project. Keep the same values in your EAS build profile so the cloud builder receives them as well. Use `EVCC_APP_CUSTOM_IOS_ICON` for the iOS icon and `EVCC_APP_CUSTOM_IOS_APP_GROUP` for the App Group shared by the iOS app and widget. The URL scheme remains `evcc`. See [Maschga/app-publisher](https://github.com/Maschga/app-publisher) for an example of keeping branding assets and an Android EAS Build workflow in a separate repository.

### Testing white-label configuration

Run the commands from the repository root in a fresh Bash shell without existing `EVCC_APP_CUSTOM_*` exports. The check verifies the resolved Expo configuration against the evcc defaults and then against the example profile. The profile swaps the bundled font files to exercise both font overrides without adding example fonts. The check does not build or launch the app.

```bash
npm ci
export EXPO_NO_DOTENV=1
npx tsx e2e/check-white-label-config.mts defaults
source ./white_label.sh
npx tsx e2e/check-white-label-config.mts branded
```

## Translation

We use [Weblate](https://hosted.weblate.org/projects/evcc/app/) to manage our translations.

[![Translation status](https://hosted.weblate.org/widget/evcc/app/287x66-white.png)](https://hosted.weblate.org/engage/evcc/)
