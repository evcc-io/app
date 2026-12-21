import Constants from "expo-constants";
import * as Device from "expo-device";
import { File, Paths } from "expo-file-system";
import { Dimensions, Platform } from "react-native";
import { formatLogExport } from "utils/formatLogExport";
import { getLogFile } from "utils/log";
import { shareFile } from "utils/shareFile";

export async function shareLogs() {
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
  const snapshot = new File(Paths.cache, "evcc-app-logs.txt");
  snapshot.create({ overwrite: true });
  snapshot.writeSync(contents);
  return shareFile(snapshot, {
    mimeType: "text/plain",
    UTI: "public.plain-text",
  });
}
