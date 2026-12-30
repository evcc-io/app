import "detox";
import { execFileSync } from "child_process";
import { expect } from "detox";
import { NativeElement } from "detox/detox";

const TIMEOUT = 20000; // twenty seconds

export async function expectSharedFile(
  trigger: () => Promise<unknown>,
  expected: { text: string | RegExp; name?: string | RegExp },
) {
  const contents = element(by.id("sharedFileContents"));
  await expect(contents).not.toExist();

  await trigger();

  await waitFor(contents).toHaveText(expected.text).withTimeout(TIMEOUT);
  if (expected.name !== undefined) {
    await expect(element(by.id("sharedFileName"))).toHaveText(expected.name);
  }
}

/**
 * Detox marks the WebView as ready before its content has fully loaded.
 * This method compensates for that timing issue by ensuring the inner
 * WebView element is actually available before the test continues.
 */
export async function waitForWebview() {
  const dataTestID = "header";
  const app = byWebDataTestId(dataTestID);
  const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
  const start = Date.now();

  while (Date.now() - start < TIMEOUT) {
    try {
      await expect(app).toExist();
      return;
    } catch {
      await sleep(100);
    }
  }

  throw new Error(`WebView element with data-testid ${dataTestID} didn't load`);
}

export function byWebDataTestId(dataTestID: string) {
  return web.element(by.web.cssSelector(`[data-testid=${dataTestID}]`));
}

export function byWebCss(selector: string) {
  return web.element(by.web.cssSelector(selector));
}

/**
 * Some data (such as the list of saved servers) is not immediately passed to the components,
 * but with a short delay. This method handles that delay.
 */
export async function tapAfterWaitFor(element: NativeElement) {
  await waitFor(element).toExist().withTimeout(TIMEOUT);
  await retry(() => element.tap());
}

async function retry(action: () => Promise<unknown>) {
  const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
  const start = Date.now();
  let lastError: unknown;
  while (Date.now() - start < TIMEOUT) {
    try {
      await action();
      return;
    } catch (e) {
      lastError = e;
      await sleep(200);
    }
  }
  throw lastError;
}

/**
 * Detox web matchers do not support `toBeVisible`; tapping a web element may fail
 * with "view not hittable" while the WebView is still laying out. Retries the tap
 * until it succeeds or the timeout is reached.
 */
export async function tapWebAfterWaitFor(
  el: ReturnType<typeof byWebDataTestId>,
) {
  await retry(() => el.tap());
}

/**
 * Opens the "more" menu of the web UI. Clicks by script, because the web tab is
 * hidden if the app draws the tab bar.
 */
export async function openMoreMenu() {
  await retry(() =>
    byWebDataTestId("tab-more").runScript("(el) => el.click()"),
  );
}

/**
 * Opens a deep link in the running app. On iOS the URL goes through the OS:
 * Detox hands URLs to the app delegate, which the UIScene lifecycle bypasses.
 */
export async function openDeepLink(url: string) {
  if (device.getPlatform() !== "ios") return device.openURL({ url });
  execFileSync("xcrun", ["simctl", "openurl", device.id, url]);
  // fails when the simulator already remembers the confirmation
  const open = system.element(by.system.label("Open"));
  if (!openConfirmed) await open.tap().catch(() => {});
  openConfirmed = true;
}

// iOS asks once per simulator before opening links sent from outside
let openConfirmed = false;

/** Fresh launch that opens a deep link. */
export async function launchWithDeepLink(url: string) {
  if (device.getPlatform() === "ios") {
    await device.launchApp({ resetAppState: true });
    await openDeepLink(url);
  } else {
    await device.launchApp({ url, resetAppState: true });
  }
}
