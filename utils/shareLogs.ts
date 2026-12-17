import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { getLogFile } from "utils/log";

export async function shareLogs() {
  // Share a snapshot so later app activity doesn't change the exported report
  const snapshot = new File(Paths.cache, "evcc-app-logs.txt");
  getLogFile().copySync(snapshot, { overwrite: true });
  await Sharing.shareAsync(snapshot.uri, {
    mimeType: "text/plain",
    UTI: "public.plain-text",
  });
}
