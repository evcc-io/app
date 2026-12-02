import "detox";

it("applies the requested color scheme to native onboarding", async () => {
  await device.launchApp({
    resetAppState: true,
    launchArgs: { testDarkMode: false },
  });
  await waitFor(element(by.id("onboarding-light")))
    .toBeVisible()
    .withTimeout(15000);

  await device.launchApp({
    newInstance: true,
    launchArgs: { testDarkMode: true },
  });
  await waitFor(element(by.id("onboarding-dark")))
    .toBeVisible()
    .withTimeout(15000);
});
