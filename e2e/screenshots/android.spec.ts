import "detox";
import { copyFile, mkdir } from "node:fs/promises";
import {
  byWebCss,
  tapAfterWaitFor,
  tapWebAfterWaitFor,
  waitForWebview,
} from "../helper";

const SCREENSHOT_SERVER_URL = process.env["SCREENSHOT_SERVER_URL"];

async function useTabletOrientation() {
  if (process.env["SCREENSHOT_LANDSCAPE"] === "true") {
    await device.setOrientation("landscape");
  }
}

async function saveScreenshot(screenshotLanguage: string, name: string) {
  const screenshot = await device.takeScreenshot(name);
  const directory = `e2e/artifacts/screenshots/raw/${screenshotLanguage}`;

  await mkdir(directory, { recursive: true });
  await copyFile(screenshot, `${directory}/${name}.png`);
}

describe.each(["de", "en"])(
  "Google Play screenshots (%s)",
  (screenshotLanguage) => {
    it("captures the evcc onboarding screen for Google Play", async () => {
      await device.launchApp({
        resetAppState: true,
        launchArgs: { testDarkMode: false, testLanguage: screenshotLanguage },
      });
      await useTabletOrientation();
      await waitFor(element(by.id("serverScreenTitle")))
        .toHaveText(screenshotLanguage === "en" ? "Welcome" : "Willkommen")
        .withTimeout(15000);

      await saveScreenshot(screenshotLanguage, "onboarding");
    });

    async function openDemo(theme: "light" | "dark", route = "/") {
      // Keep the trailing slash in the fragment so the add-server form leaves the query intact
      const server = SCREENSHOT_SERVER_URL ?? "https://demo.evcc.io/";
      const url = `${server}?theme=${theme}&lang=${screenshotLanguage}#${route}`;
      await device.launchApp({
        url: `evcc://server?url=${encodeURIComponent(url)}&title=Demo`,
        resetAppState: true,
        launchArgs: {
          testDarkMode: theme === "dark",
          testLanguage: screenshotLanguage,
        },
      });
      await useTabletOrientation();
      await tapAfterWaitFor(element(by.id("serverFormCheckAndSave")));
      await waitForWebview(
        `html[lang="${screenshotLanguage}"] [data-testid=header]`,
      );
    }

    async function openDemoLoadpoint(
      theme: "light" | "dark",
      loadpoint: number,
    ) {
      await openDemo(theme);
      await device.openURL({ url: `evcc://loadpoint?lp=${loadpoint}` });
      await waitForWebview();
    }

    it("captures the demo loadpoints for Google Play", async () => {
      await openDemoLoadpoint("dark", 2);
      await saveScreenshot(screenshotLanguage, "demo-loadpoints");
    });

    it("captures the demo charging plan for Google Play", async () => {
      await openDemoLoadpoint("light", 1);
      await tapWebAfterWaitFor(
        byWebCss(
          ".loadpoint:not(.loadpoint-unselected) [data-testid=charging-plan-button]",
        ),
      );

      const modal = "[data-testid=charging-plan-modal].show";
      await waitForWebview(`${modal} [data-testid=tariff-slot].active`);
      await byWebCss(modal).runScript(
        "(el) => el.scrollTo({ top: el.scrollHeight, behavior: 'instant' })",
      );

      await saveScreenshot(screenshotLanguage, "demo-plan");
    });

    it("captures the demo forecast page for Google Play", async () => {
      await openDemo("dark");
      await tapWebAfterWaitFor(byWebCss('a[href="#/forecast"]'));
      await waitForWebview("main .chart-edge svg");

      await saveScreenshot(screenshotLanguage, "demo-forecast");
    });

    it("captures the demo energy page for Google Play", async () => {
      await openDemo("light");
      await tapWebAfterWaitFor(byWebCss('a[href="#/energy"]'));
      // Re-enable with demo energy history in a stable evcc release
      // await waitForWebview("[data-testid=energy-ring-production]");

      await saveScreenshot(screenshotLanguage, "demo-energy");
    });

    it("captures the demo battery page for Google Play", async () => {
      await openDemo("light");
      await tapWebAfterWaitFor(byWebCss('a[href="#/battery"]'));
      await waitForWebview("[data-testid=battery-status-card]");

      await saveScreenshot(screenshotLanguage, "demo-battery");
    });

    it("captures the charging sessions for Google Play", async () => {
      await openDemo("dark", "/sessions/");
      await waitForWebview("[data-testid=sessions-chart]");

      await saveScreenshot(screenshotLanguage, "demo-sessions");
    });
  },
);
