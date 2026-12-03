import "detox";
import { copyFile, mkdir } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import {
  byWebCss,
  launchWithDeepLink,
  tapAfterWaitFor,
  tapWebAfterWaitFor,
  waitForWebview,
} from "../helper";

const SCREENSHOT_SERVER_URL = process.env["SCREENSHOT_SERVER_URL"];
const CHARGING_PLAN_MODAL = "[data-testid=charging-plan-modal].show";
const SCREENSHOT_SETTLE_MS = 1000; // one second

async function useTabletOrientation() {
  if (process.env["SCREENSHOT_LANDSCAPE"] === "true") {
    await device.setOrientation("landscape");
  }
}

async function takeScreenshot(
  screenshotLanguage: string,
  name: string,
  delayMs = SCREENSHOT_SETTLE_MS,
) {
  await delay(delayMs);

  const screenshot = await device.takeScreenshot(name);
  const directory = `e2e/artifacts/screenshots/raw/${screenshotLanguage}`;

  await mkdir(directory, { recursive: true });
  await copyFile(screenshot, `${directory}/${name}.png`);
}

describe.each(["de", "en"])("Store screenshots (%s)", (screenshotLanguage) => {
  it("captures the evcc onboarding screen", async () => {
    await device.launchApp({
      resetAppState: true,
      launchArgs: {
        testDarkMode: false,
        testHideStatusBar: true,
        testLanguage: screenshotLanguage,
      },
    });
    await useTabletOrientation();
    await waitFor(element(by.id("serverScreenTitle")))
      .toHaveText(screenshotLanguage === "en" ? "Welcome" : "Willkommen")
      .withTimeout(15000);

    await takeScreenshot(screenshotLanguage, "onboarding");
  });

  async function openDemo(theme: "light" | "dark", route = "/") {
    // Keep the trailing slash in the fragment so the add-server form leaves the query intact
    const server = SCREENSHOT_SERVER_URL ?? "https://demo.evcc.io/";
    const url = `${server}?theme=${theme}&lang=${screenshotLanguage}#${route}`;
    await launchWithDeepLink(
      `evcc://server?url=${encodeURIComponent(url)}&title=Demo`,
      {
        launchArgs: {
          testDarkMode: theme === "dark",
          testHideStatusBar: true,
          testLanguage: screenshotLanguage,
        },
      },
    );
    await useTabletOrientation();
    await tapAfterWaitFor(element(by.id("serverFormCheckAndSave")));
    await waitForWebview(
      `html[lang="${screenshotLanguage}"] [data-testid=header]`,
    );
  }

  async function openDemoLoadpoint(theme: "light" | "dark", loadpoint: number) {
    await openDemo(theme);
    await device.openURL({ url: `evcc://loadpoint?lp=${loadpoint}` });
    await waitForWebview();
  }

  it("captures the demo loadpoints", async () => {
    await openDemoLoadpoint("dark", 2);
    // Let the loadpoint carousel settle before taking the screenshot
    await takeScreenshot(screenshotLanguage, "demo-loadpoints");
  });

  it("captures the demo charging plan", async () => {
    await openDemoLoadpoint("light", 1);
    await tapWebAfterWaitFor(
      byWebCss(
        ".loadpoint:not(.loadpoint-unselected) [data-testid=charging-plan-button]",
      ),
    );

    await waitForWebview(
      `${CHARGING_PLAN_MODAL} [data-testid=tariff-slot].active`,
    );
    await byWebCss(CHARGING_PLAN_MODAL).runScript(
      "(el) => el.scrollTo({ top: el.scrollHeight, behavior: 'instant' })",
    );

    await takeScreenshot(screenshotLanguage, "demo-plan");
  });

  it("captures the demo forecast page", async () => {
    await openDemo("dark");
    await tapWebAfterWaitFor(byWebCss('a[href="#/forecast"]'));
    await waitForWebview("main .chart-edge svg");

    await takeScreenshot(screenshotLanguage, "demo-forecast");
  });

  it("captures the demo energy page", async () => {
    await openDemo("light");
    await tapWebAfterWaitFor(byWebCss('a[href="#/energy"]'));
    // Re-enable with demo energy history in a stable evcc release
    // await waitForWebview("[data-testid=energy-ring-production]");

    await takeScreenshot(screenshotLanguage, "demo-energy");
  });

  it("captures the demo battery page", async () => {
    await openDemo("light");
    await tapWebAfterWaitFor(byWebCss('a[href="#/battery"]'));
    await waitForWebview("[data-testid=battery-status-card]");

    await takeScreenshot(screenshotLanguage, "demo-battery");
  });

  it("captures the charging sessions", async () => {
    await openDemo("dark", "/sessions/");
    await waitForWebview("[data-testid=sessions-chart]");

    await takeScreenshot(screenshotLanguage, "demo-sessions");
  });
});
