/** @type {import('@bacons/apple-targets').Config} */
module.exports = {
  type: "watch",
  name: "evccwatch",
  displayName: "evcc",
  bundleIdentifier: ".watchkitapp",
  icon: "../../assets/icon-light.png",
  // watchOS 26: complications are configured in the watch face editor.
  deploymentTarget: "26.0",
  frameworks: ["SwiftUI", "WatchConnectivity", "WidgetKit"],
  // Also used as keychain access group, shared with the complication.
  entitlements: {
    "com.apple.security.application-groups": ["group.io.evcc.app"],
  },
};
