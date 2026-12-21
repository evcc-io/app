import type { ExpoConfig } from "expo/config";

type AppConfig = Pick<ExpoConfig, "name" | "android" | "ios">;

export function formatLogExport(
  config: AppConfig | null,
  platform: string,
  logs: string,
) {
  const appId =
    platform === "android"
      ? config?.android?.package
      : platform === "ios"
        ? config?.ios?.bundleIdentifier
        : undefined;

  return `App: ${config?.name ?? "unknown"}\nApp ID: ${appId ?? "unknown"}\n\n${logs}`;
}
