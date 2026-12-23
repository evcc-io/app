import assert from "node:assert/strict";
import { test } from "node:test";
import { formatLogExport } from "../utils/formatLogExport";

const legacy = "2026-01-01T11:00:00.000Z Server discovery started";
const logs = "2026-01-01 UTC · Session 42\n12:00:00.000   App started\n";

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
    "io.evcc.android 1.7.2 (build 54)\nandroid 15 · phone (Pixel 8) · 393 × 852 dp @ 2.75x",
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
    "com.example.ios 2.0.0 (build 7.1)\nios 18.4 · tablet · 1024 × 768 pt @ 2x",
  ],
] as const) {
  test(`includes ${device.platform} app and device details before the log entries`, () => {
    const raw = `${legacy}
2026-01-01T11:00:01.000Z Login failed password=example

${logs}12:00:01.000   Download failed Cookie=example
`;
    assert.equal(
      formatLogExport(config, device, raw),
      `${expected}\n\n${legacy}\n\n${logs}`,
    );
  });
}
