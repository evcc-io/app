import type { Config } from "@jest/types";

const baseConfig: Config.InitialOptions = require("../jest.config.ts");

module.exports = {
  ...baseConfig,
  rootDir: "../..",
  testMatch: ["<rootDir>/e2e/screenshots/android.spec.ts"],
} satisfies Config.InitialOptions;
