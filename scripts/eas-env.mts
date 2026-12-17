import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { dirname, relative } from "node:path";

const [profile = "development", config = "eas.json"] = process.argv.slice(2);
const { build } = JSON.parse(readFileSync(config, "utf8"));
const env: Record<string, string> = build[profile].env ?? {};

const { GITHUB_ENV, SHELL } = process.env;

function exportGitHubEnv(file: string) {
  const root = relative(".", dirname(config)).replaceAll("\\", "/") || ".";

  const lines = Object.entries(env)
    .filter(([name]) => /^EVCC_APP_CUSTOM_[A-Z0-9_]+$/.test(name))
    .map(([name, value]) => {
      if (/[\r\n\0]/.test(value)) {
        throw new Error(`${name} must be a single-line string`);
      }

      const resolved = value.startsWith("../custom-assets/")
        ? `${root}/${value.slice(3)}`
        : value;

      return `${name}=${resolved}\n`;
    });

  appendFileSync(file, lines.join(""));
}

function openShell() {
  const shell = SHELL || (process.platform === "win32" ? "cmd.exe" : "bash");

  const result = spawnSync(shell, {
    env: { ...process.env, ...env },
    stdio: "inherit",
  });

  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

if (GITHUB_ENV) {
  exportGitHubEnv(GITHUB_ENV);
} else {
  openShell();
}
