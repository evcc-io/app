import Constants from "expo-constants";
import { useColorScheme } from "react-native";

export interface ThemeColors {
  text: string;
  textHint: string;
  background: string;
  surface: string;
  border: string;
  primary: string;
  // label color on primary-filled surfaces
  onPrimary: string;
  // low-opacity primary fill for hero/status circles, with its icon color
  primaryTint: string;
  onPrimaryTint: string;
  warning: string;
  danger: string;
}

export const radius = {
  card: 16,
  pill: 999,
} as const;

const extra = Constants.expoConfig?.extra;
const configuredFonts = extra?.["fontFamilies"] as
  { bold?: string; medium?: string } | undefined;

export const fontFamilies = {
  bold: configuredFonts?.bold ?? "Montserrat-Bold",
  medium: configuredFonts?.medium ?? "Montserrat-Medium",
};

const lightPrimary: string = extra?.["themePrimaryLight"] ?? "#0BA631";
const darkPrimary: string = extra?.["themePrimaryDark"] ?? "#0FDE41";

// 15% alpha (#RRGGBBAA)
const tint = (hex: string) => `${hex}26`;

// evcc light/dark palette, values carried over from the former UI Kitten theme
const palette: Record<"light" | "dark", ThemeColors> = {
  light: {
    text: "#222B45",
    textHint: "#8F9BB3",
    background: "#FFFFFF",
    surface: "#F7F9FC",
    border: "#C5CEE0",
    primary: lightPrimary,
    onPrimary: "#FFFFFF",
    primaryTint: tint(lightPrimary),
    onPrimaryTint: lightPrimary,
    warning: "#FF9000",
    danger: "#FC440F",
  },
  dark: {
    text: "#FFFFFF",
    textHint: "#8F9BB3",
    background: "#28293E",
    surface: "#33344E",
    border: "#8F9BB3",
    primary: darkPrimary,
    onPrimary: "#010322",
    primaryTint: tint(darkPrimary),
    onPrimaryTint: darkPrimary,
    warning: "#FF9000",
    danger: "#FC440F",
  },
};

export function useAppColorScheme(): "light" | "dark" {
  return useColorScheme() === "dark" ? "dark" : "light";
}

export function themeColors(scheme: "light" | "dark"): ThemeColors {
  return palette[scheme];
}

export function useThemeColors(): ThemeColors {
  return palette[useAppColorScheme()];
}
