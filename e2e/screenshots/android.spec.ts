import "detox";
import { copyFile, mkdir } from "node:fs/promises";
import {
  byWebCss,
  tapAfterWaitFor,
  tapWebAfterWaitFor,
  waitForWebview,
} from "../helper";

async function useTabletOrientation() {
  if (process.env["SCREENSHOT_LANDSCAPE"] === "true") {
    await device.setOrientation("landscape");
  }
}

async function saveScreenshot(name: string) {
  const screenshot = await device.takeScreenshot(name);
  const directory = "e2e/artifacts/screenshots/raw";

  await mkdir(directory, { recursive: true });
  await copyFile(screenshot, `${directory}/${name}.png`);
}

it("captures the evcc onboarding screen for Google Play", async () => {
  await device.launchApp({
    resetAppState: true,
    launchArgs: { testDarkMode: false },
  });
  await useTabletOrientation();
  await waitFor(element(by.id("serverScreenTitle")))
    .toBeVisible()
    .withTimeout(15000);

  await saveScreenshot("onboarding");
});

const screenshotServer = process.env["SCREENSHOT_SERVER_URL"];

async function openDemo(theme: "light" | "dark", route = "/") {
  // Keep the trailing slash in the fragment so the add-server form leaves the query intact
  const server = screenshotServer ?? "https://demo.evcc.io/";
  const url = `${server}?theme=${theme}&lang=de#${route}`;
  await device.launchApp({
    url: `evcc://server?url=${encodeURIComponent(url)}&title=Demo`,
    resetAppState: true,
    launchArgs: { testDarkMode: theme === "dark" },
  });
  await useTabletOrientation();
  await tapAfterWaitFor(element(by.id("serverFormCheckAndSave")));
  await waitForWebview();
}

async function openDemoLoadpoint(theme: "light" | "dark", loadpoint: number) {
  await openDemo(theme);
  await device.openURL({ url: `evcc://loadpoint?lp=${loadpoint}` });
  await waitForWebview();
}

it("captures the demo loadpoints for Google Play", async () => {
  await openDemoLoadpoint("dark", 2);
  await saveScreenshot("demo-loadpoints");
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

  await saveScreenshot("demo-plan");
});

it("captures the demo forecast page for Google Play", async () => {
  await openDemo("dark");
  await tapWebAfterWaitFor(byWebCss("[data-testid=tab-vorhersage]"));
  await waitForWebview("main .chart-edge svg");

  await saveScreenshot("demo-forecast");
});

it("captures the demo energy page for Google Play", async () => {
  await openDemo("light");
  await tapWebAfterWaitFor(byWebCss("[data-testid=tab-energie]"));
  // Re-enable with demo energy history in a stable evcc release
  // await waitForWebview("[data-testid=energy-ring-production]");

  await saveScreenshot("demo-energy");
});

it("captures the demo battery page for Google Play", async () => {
  await openDemo("light");
  await tapWebAfterWaitFor(byWebCss("[data-testid=tab-batterie]"));
  await waitForWebview("[data-testid=battery-status-card]");

  await saveScreenshot("demo-battery");
});

it("captures the charging sessions for Google Play", async () => {
  await openDemo("dark", "/sessions/");
  await waitForWebview("[data-testid=sessions-chart]");

  await saveScreenshot("demo-sessions");
});
