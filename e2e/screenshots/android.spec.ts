import "detox";
import { copyFile, mkdir } from "node:fs/promises";
import { launchWithDeepLink, tapAfterWaitFor, waitForWebview } from "../helper";

async function saveScreenshot(name: string) {
  const screenshot = await device.takeScreenshot(name);
  const directory = "e2e/artifacts/screenshots/raw";

  await mkdir(directory, { recursive: true });
  await copyFile(screenshot, `${directory}/${name}.png`);
}

it("captures the evcc onboarding screen for Google Play", async () => {
  await device.launchApp({ resetAppState: true });
  await waitFor(element(by.id("serverScreenTitle")))
    .toBeVisible()
    .withTimeout(15000);

  await saveScreenshot("onboarding");
});

it("captures the demo dashboard for Google Play", async () => {
  // End in #/ so the add-server form doesn't append a slash to the lang parameter
  const demoUrl = encodeURIComponent(
    "https://demo.evcc.io/?theme=dark&lang=de#/",
  );
  await launchWithDeepLink(`evcc://server?url=${demoUrl}&title=Demo`);
  await tapAfterWaitFor(element(by.id("serverFormCheckAndSave")));
  await waitForWebview();

  await device.openURL({ url: "evcc://loadpoint?lp=2" });
  await waitForWebview();

  await saveScreenshot("demo-solar");
});
