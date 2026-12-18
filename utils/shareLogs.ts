import { File, Paths } from "expo-file-system";
import { getLogFile } from "utils/log";
import { shareFile } from "utils/shareFile";

export async function shareLogs() {
  // Share a snapshot so later app activity doesn't change the exported report
  const snapshot = new File(Paths.cache, "evcc-app-logs.txt");
  getLogFile().copySync(snapshot, { overwrite: true });
  return shareFile(snapshot, {
    mimeType: "text/plain",
    UTI: "public.plain-text",
  });
}
