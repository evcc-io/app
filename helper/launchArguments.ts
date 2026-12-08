import { LaunchArguments } from "react-native-launch-arguments";

interface LaunchArgs {
  testingEnvironment?: boolean;
  testLegacyServerConfig?: boolean;
  testServersWithoutId?: boolean;
  testDarkMode?: boolean;
  testLanguage?: "de" | "en";
}

export function testingEnvironment(): LaunchArgs["testingEnvironment"] {
  return !!LaunchArguments.value<LaunchArgs>().testingEnvironment;
}

export function testLegacyServerConfig(): LaunchArgs["testLegacyServerConfig"] {
  return !!LaunchArguments.value<LaunchArgs>().testLegacyServerConfig;
}

export function testServersWithoutId(): boolean {
  return !!LaunchArguments.value<LaunchArgs>().testServersWithoutId;
}

export function testDarkMode(): LaunchArgs["testDarkMode"] {
  return !!LaunchArguments.value<LaunchArgs>().testDarkMode;
}

export function testLanguage(): LaunchArgs["testLanguage"] {
  return LaunchArguments.value<LaunchArgs>().testLanguage;
}
