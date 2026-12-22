import "detox";
import {
  byWebCss,
  expectSharedFile,
  waitForWebview,
  launchWithDeepLink,
} from "./helper";

/**
 * evcc core emits `{type: "download", url, headers}` over the message bridge
 * when the user triggers an export; the app downloads natively, attaching
 * the webview's cookies and basic auth. Dispatch the event directly so the
 * test exercises the contract without depending on evcc's web UI. Read the
 * downloaded copy instead of opening the native share sheet.
 */
const SESSIONS_CSV = "/api/sessions?format=csv&lang=en";
const SESSION_CONTENTS = /^\uFEFF?Created,Finished,Charging point,[\s\S]+$/;

function triggerWebviewDownload(path: string) {
  const pathJson = JSON.stringify(path);
  return byWebCss("body").runScript(`() => {
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: "download",
      url: new URL(${pathJson}, window.location.href).toString(),
    }));
  }`);
}

describe("Download file", () => {
  it("downloads a file triggered from the webview", async () => {
    await launchWithDeepLink("evcc://server?url=localhost:7070&title=Local");
    await element(by.id("serverFormCheckAndSave")).tap();
    await waitForWebview();

    await expectSharedFile(() => triggerWebviewDownload(SESSIONS_CSV), {
      text: SESSION_CONTENTS,
    });
  });

  it("downloads a file from a server protected with basic auth", async () => {
    // localhost:7080 is the Caddy basic-auth reverse proxy (admin/secret).
    // Completes only if the stored credentials were attached to the request.
    await launchWithDeepLink(
      "evcc://server?url=http://localhost:7080&title=siteTitle&username=admin&password=secret",
    );
    await element(by.id("serverFormCheckAndSave")).tap();
    await waitForWebview();

    await expectSharedFile(() => triggerWebviewDownload(SESSIONS_CSV), {
      text: SESSION_CONTENTS,
    });
  });

  it("downloads a file protected by an HttpOnly cookie", async () => {
    // localhost:7081 reverse-proxies evcc and sets `testauth=letmein` as an
    // HttpOnly cookie the webview picks up on first load. /cookietest/file.csv
    // 401s without it — proof the cookie was extracted from the webview's
    // cookie store and attached to the native download.
    await launchWithDeepLink(
      "evcc://server?url=http://localhost:7081&title=Local%20Cookie",
    );
    await element(by.id("serverFormCheckAndSave")).tap();
    await waitForWebview();

    await expectSharedFile(
      () => triggerWebviewDownload("/cookietest/file.csv"),
      {
        name: "file.csv",
        text: /^cookie,present\s+testauth,letmein\s*$/,
      },
    );
  });
});
