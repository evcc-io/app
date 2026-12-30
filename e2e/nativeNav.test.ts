import "detox";
import http from "http";
import { expect } from "detox";
import {
  byWebDataTestId,
  launchWithDeepLink,
  tapAfterWaitFor,
  waitForWebview,
} from "./helper";

// Stands in for the web UI, so the test doesn't depend on the evcc version
const PORT = 7083;
const page = (script: string) => `<!doctype html>
<meta name="viewport" content="width=device-width, viewport-fit=cover">
<!-- evcc-app-compatible -->
<div style="padding: 6rem 1rem">
  <h1 data-testid="header">evcc</h1>
  <p data-testid="active"></p>
  <p data-testid="edge">none</p>
</div>
<script>
  const show = (id, text) => (document.querySelector("[data-testid=" + id + "]").textContent = text);
  const post = (data) => window.ReactNativeWebView.postMessage(JSON.stringify(data));
  post({ type: "online" });
  ${script}
</script>`;

const navScript = `
  const icon = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const items = ["Charge", "Energy", "Locked", "Service", "More"].map((id) => ({ id, label: id, icon, action: id === "More" }));
  const nav = (active) => {
    show("active", active);
    if ((window.evccAppCapabilities || []).includes("nav")) {
      post({ type: "nav", visible: true, blocked: false, dark: false, active, items });
    }
  };
  window.addEventListener("message", ({ data }) => {
    const { type, id, edge } = JSON.parse(data);
    if (type === "navShown") show("edge", edge ? "native" : "none");
    if (type !== "navPress") return;
    if (id === "Service") location.href = "/ext/";
    else nav(id === "Locked" ? "Charge" : id);
  });
  nav("Charge");`;

// another service, returns to the web UI once the test says so
const extScript = `fetch("/back").then(() => (location.href = "/"));`;
let goBack = () => {};

const mock = http.createServer((req, res) => {
  if (req.url === "/back") {
    goBack = () => res.end();
    return;
  }
  res.setHeader("Content-Type", "text/html");
  res.end(page(req.url === "/ext/" ? extScript : navScript));
});

const tabMatcher = (label: string) =>
  by.label(label).and(by.type("_UITabButton"));
const tab = (label: string) => element(tabMatcher(label)).atIndex(0);
const activeTab = (label: string) =>
  element(tabMatcher(label).and(by.traits(["selected"]))).atIndex(0);

describe("Native navigation", () => {
  beforeAll(() => new Promise<void>((res) => mock.listen(PORT, () => res())));
  afterAll(() => {
    mock.closeAllConnections(); // lets jest exit
    mock.close();
  });

  beforeEach(async () => {
    await launchWithDeepLink(`evcc://server?url=localhost:${PORT}&title=Mock`);
    await tapAfterWaitFor(element(by.id("serverFormCheckAndSave")));
  });

  it("draws the tabs of the web UI on iOS only", async () => {
    await waitForWebview();
    if (device.getPlatform() !== "ios") {
      await expect(byWebDataTestId("edge")).toHaveText("none");
      return;
    }
    await waitFor(tab("Energy")).toBeVisible().withTimeout(10000);
    await expect(byWebDataTestId("edge")).toHaveText("native");
    await tab("Energy").tap();
    await expect(byWebDataTestId("active")).toHaveText("Energy");
    await expect(activeTab("Energy")).toExist();
  });

  it("reverts a tab the web UI refuses", async () => {
    if (device.getPlatform() !== "ios") return;
    await waitFor(tab("Locked")).toBeVisible().withTimeout(10000);
    await tab("Locked").tap();
    await waitFor(activeTab("Charge")).toExist().withTimeout(5000);
    await expect(activeTab("Locked")).not.toExist();
  });

  // Detox answers web matchers again on every later page load, so none in here
  it("drops the tabs on pages without navigation", async () => {
    if (device.getPlatform() !== "ios") return;
    await waitFor(tab("Service")).toBeVisible().withTimeout(10000);
    await tab("Service").tap();
    await waitFor(tab("Service")).not.toExist().withTimeout(10000);
    goBack();
    await waitFor(tab("Service")).toBeVisible().withTimeout(10000);
  });
});
