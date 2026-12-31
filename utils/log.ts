import type { File } from "expo-file-system";
import { redactLogMessage } from "./logRedaction";

type LogFile = Pick<
  File,
  "exists" | "size" | "create" | "textSync" | "writeSync"
>;

const MAX_LOG_BYTES = 128 * 1024;
const warning =
  /failed|offline|disconnected|terminated|crashed|invalid|incompatible|could not|not an evcc|HTTP [45]\d\d|(?:online|connected)=false/i;
let lastLogId = 0;

export const nextLogId = () => ++lastLogId;
export const elapsedMs = (start: number) =>
  Math.round(performance.now() - start);

export function errorDetails(error: unknown) {
  if (typeof error === "string") return error;
  const err = error as Error & { code?: string | number; type?: string };
  const code = err?.code ?? err?.type ?? err?.name;
  if (code == null) return err?.message ?? "unknown";
  return err.message ? `${code}: ${err.message}` : String(code);
}

const byteLength = (text: string) => new TextEncoder().encode(text).length;

function recentLines(text: string, budget: number) {
  const lines = text.split("\n");
  lines.pop(); // Discard the trailing empty segment or an incomplete entry
  for (let i = lines.length - 1; i >= 0; i--) {
    budget -= byteLength(lines[i]) + 1;
    if (budget < 0) return lines.slice(i + 1);
  }
  return lines;
}

export function createLog(getFile: () => LogFile, maxBytes = MAX_LOG_BYTES) {
  const sessionId = Date.now();
  let lastDate = "";

  return (input: string) => {
    try {
      const message = redactLogMessage(input);
      if (!message?.trim()) return;

      const file = getFile();
      const used = file.exists ? file.size : 0;
      const [date, time] = new Date().toISOString().slice(0, -1).split("T");
      let line = `${time} ${warning.test(message) ? "!" : " "} ${message}\n`;
      if (date !== lastDate || !used) {
        line = `${used ? "\n" : ""}${date} UTC · Session ${sessionId}\n${line}`;
      }

      const size = byteLength(line);
      if (size > maxBytes) return;
      if (!file.exists) file.create();

      if (used + size <= maxBytes) {
        file.writeSync(line, { append: true });
      } else {
        const budget = Math.min(maxBytes / 2, maxBytes - size);
        const lines = recentLines(file.textSync(), budget);
        file.writeSync([...lines, line].join("\n"));
      }
      lastDate = date;
    } catch {
      // Logging must not interfere with the app if storage fails
    }
  };
}

export function getLogFile() {
  // Load the native module only when accessing the app log
  const { File, Paths } =
    require("expo-file-system") as typeof import("expo-file-system");

  return new File(Paths.document, "evcc-app.log");
}

export const log = createLog(getLogFile);

// Checkpoint persistent failures at 1, 2, 4, 8, ... attempts and on export.
export function createProblemLog(write = log) {
  let lastCause = "";
  let startedAt = 0;
  let count = 0;
  let pending = "";

  function flush() {
    if (pending) write(pending);
    pending = "";
  }

  function record(cause: string, attempt: string) {
    if (cause !== lastCause) {
      flush();
      lastCause = cause;
      startedAt = performance.now();
      count = 0;
    }
    count++;
    pending = `${cause}, ${attempt} count=${count} elapsedMs=${elapsedMs(startedAt)}`;
    if (Number.isInteger(Math.log2(count))) flush();
  }

  function reset() {
    flush();
    lastCause = "";
  }

  return { record, flush, reset };
}

export const connectionProblems = createProblemLog();
