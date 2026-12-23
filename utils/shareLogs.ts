import Constants from "expo-constants";
import * as Device from "expo-device";
import { Directory, File, Paths } from "expo-file-system";
import { Dimensions, Platform } from "react-native";
import { formatLogExport } from "utils/formatLogExport";
import { connectionProblems, getLogFile } from "utils/log";
import { shareFile } from "utils/shareFile";

export async function shareLogs() {
  connectionProblems.flush();
  const logFile = getLogFile();
  const logs = logFile.exists ? logFile.textSync() : "";
  const contents = formatLogExport(
    Constants.expoConfig,
    {
      platform: Platform.OS,
      osVersion: Device.osVersion,
      type:
        Device.deviceType === null
          ? "unknown"
          : Device.DeviceType[Device.deviceType].toLowerCase(),
      model: Device.modelName,
      screen: Dimensions.get("screen"),
    },
    logs,
  );

  // Share a snapshot so later app activity doesn't change the exported report
  const directory = new Directory(Paths.cache, "diagnostic_exports");
  if (directory.exists) directory.delete();
  directory.create();

  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  const date = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
  ].join("");
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map(pad)
    .join("");
  const snapshot = new File(directory, `evcc-${date}-${time}-app.log`);
  snapshot.create();
  snapshot.writeSync(contents);
  return shareFile(snapshot, {
    mimeType: "text/plain",
    UTI: "public.plain-text",
  });
}
