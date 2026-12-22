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
import { createLog } from "../utils/log";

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
    .map((line) => {
      const separator = line.indexOf(" ");
      assert.ok(separator > 0);
      const timestamp = line.slice(0, separator);
      assert.equal(new Date(timestamp).toISOString(), timestamp);
      return line.slice(separator + 1);
    });
}

test("creates a log file and appends events", (t) => {
  const file = createTestFile(t);

  createLog(() => file)("App started");
  const log = createLog(() => file);
  log("Server HTTP error (503)", "Service unavailable");
  log("Widget sync failed", "Access denied");

  assert.deepEqual(readMessages(file.textSync()), [
    "App started",
    "Server HTTP error (503) Service unavailable",
    "Widget sync failed Access denied",
  ]);
});

test("escapes line breaks in log entries", (t) => {
  const file = createTestFile(t);
  const log = createLog(() => file);

  log("Widget sync failed", "Access denied\r\nTry again");

  assert.deepEqual(readMessages(file.textSync()), [
    "Widget sync failed Access denied\\r\\nTry again",
  ]);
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

  log("Server check failed", error);

  assert.deepEqual(readMessages(file.textSync()), [
    `Server check failed ${error}`,
  ]);
});

test("ignores entries exceeding the file size limit", (t) => {
  const file = createTestFile(t);
  const log = createLog(() => file, 250);

  log("App started");
  log("Server check failed", "Service unavailable. ".repeat(100));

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
