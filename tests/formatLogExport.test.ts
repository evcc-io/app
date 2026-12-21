import assert from "node:assert/strict";
import { test } from "node:test";
import { formatLogExport } from "../utils/formatLogExport";

const logs = "2026-01-01T12:00:00.000Z App started\n";

for (const [platform, config, id] of [
  [
    "android",
    {
      name: "evcc",
      android: { package: "io.evcc.android" },
      ios: { bundleIdentifier: "io.evcc.ios" },
    },
    "io.evcc.android",
  ],
  [
    "ios",
    {
      name: "Example Charging",
      android: { package: "com.example.android" },
      ios: { bundleIdentifier: "com.example.ios" },
    },
    "com.example.ios",
  ],
] as const) {
  test(`includes the ${platform} build identity before the log entries`, () => {
    assert.equal(
      formatLogExport(config, platform, logs),
      `App: ${config.name}\nApp ID: ${id}\n\n${logs}`,
    );
  });
}
