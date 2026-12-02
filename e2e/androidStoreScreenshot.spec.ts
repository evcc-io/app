import "detox";
import { copyFile, mkdir } from "node:fs/promises";

it("captures the evcc onboarding screen for Google Play", async () => {
  await device.launchApp({ resetAppState: true });
  await waitFor(element(by.id("serverScreenTitle")))
    .toBeVisible()
    .withTimeout(15000);

  const screenshot = await device.takeScreenshot("onboarding");
  const directory = "e2e/artifacts/screenshots/raw";

  await mkdir(directory, { recursive: true });
  await copyFile(screenshot, `${directory}/onboarding.png`);
});
