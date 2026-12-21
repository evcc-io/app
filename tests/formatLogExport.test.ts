import assert from "node:assert/strict";
import { test } from "node:test";
import { formatLogExport } from "../utils/formatLogExport";

const logs = "2026-01-01T12:00:00.000Z App started\n";

for (const [config, device, expected] of [
  [
    {
      version: "1.7.2",
      android: { package: "io.evcc.android", versionCode: 54 },
      ios: { bundleIdentifier: "io.evcc.ios" },
    },
    {
      platform: "android",
      osVersion: "15",
      type: "phone",
      model: "Pixel 8",
      screen: { width: 393, height: 852, scale: 2.75 },
    },
    "App ID: io.evcc.android\nApp version: 1.7.2 (build 54)\nOS: android 15\nDevice: phone (Pixel 8)\nScreen: 393 x 852 dp (2.75x)\n",
  ],
  [
    {
      version: "2.0.0",
      android: { package: "com.example.android" },
      ios: { bundleIdentifier: "com.example.ios", buildNumber: "7.1" },
    },
    {
      platform: "ios",
      osVersion: "18.4",
      type: "tablet",
      model: null,
      screen: { width: 1024, height: 768, scale: 2 },
    },
    "App ID: com.example.ios\nApp version: 2.0.0 (build 7.1)\nOS: ios 18.4\nDevice: tablet\nScreen: 1024 x 768 pt (2x)\n",
  ],
] as const) {
  test(`includes ${device.platform} app and device details before the log entries`, () => {
    assert.equal(formatLogExport(config, device, logs), `${expected}\n${logs}`);
  });
}
