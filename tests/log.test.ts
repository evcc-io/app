import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { runInNewContext } from "node:vm";
import { createLog, createProblemLog, errorDetails } from "../utils/log";
import {
  webViewModuleErrorJs,
  webViewPageInfo,
  webViewPageInfoJs,
} from "../utils/webViewDiagnostics";

function createTestFile(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), "evcc-log-"));
  const path = join(directory, "app.log");
  t.after(() => rmSync(directory, { recursive: true, force: true }));

  return {
    get exists() {
      return existsSync(path);
    },
    get size() {
      return statSync(path).size;
    },
    create() {
      writeFileSync(path, "", { flag: "wx" });
    },
    textSync() {
      return readFileSync(path, "utf8");
    },
    writeSync(text: string, { append = false } = {}) {
      writeFileSync(path, text, { flag: append ? "a" : "w" });
    },
  };
}

function readMessages(text: string) {
  assert.ok(text.endsWith("\n"));
  return text
    .split("\n")
    .filter((line) => line && !line.includes(" UTC · Session "))
    .map((line) => line.slice(15));
}

test("writes headings on UTC day and session changes and marks failures", (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: new Date("2026-01-01T23:59:58Z"),
  });
  const file = createTestFile(t);
  const session = Date.now();
  const log = createLog(() => file);
  log("Loaded servers count=2");
  t.mock.timers.tick(1000);
  log("Server verified #3 (HTTP 200 requestedAuth=none in 12 ms)");
  t.mock.timers.tick(1000);
  log("Connection #4 failed (HTTP 502)");
  t.mock.timers.tick(1000);
  createLog(() => file)("App started");

  assert.equal(
    file.textSync(),
    `2026-01-01 UTC · Session ${session}
23:59:58.000   Loaded servers count=2
23:59:59.000   Server verified #3 (HTTP 200 requestedAuth=none in 12 ms)

2026-01-02 UTC · Session ${session}
00:00:00.000 ! Connection #4 failed (HTTP 502)

2026-01-02 UTC · Session ${Date.now()}
00:00:01.000   App started
`,
  );
});

test("keeps punctuation and line breaks in log messages", (t) => {
  const file = createTestFile(t);
  const message = 'evcc @ home\r\n{"port":7070}\u2028local\u2029';
  createLog(() => file)(message);
  assert.ok(file.textSync().endsWith(message + "\n"));
});

test("keeps full URLs and filters credential keywords", (t) => {
  const file = createTestFile(t);
  const log = createLog(() => file);
  log("App started");
  log("Loaded servers count=1");
  log("Connecting to https://user:p%40ss@evcc.example:8443/private?view=1#tab");
  log("WebView #1 loading Bearer secret");
  log("Widget sync failed (password=secret)");
  log("Invalid server QR code evcc://server?password=secret");
  log("Cache: restored 3 entries");
  log("   ");
  assert.deepEqual(readMessages(file.textSync()), [
    "App started",
    "Loaded servers count=1",
    "Connecting to https://user:p%40ss@evcc.example:8443/private?view=1#tab",
    "Cache: restored 3 entries",
  ]);
});

test("keeps IP addresses and rejects credentials in log fields", (t) => {
  const file = createTestFile(t);
  const log = createLog(() => file);
  const messages = [
    "Cache hit=true entries=3 source=memory",
    "Server verified #2 (HTTP 200 requestedAuth=new-scheme in 12 ms)",
    "Server responded requestedAuth=Bearer",
    "WebView failed to load http://evcc.local (net::ERR_CONNECTION_REFUSED -102)",
    "Selected endpoint=http://evcc.local:7070 address=192.168.1.17",
    "Selected endpoint=http://127.0.0.1:7070 address=[::1]:7070",
    "Selected endpoint=https://[2001:db8::1]:8443 address=203.0.113.7:7070",
    "WebView download #1 started auth=false hasCookie=true",
    "WebView download #3 started auth=custom hasCookie=present",
    "WebView opened evcc://loadpoint?lp=2#now",
    "WebView opened https://evcc.local/a//b@example.org?view=1#now",
    "WebView opened mailto:admin@example.org",
    "Invalid URL https://[invalid/path?value=a=b#item",
    "Invalid URL not a URL",
    "endpoint=https://evcc.local/private",
    "endpoint=https://[2001:db8::1]:8443/private",
    "https://evcc.local?key=abc123",
    "WebView download #2 started auth=true hasCookie=false",
    "Server QR code detected auth=false",
    'Server verified #3 (HTTP 200 requestedAuth=Basic realm="Garage, West", Bearer realm="evcc" in 12 ms)',
    "mDNS scan #4 found http://evcc.local (10.0.0.1, fe80::1%wlan0) port=7070 hasInternalUrl=true hasExternalUrl=false",
  ];
  for (const message of messages) log(message);
  for (const field of [
    "cookie=abc123",
    "Authorization=abc123",
    "accessToken=abc123",
    "clientSecret=abc123",
    "Basic abc123",
    "header=Bearer abc123",
    "address=fe80::3%wlan0\npassword=abc123",
    "endpoint=https://evcc.local/private?accessToken=abc123#tab",
    "requestedAuth=basic/secret",
  ]) {
    log(`WebView download #1 started ${field}`);
  }
  assert.deepEqual(readMessages(file.textSync()), messages);
});

test("keeps error codes and full messages including URLs", (t) => {
  const file = createTestFile(t);
  const log = createLog(() => file);
  const error = Object.assign(
    new Error(
      "Could not reach https://admin:p%40ss@[2001:db8::1]:8443/a?b=1#tab",
    ),
    { code: -1202 },
  );
  log(`Failed (${errorDetails(error)})`);
  log(`Failed (${errorDetails(new Error("Login failed password=abc123"))})`);
  assert.deepEqual(readMessages(file.textSync()), [
    "Failed (-1202: Could not reach https://admin:p%40ss@[2001:db8::1]:8443/a?b=1#tab)",
  ]);
  assert.equal(errorDetails({ code: 0 }), "0");
  assert.equal(
    errorDetails({ type: "Storage failure", message: "Disk full" }),
    "Storage failure: Disk full",
  );
  assert.equal(
    errorDetails(new SyntaxError("Invalid JSON")),
    "SyntaxError: Invalid JSON",
  );
  assert.equal(errorDetails("Connection closed"), "Connection closed");
});

test("checkpoints repeated failures and flushes the last attempt before sharing", () => {
  const messages: string[] = [];
  const problems = createProblemLog((message) => messages.push(message));
  const cause = "Connection #1 failed (auth, HTTP 401)";
  for (const attempt of [1, 2, 3]) problems.record(cause, `attempt ${attempt}`);
  assert.equal(messages.length, 2);
  problems.flush();
  problems.reset();
  problems.record(cause, "attempt 1");
  assert.equal(messages.length, 4);
  assert.equal(messages[0].startsWith(cause), true);
  for (const [index, count] of [1, 2, 3, 1].entries()) {
    assert.match(
      messages[index],
      new RegExp(`attempt ${count} count=${count} elapsedMs=\\d+$`),
    );
  }
});

test("passes WebView metadata through the bridge and log unchanged", (t) => {
  const file = createTestFile(t);
  const log = createLog(() => file);
  const version = `preview+${"v".repeat(70)}`;
  const commit = `sha256:${"a".repeat(64)}`;
  runInNewContext(webViewPageInfoJs, {
    window: {
      evcc: { version, commit },
      ReactNativeWebView: {
        postMessage: (message: string) =>
          log(webViewPageInfo(JSON.parse(message))),
      },
    },
    document: { documentElement: { clientWidth: 393.5, clientHeight: 0 } },
  });
  assert.deepEqual(readMessages(file.textSync()), [
    `evcc ${version} (${commit}), viewport 393.5x0`,
  ]);
});

test("passes the full WebView module error through the bridge", () => {
  const message =
    "Failed to load module https://evcc.local/assets/index.js?v=7";
  const messages: string[] = [];
  runInNewContext(webViewModuleErrorJs, {
    window: {
      addEventListener: (
        _: string,
        handler: (event: { payload: Error }) => void,
      ) => handler({ payload: new Error(message) }),
      ReactNativeWebView: {
        postMessage: (data: string) => messages.push(data),
      },
    },
  });
  assert.deepEqual(JSON.parse(messages[0]), {
    type: "appModuleLoadFailed",
    message,
  });
});

test("keeps the full multiline download error", () => {
  const message =
    "Call to function 'FileSystem.downloadFileAsync' has been rejected.\n→ Caused by: Unable to download a file: response has status: 401";
  const code = "ERR_UNABLE_TO_DOWNLOAD";
  const error = Object.assign(new Error(message), { code });
  assert.equal(errorDetails(error), `${code}: ${message}`);
});

test("limits file size and keeps the latest complete messages", (t) => {
  const file = createTestFile(t);
  const limit = 400;
  const log = createLog(() => file, limit);
  const messages = Array.from(
    { length: 20 },
    (_, i) => `Selected server #${i}`,
  );
  for (const message of messages) {
    log(message);
    assert.ok(file.size <= limit);
  }
  const text = file.textSync();
  assert.ok(!text.includes(" UTC · Session "));
  const saved = readMessages(text);
  assert.ok(saved.length >= 2);
  assert.deepEqual(saved, messages.slice(-saved.length));
});

test("skips oversized messages", (t) => {
  const file = createTestFile(t);
  const log = createLog(() => file, 250);
  log("App started");
  log(`mDNS scan #1 found http://evcc.local (${"10.0.0.1, ".repeat(100)})`);
  assert.deepEqual(readMessages(file.textSync()), ["App started"]);
});

test("appends without reading or rewriting old entries on startup", (t) => {
  const file = createTestFile(t);
  const legacy =
    "2026-01-01T12:00:00.000Z Widget sync failed password=secret\n";
  file.writeSync(legacy);
  const read = t.mock.method(file, "textSync");
  createLog(() => file)("App started");
  assert.equal(read.mock.callCount(), 0);
  const text = file.textSync();
  assert.ok(text.startsWith(legacy));
  assert.deepEqual(readMessages(text.slice(legacy.length)), ["App started"]);
});

test("ignores storage errors", () => {
  const log = createLog(() => {
    throw new Error("Storage unavailable");
  });

  assert.doesNotThrow(() => log("App started"));
});
