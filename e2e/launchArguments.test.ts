import "detox";
import { waitForWebview } from "./helper";

const TIMEOUT = 15000;

it("migrates the legacy single server config", async () => {
  await device.launchApp({
    resetAppState: true,
    launchArgs: { testLegacyServerConfig: true },
  });

  await waitForWebview();
});

it.each([
  [false, "onboarding-light"],
  [true, "onboarding-dark"],
])(
  "applies testDarkMode=%s to native onboarding",
  async (testDarkMode, testID) => {
    await device.launchApp({
      resetAppState: true,
      launchArgs: { testDarkMode },
    });
    await waitFor(element(by.id(testID)))
      .toBeVisible()
      .withTimeout(TIMEOUT);
  },
);

it.each([
  ["en", "Welcome"],
  ["de", "Willkommen"],
])("uses testLanguage=%s on native onboarding", async (testLanguage, title) => {
  await device.launchApp({ resetAppState: true, launchArgs: { testLanguage } });

  await waitFor(element(by.id("serverScreenTitle")))
    .toHaveText(title)
    .withTimeout(TIMEOUT);
});

it.each([
  [false, "status-bar-visible"],
  [true, "status-bar-hidden"],
])("applies testHideStatusBar=%s", async (testHideStatusBar, testID) => {
  await device.launchApp({
    resetAppState: true,
    launchArgs: { testHideStatusBar },
  });

  await waitFor(element(by.id(testID)))
    .toExist()
    .withTimeout(TIMEOUT);
});
