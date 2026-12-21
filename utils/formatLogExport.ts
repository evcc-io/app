import type { ExpoConfig } from "expo/config";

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

  return [
    `App ID: ${appId ?? "unknown"}`,
    `App version: ${config?.version ?? "unknown"}${build == null ? "" : ` (build ${build})`}`,
    `OS: ${platform} ${osVersion ?? "unknown"}`,
    `Device: ${type}${model ? ` (${model})` : ""}`,
    `Screen: ${screen.width} x ${screen.height} ${unit} (${screen.scale}x)`,
    "",
    logs,
  ].join("\n");
}
