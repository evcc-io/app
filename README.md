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

## Contributing

See the [contributing guide](CONTRIBUTING.md) for local development, builds, tests, and translations.
