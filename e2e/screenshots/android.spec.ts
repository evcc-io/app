import "detox";
import { copyFile, mkdir } from "node:fs/promises";
import {
  byWebCss,
  launchWithDeepLink,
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
  await device.launchApp({ resetAppState: true });
  await useTabletOrientation();
  await waitFor(element(by.id("serverScreenTitle")))
    .toBeVisible()
    .withTimeout(15000);

  await saveScreenshot("onboarding");
});

async function openDemoLoadpoint(theme: "light" | "dark", loadpoint: number) {
  // End in #/ so the add-server form doesn't append a slash to the lang parameter
  const demoUrl = encodeURIComponent(
    `https://demo.evcc.io/?theme=${theme}&lang=de#/`,
  );
  await launchWithDeepLink(`evcc://server?url=${demoUrl}&title=Demo`);
  await useTabletOrientation();
  await tapAfterWaitFor(element(by.id("serverFormCheckAndSave")));
  await waitForWebview();

  await device.openURL({ url: `evcc://loadpoint?lp=${loadpoint}` });
  await waitForWebview();
}

it("captures the demo dashboard for Google Play", async () => {
  await openDemoLoadpoint("dark", 2);
  await saveScreenshot("demo-solar");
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
