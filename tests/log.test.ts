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

function readMessages(text: string): string[] {
  assert.ok(text.endsWith("\n"));

  return text
    .slice(0, -1)
    .split("\n")
    .filter((line) => line && !line.includes(" UTC · Session "))
    .map((line) => line.slice(15));
}

test("creates a log file and appends events", (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: new Date("2026-01-01T23:59:58Z"),
  });
  const file = createTestFile(t);

  const firstSession = Date.now();
  createLog(() => file)("App started");
  const read = t.mock.method(file, "textSync");
  t.mock.timers.tick(1000);
  const secondSession = Date.now();
  const log = createLog(() => file);
  log("Server HTTP error (503) Service unavailable");
  t.mock.timers.tick(1000);
  log("Widget sync failed Access denied");

  assert.equal(read.mock.callCount(), 0);
  const text = file.textSync();
  assert.deepEqual(text.match(/^\d{4}-\d\d-\d\d UTC · Session \d+$/gm), [
    `2026-01-01 UTC · Session ${firstSession}`,
    `2026-01-01 UTC · Session ${secondSession}`,
    `2026-01-02 UTC · Session ${secondSession}`,
  ]);
  assert.match(text, /^00:00:00\.000 ! Widget sync failed/m);
  assert.deepEqual(readMessages(text), [
    "App started",
    "Server HTTP error (503) Service unavailable",
    "Widget sync failed Access denied",
  ]);
});

test("preserves line breaks in log entries", (t) => {
  const file = createTestFile(t);
  const log = createLog(() => file);
  const message =
    'Widget sync failed @ home\r\n{"port":7070}\u2028Try again\u2029';

  log(message);

  assert.ok(file.textSync().endsWith(message + "\n"));
});

test("limits the file size and keeps the most recent entries", (t) => {
  const file = createTestFile(t);
  const limit = 250;
  const log = createLog(() => file, limit);
  const messages = Array.from(
    { length: 20 },
    (_, i) => `WebView failed to load: error ${i}`,
  );

  for (const message of messages) {
    log(message);
    assert.ok(file.size <= limit);
  }

  const saved = readMessages(file.textSync());
  assert.ok(saved.length >= 2);
  assert.deepEqual(saved, messages.slice(-saved.length));
});

test("preserves long error messages", (t) => {
  const file = createTestFile(t);
  const log = createLog(() => file);
  const error = "Service unavailable. ".repeat(500);

  log(`Server check failed ${error}`);

  assert.deepEqual(readMessages(file.textSync()), [
    `Server check failed ${error}`,
  ]);
});

test("ignores entries exceeding the file size limit", (t) => {
  const file = createTestFile(t);
  const log = createLog(() => file, 250);

  log("App started");
  log(`Server check failed ${"Service unavailable. ".repeat(100)}`);

  assert.deepEqual(readMessages(file.textSync()), ["App started"]);
});

test("rotates at the UTF-8 byte boundary and drops incomplete entries", (t) => {
  const file = createTestFile(t);
  const recent = "Störung 水 𐍈 ".repeat(6) + "\n";
  const limit = 2 * Buffer.byteLength(recent);
  file.writeSync(`Old entry\n${recent}${"Incomplete ".repeat(24)}`);

  createLog(() => file, limit)("App started");

  const content = file.textSync();
  assert.ok(content.startsWith(recent));
  assert.ok(file.size <= limit);
  assert.deepEqual(readMessages(content.slice(recent.length)), ["App started"]);
});

test("ignores storage errors", () => {
  const log = createLog(() => {
    throw new Error("Storage unavailable");
  });

  assert.doesNotThrow(() => log("App started"));
});

test("keeps endpoint details and filters common credential patterns", (t) => {
  const file = createTestFile(t);
  const log = createLog(() => file);
  const messages = [
    "Cache: restored entries=3 source=memory hit=true",
    "Connecting to https://user:p%40ss@[2001:db8::1]:8443/private?view=1#tab",
    "mDNS found evcc.local (192.168.1.17, fe80::1%wlan0)",
    "Invalid URL https://[invalid/path?value=a=b#item",
    "Opening evcc://loadpoint?lp=2#now",
    "Download started auth=custom hasCookie=present",
    'HTTP 401 requestedAuth=Basic realm="Garage, West", Bearer realm="evcc"',
  ];
  for (const message of messages) log(message);
  for (const field of [
    "password=example",
    "Cookie=example",
    "Authorization=example",
    "https://evcc.local/path?accessToken=example#tab",
    "Basic YTpi",
    "Bearer example",
  ]) {
    log(`Download failed (${field})`);
  }
  log("   ");
  assert.deepEqual(readMessages(file.textSync()), messages);
});

test("keeps full error details", () => {
  const message =
    "Download failed\nCould not reach https://evcc.local/a?b=1#tab";
  const error = Object.assign(new Error(message), { code: -1202 });
  assert.equal(errorDetails(error), `-1202: ${message}`);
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

test("checkpoints repeated failures and flushes the last attempt", () => {
  const messages: string[] = [];
  const problems = createProblemLog((message) => messages.push(message));
  const cause = "Connection failed (HTTP 401)";
  for (const attempt of [1, 2, 3]) problems.record(cause, `attempt ${attempt}`);
  assert.equal(messages.length, 2);
  problems.flush();
  problems.reset();
  problems.record(cause, "attempt 1");
  assert.deepEqual(
    messages.map((message) => message.replace(/ elapsedMs=\d+$/, "")),
    [
      `${cause}, attempt 1 count=1`,
      `${cause}, attempt 2 count=2`,
      `${cause}, attempt 3 count=3`,
      `${cause}, attempt 1 count=1`,
    ],
  );
});

test("passes WebView metadata and module errors through the bridge", () => {
  const messages: Record<string, unknown>[] = [];
  const version = "preview+" + "v".repeat(70);
  const commit = "sha256:" + "a".repeat(64);
  const message =
    "Failed to load module https://evcc.local/assets/index.js?v=7";
  const window = {
    evcc: { version, commit },
    ReactNativeWebView: {
      postMessage: (data: string) => messages.push(JSON.parse(data)),
    },
    addEventListener: (
      _: string,
      handle: (event: { payload: Error }) => void,
    ) => handle({ payload: new Error(message) }),
  };
  runInNewContext(webViewPageInfoJs, {
    window,
    document: { documentElement: { clientWidth: 393.5, clientHeight: 0 } },
  });
  runInNewContext(webViewModuleErrorJs, { window });
  assert.equal(messages[0]["type"], "appPageInfo");
  assert.equal(
    webViewPageInfo(messages[0]),
    `evcc ${version} (${commit}), viewport 393.5x0`,
  );
  assert.deepEqual(messages[1], { type: "appModuleLoadFailed", message });
});
