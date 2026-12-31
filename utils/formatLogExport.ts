import type { ExpoConfig } from "expo/config";
import { redactLogMessage } from "./logRedaction";

type AppConfig = Pick<ExpoConfig, "version" | "android" | "ios">;

type DeviceInfo = {
  platform: string;
  osVersion: string | null;
  type: string;
  model: string | null;
  screen: { width: number; height: number; scale: number };
};

export function formatLogExport(
  config: AppConfig | null,
  { platform, osVersion, type, model, screen }: DeviceInfo,
  logs: string,
) {
  const android = platform === "android" ? config?.android : undefined;
  const ios = platform === "ios" ? config?.ios : undefined;
  const appId = android?.package ?? ios?.bundleIdentifier;
  const build = android?.versionCode ?? ios?.buildNumber;
  const unit = platform === "ios" ? "pt" : "dp";
  const lines = logs
    .split("\n")
    .map(redactLogMessage)
    .filter((line) => line !== undefined);

  return [
    `${appId ?? "unknown"} ${config?.version ?? "unknown"}${build == null ? "" : ` (build ${build})`}`,
    `${platform} ${osVersion ?? "unknown"} · ${type}${model ? ` (${model})` : ""} · ${screen.width} × ${screen.height} ${unit} @ ${screen.scale}x`,
    "",
    lines.join("\n").trimStart(),
  ].join("\n");
}
