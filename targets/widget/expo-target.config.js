/** @type {import('@bacons/apple-targets').Config} */
module.exports = {
  type: "widget",
  name: "evccwidget",
  // Widget extension can require a newer OS than the host app (16.4):
  // AppIntentConfiguration + containerBackground need iOS 17.
  deploymentTarget: "17.0",
  frameworks: ["SwiftUI", "WidgetKit", "Charts", "AppIntents"],
  // Inherit the main app's App Group via @bacons/apple-targets
  entitlements: {},
};
