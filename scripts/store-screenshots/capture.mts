// Captures the web UI of `evcc --demo` as the app shows it: npm run screenshots:capture
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, type Browser } from "playwright";
import {
  LANGUAGES,
  NAMES,
  NOW,
  PUBLISHER,
  RAW,
  SCREENS,
  SLIDES,
  type Language,
  type Screen,
} from "./slides.mjs";

const EVCC = resolve(process.env["EVCC_BIN"] ?? "../evcc/evcc");
const PORT = 7170;
const URL = `http://127.0.0.1:${PORT}`;
const TIMEZONE = "Europe/Berlin";
const SETTLE_MS = 1500; // charts and transitions

const demoAssets = PUBLISHER && join(PUBLISHER, "custom-assets", "evcc");
const demoConfig = demoAssets && join(demoAssets, "demo.yaml");
const demoDatabase = demoAssets && join(demoAssets, "demo.db");
const customDemo =
  demoConfig && existsSync(demoConfig) ? demoConfig : undefined;
const namesPath = demoAssets && join(demoAssets, "demo-names.json");
const publisherNames: Partial<typeof NAMES> =
  namesPath && existsSync(namesPath)
    ? JSON.parse(readFileSync(namesPath, "utf8"))
    : {};

/** The demo derives everything from the clock, so a fixed time gives the same scenes every run. */
function startDemo(directory: string) {
  assert.equal(process.platform, "darwin", "the clock shift needs macOS");
  const database = join(directory, "demo.db");
  if (demoDatabase && existsSync(demoDatabase)) {
    assert(customDemo, `${demoDatabase} needs a demo.yaml`);
    copyFileSync(demoDatabase, database);
  }
  const args = customDemo
    ? [
        "--config",
        customDemo,
        "--database",
        database,
        "--disable-auth",
        "--disable-onboarding",
      ]
    : ["--demo"];

  const clock = join(directory, "clock.dylib");
  execFileSync("clang", [
    "-dynamiclib",
    "-o",
    clock,
    "scripts/store-screenshots/clock.c",
  ]);
  const offset = Math.round((Date.parse(NOW) - Date.now()) / 1000);
  // spawned directly, system binaries like sh or nohup drop DYLD_*
  return spawn(EVCC, args, {
    cwd: customDemo ? dirname(customDemo) : directory,
    stdio: ["ignore", "inherit", "inherit"],
    env: {
      ...process.env,
      TZ: TIMEZONE,
      EVCC_NETWORK_PORT: String(PORT),
      CLOCK_OFFSET: String(offset),
      DYLD_INSERT_LIBRARIES: clock,
    },
  });
}

/** Repeats a request until it succeeds, evcc adds its API routes step by step. */
async function request(path: string, method = "GET") {
  let error: unknown;
  for (let i = 0; i < 50; i++) {
    try {
      const response = await fetch(`${URL}/api/${path}`, { method });
      if (response.ok) return response;
      error = await response.text();
    } catch (e) {
      error = e;
    }
    await delay(200);
  }
  throw new Error(`${EVCC}: ${path} failed`, { cause: error });
}

async function prepareDemo() {
  const { headers } = await request("state");
  const time = Date.parse(headers.get("date") ?? "");
  assert(Math.abs(time - Date.parse(NOW)) < 120_000, "clock not shifted");

  if (!customDemo) {
    await request("loadpoints/1/limitsoc/80", "POST");
    const departure = new Date(Date.parse(NOW) + 24 * 3600_000);
    departure.setUTCHours(5, 0, 0, 0); // 07:00 in Berlin
    await request(
      `vehicles/db:16/plan/soc/80/${departure.toISOString()}`,
      "POST",
    );
  }
  await delay(15_000); // let the charge power settle
}

function localize(json: string, language: Language) {
  const names = {
    ...(!customDemo && NAMES[language]),
    ...publisherNames[language],
  };
  for (const [from, to] of Object.entries(names)) {
    json = json.replaceAll(JSON.stringify(from), () => JSON.stringify(to));
  }
  // the charging session has just started
  return customDemo
    ? json
    : json.replace(/("loadpoints\.0\.chargedEnergy":)[\d.]+/, "$18460");
}

async function captureAll(
  browser: Browser,
  language: Language,
  screen: Screen,
  theme: "light" | "dark",
) {
  const { size, scale, top, bottom } = SCREENS[screen];
  const context = await browser.newContext({
    baseURL: URL,
    viewport: { width: size[0], height: size[1] },
    deviceScaleFactor: scale,
    isMobile: true,
    hasTouch: true,
    userAgent: "Mozilla/5.0 evcc/screenshot", // "evcc/" switches the UI into app mode
    reducedMotion: "reduce",
    locale: LANGUAGES[language],
    timezoneId: TIMEZONE,
  });
  await context.clock.install({ time: new Date(NOW) });
  await context.addInitScript(
    ([language, theme, top, bottom]) => {
      localStorage.setItem("settings_locale", language);
      localStorage.setItem("settings_theme", theme);
      // same variables as in MainScreen.tsx
      document.addEventListener("DOMContentLoaded", () => {
        const { style } = document.documentElement;
        style.setProperty("--safe-area-inset-top", `${top}px`);
        style.setProperty("--safe-area-inset-bottom", `${bottom}px`);
      });
    },
    [language, theme, top, bottom] as const,
  );
  await context.route("**/api/**", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: localize(await response.text(), language),
    });
  });
  await context.routeWebSocket(/\/ws/, (page) => {
    page
      .connectToServer()
      .onMessage((message) => page.send(localize(String(message), language)));
  });

  for (const slide of SLIDES.filter((s) => s.theme === theme)) {
    const page = await context.newPage();
    await page.goto(`/#${slide.route}`);
    if (slide.click) await page.locator(slide.click).first().click();
    await page.locator(slide.ready).first().waitFor();
    // drop focus and hover states
    await page.mouse.move(0, 0);
    await page.evaluate(() =>
      (document.activeElement as HTMLElement | null)?.blur(),
    );
    if (slide.center) {
      await page
        .locator(slide.center)
        .first()
        .evaluate((el) =>
          el.scrollIntoView({ inline: "center", block: "nearest" }),
        );
    }
    await delay(SETTLE_MS);
    const path = `${RAW}/${language}/${slide.scene}-${screen}.png`;
    await page.screenshot({ path });
    await page.close();
    console.log(path);
  }
  await context.close();
}

const directory = mkdtempSync(join(tmpdir(), "store-screenshots-"));
let demo: ReturnType<typeof startDemo> | undefined;
try {
  demo = startDemo(directory);
  await once(demo, "spawn");
  await prepareDemo();
  await Promise.all(
    (Object.keys(LANGUAGES) as Language[]).map(async (language) => {
      // --lang sets the format of native date and time fields
      const browser = await chromium.launch({
        channel: "chrome",
        args: [`--lang=${language}`],
      });
      for (const screen of Object.keys(SCREENS) as Screen[]) {
        await captureAll(browser, language, screen, "dark");
        await captureAll(browser, language, screen, "light");
      }
      await browser.close();
    }),
  );
} finally {
  if (demo?.pid && demo.exitCode === null && demo.signalCode === null) {
    const exited = once(demo, "exit");
    demo.kill();
    await exited;
  }
  rmSync(directory, { recursive: true, force: true });
}
