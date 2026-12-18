import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { testingEnvironment } from "helper/launchArguments";
import { getLogFile } from "utils/log";

export async function shareLogs(): Promise<string | undefined> {
  // Share a snapshot so later app activity doesn't change the exported report
  const snapshot = new File(Paths.cache, "evcc-app-logs.txt");
  getLogFile().copySync(snapshot, { overwrite: true });
  if (testingEnvironment()) return snapshot.text();

  await Sharing.shareAsync(snapshot.uri, {
    mimeType: "text/plain",
    UTI: "public.plain-text",
  });
  return undefined;
}
