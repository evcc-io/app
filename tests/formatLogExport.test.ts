import assert from "node:assert/strict";
import { test } from "node:test";
import { formatLogExport } from "../utils/formatLogExport";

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
    assert.equal(
      formatLogExport(config, device, logs),
      `${expected}\n\n${logs}`,
    );
  });
}

const device = {
  platform: "android",
  osVersion: null,
  type: "phone",
  model: null,
  screen: { width: 360, height: 800, scale: 2 },
};

test("keeps older and current entries and filters credentials in both", () => {
  const raw = [
    "2026-01-01T11:00:00.000Z Server discovery started",
    "2026-01-01T11:00:01.000Z [41] App started",
    "2026-01-01T11:00:02.000Z Widget sync failed password=abc123",
    "11:59:59.000   Cache: restored entries=3 source=memory hit=true",
    "11:59:59.001   Cache: password=abc123",
    "",
    "2026-01-01 UTC · Session 42",
    "12:00:00.000   WebView download #1 started auth=false hasCookie=true",
    "12:00:00.001   WebView download #1 started auth=custom hasCookie=present",
    "12:00:00.002   Widget sync failed Cookie=abc123",
    "12:00:00.003   WebView #1 loading https://user:abc123@site.local/path?a=1#tab",
    "12:00:00.004   WebView #1 loading evcc://loadpoint?lp=2#now",
    "12:00:00.005   Verifying https://site.local?token=abc123 (#1, create)",
    "12:00:00.006   mDNS scan #1 found https://[2001:db8::1] (192.168.1.17, fe80::1%wlan0)",
    "12:00:00.007 ! Network WIFI connected=false webViewOnline=false",
    "",
  ].join("\n");
  assert.equal(
    formatLogExport(null, device, raw).split("\n").slice(3).join("\n"),
    [
      "2026-01-01T11:00:00.000Z Server discovery started",
      "2026-01-01T11:00:01.000Z [41] App started",
      "11:59:59.000   Cache: restored entries=3 source=memory hit=true",
      "",
      "2026-01-01 UTC · Session 42",
      "12:00:00.000   WebView download #1 started auth=false hasCookie=true",
      "12:00:00.001   WebView download #1 started auth=custom hasCookie=present",
      "12:00:00.003   WebView #1 loading https://user:abc123@site.local/path?a=1#tab",
      "12:00:00.004   WebView #1 loading evcc://loadpoint?lp=2#now",
      "12:00:00.006   mDNS scan #1 found https://[2001:db8::1] (192.168.1.17, fe80::1%wlan0)",
      "12:00:00.007 ! Network WIFI connected=false webViewOnline=false",
      "",
    ].join("\n"),
  );
});
