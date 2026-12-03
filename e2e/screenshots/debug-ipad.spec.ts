import "detox";
import { execFile } from "node:child_process";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

const DIAGNOSTICS = "e2e/artifacts/debug-ipad";
const exec = promisify(execFile);

async function saveDiagnostic(name: string, collect: () => Promise<string>) {
  try {
    await writeFile(`${DIAGNOSTICS}/${name}`, await collect());
  } catch (error) {
    await writeFile(`${DIAGNOSTICS}/${name}.error.txt`, String(error));
  }
}

it("captures one native iPad onboarding screenshot", async () => {
  const udid = device.id;
  await mkdir(DIAGNOSTICS, { recursive: true });
  await writeFile(`${DIAGNOSTICS}/detox-udid.txt`, `${udid}\n`);
  expect(udid).toBe(process.env["DEBUG_IPAD_UDID"]);

  const idb = async (...args: string[]) =>
    (
      await exec("idb", [...args, "--udid", udid], {
        timeout: 10000,
        maxBuffer: 4 * 1024 * 1024,
      })
    ).stdout;
  await saveDiagnostic("orientation-before.txt", () => idb("rotation"));
  try {
    await device.launchApp({
      resetAppState: true,
      launchArgs: {
        testDarkMode: false,
        testHideStatusBar: true,
        testLanguage: "en",
      },
    });
    if (process.env["DEBUG_IPAD_ROTATION"] === "idb") {
      await idb("rotation", "LANDSCAPE_LEFT");
    } else if (process.env["DEBUG_IPAD_ROTATION"] === "detox") {
      await device.setOrientation("landscape");
    } else {
      throw new Error("Missing iPad diagnostic rotation method");
    }
    await waitFor(element(by.id("serverScreenTitle")))
      .toHaveText("Welcome")
      .withTimeout(15000);
    await delay(1000); // Same settling time as the store screenshot suite
  } finally {
    await saveDiagnostic("capture.txt", async () => {
      const screenshot = await device.takeScreenshot("onboarding");
      await copyFile(screenshot, `${DIAGNOSTICS}/onboarding.png`);
      return "Captured the simulator display with Detox\n";
    });
    await saveDiagnostic("orientation-at-capture.txt", () => idb("rotation"));
    await saveDiagnostic("app-view-hierarchy.xml", () =>
      device.generateViewHierarchyXml(),
    );
    // Includes screen bounds and any app/window frames exposed by accessibility.
    await saveDiagnostic("screen-accessibility.json", () =>
      idb("ui", "describe-all", "--format", "complete", "--json"),
    );
  }
}, 120000);
