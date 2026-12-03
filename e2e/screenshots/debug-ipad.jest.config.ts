import type { Config } from "@jest/types";

const baseConfig: Config.InitialOptions = require("./jest.config.ts");

module.exports = {
  ...baseConfig,
  testMatch: ["<rootDir>/e2e/screenshots/debug-ipad.spec.ts"],
} satisfies Config.InitialOptions;
