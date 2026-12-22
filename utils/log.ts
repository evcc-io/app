type LogFile = {
  readonly exists: boolean;
  readonly size: number;
  create(): void;
  textSync(): string;
  writeSync(text: string, options?: { append?: boolean }): void;
};

const MAX_LOG_BYTES = 128 * 1024;

function formatLine(event: string, error?: string) {
  const message = error ? `${event} ${error}` : event;
  const text = message.replace(/\r/g, "\\r").replace(/\n/g, "\\n");

  return `${new Date().toISOString()} ${text}\n`;
}

function byteLength(text: string) {
  return new TextEncoder().encode(text).byteLength;
}

function recentLines(text: string, budget: number) {
  const lines = text.split("\n");
  lines.pop(); // Discard the trailing empty segment or an incomplete entry

  let start = lines.length;

  while (start > 0) {
    const size = byteLength(lines[start - 1]) + 1;

    if (size > budget) break;

    budget -= size;
    start--;
  }

  return lines.slice(start);
}

export function createLog(getFile: () => LogFile, maxBytes = MAX_LOG_BYTES) {
  return (event: string, error?: string) => {
    try {
      const line = formatLine(event, error);
      const size = byteLength(line);

      if (size > maxBytes) return;

      const file = getFile();

      if (!file.exists) file.create();

      if (file.size + size <= maxBytes) {
        file.writeSync(line, { append: true });
        return;
      }

      const budget = Math.min(maxBytes / 2, maxBytes - size);
      const lines = recentLines(file.textSync(), budget);

      file.writeSync([...lines, line].join("\n"));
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
