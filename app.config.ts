import "tsx/cjs";
import { readFileSync } from "node:fs";
import { parse, resolve } from "node:path";
import { AppJSONConfig, ConfigContext } from "expo/config";
import { isFdroidBuild } from "scripts/buildType";
import { SCHEME } from "utils/constants";
import { Envs, getColorEnv, getEnv, getPositiveIntegerEnv } from "utils/envs";

export default ({ config, projectRoot }: ConfigContext) => {
  const appName = getEnv(Envs.EVCC_APP_CUSTOM_NAME) ?? "evcc";
  const iosAppGroup =
    getEnv(Envs.EVCC_APP_CUSTOM_IOS_APP_GROUP) ?? "group.io.evcc.app";
  const onboardingIcon =
    getEnv(Envs.EVCC_APP_CUSTOM_ONBOARDING_ICON) ??
    "./assets/icon-trans-light.svg";
  const fontBold =
    getEnv(Envs.EVCC_APP_CUSTOM_FONT_BOLD) ??
    "./assets/fonts/Montserrat-Bold.ttf";
  const fontMedium =
    getEnv(Envs.EVCC_APP_CUSTOM_FONT_MEDIUM) ??
    "./assets/fonts/Montserrat-Medium.ttf";

  return {
    ...config,
    expo: {
      name: appName,
      slug: getEnv(Envs.EVCC_APP_CUSTOM_EXPO_SLUG) ?? "evcc",
      scheme: SCHEME,
      description: "smart charging",
      version: "1.7.3",
      orientation: "default",
      icon:
        getEnv(Envs.EVCC_APP_CUSTOM_LOGO_LIGHT) ?? "./assets/icon-light.png",
      userInterfaceStyle: "automatic",
      assetBundlePatterns: ["**/*"],
      ios: {
        supportsTablet: true,
        icon:
          getEnv(Envs.EVCC_APP_CUSTOM_IOS_ICON) ?? "./assets/icon-liquid.icon",
        bundleIdentifier:
          getEnv(Envs.EVCC_APP_CUSTOM_IOS_BUNDLE_IDENTIFIER) ?? "io.evcc.ios",
        appleTeamId:
          getEnv(Envs.EVCC_APP_CUSTOM_IOS_APPLE_TEAM_ID) ?? "UX3KG7U4Y6",
        // The widget inherits this App Group from the main app
        entitlements: {
          "com.apple.security.application-groups": [iosAppGroup],
        },
        infoPlist: {
          CFBundleLocalizations: ["de"],
          CFBundleDevelopmentRegion: "de",
          CFBundleAllowMixedLocalizations: true,
          NSLocalNetworkUsageDescription: `Die App benötigt Zugriff auf das lokale Netzwerk, um deine ${appName} Instanz zu finden.`,
          NSAppTransportSecurity: {
            NSAllowsArbitraryLoads: true,
          },
          NSBonjourServices: ["_http._tcp.", "_https._tcp."],
        },
        config: {
          usesNonExemptEncryption: false,
        },
        buildNumber: "55",
      },
      android: {
        permissions: [
          "android.permission.ACCESS_NETWORK_STATE",
          "android.permission.ACCESS_WIFI_STATE",
          "android.permission.CHANGE_WIFI_MULTICAST_STATE",
        ],
        package:
          getEnv(Envs.EVCC_APP_CUSTOM_ANDROID_PACKAGE) ?? "io.evcc.android",
        adaptiveIcon: {
          foregroundImage:
            getEnv(Envs.EVCC_APP_CUSTOM_ANDROID_ADAPTIVE_ICON) ??
            "./assets/adaptive-icon.png",
          backgroundColor:
            getColorEnv(
              Envs.EVCC_APP_CUSTOM_ANDROID_ADAPTIVE_ICON_BACKGROUND_COLOR,
            ) ?? "#010322",
        },
        versionCode: 55,
      },
      web: {
        favicon:
          getEnv(Envs.EVCC_APP_CUSTOM_WEB_FAVICON) ?? "./assets/favicon.png",
      },
      plugins: [
        "./scripts/withWidgetAppGroup.ts",
        "@bacons/apple-targets",
        ["./scripts/withIosWidgetStrings.ts"],
        ["./scripts/androidWidget/withAndroidWidget.ts"],
        ["./scripts/fdroid/configureFdroid.ts"],
        [
          "./scripts/detox/configureDetox.ts",
          { subdomains: "*" }, // uncomment to debug app
        ],
        ["./scripts/trustUserCAs.ts"],
        ["./scripts/increaseGradleMemory.ts"],
        [
          "expo-build-properties",
          {
            android: {
              usesCleartextTraffic: true,
              // F-Droid builds from source only, not from the prebuilt native libs
              buildExpoModulesCoreFromSource: isFdroidBuild,
              // the widget's Glance and its WorkManager 2.7 create these by
              // reflection, but their own rules lose the constructors to R8:
              // without them the widget neither renders nor reacts to taps
              extraProguardRules: [
                "-keepclassmembers class * extends androidx.work.InputMerger { void <init>(); }",
                "-keepclassmembers class * extends androidx.glance.appwidget.action.ActionCallback { void <init>(); }",
              ].join("\n"),
            },
            ios: {
              deploymentTarget: "16.4",
            },
          },
        ],
        [
          "expo-camera",
          {
            cameraPermission:
              "Die App benötigt Zugriff auf die Kamera, um QR-Codes zur Servereinrichtung zu scannen.",
            microphonePermission: false,
            recordAudioAndroid: false,
          },
        ],
        [
          "expo-font",
          {
            fonts: [fontBold, fontMedium],
          },
        ],
        [
          "expo-splash-screen",
          {
            image:
              getEnv(Envs.EVCC_APP_CUSTOM_SPLASH_IMAGE_LIGHT) ??
              "./assets/splash-icon-light.png",
            backgroundColor:
              getColorEnv(Envs.EVCC_APP_CUSTOM_SPLASH_BACKGROUND_COLOR_LIGHT) ??
              "#0FDE41",
            resizeMode: "contain",
            imageWidth: getPositiveIntegerEnv(
              Envs.EVCC_APP_CUSTOM_SPLASH_IMAGE_WIDTH,
            ),
            dark: {
              image:
                getEnv(Envs.EVCC_APP_CUSTOM_SPLASH_IMAGE_DARK) ??
                "./assets/splash-icon-dark.png",
              backgroundColor:
                getColorEnv(
                  Envs.EVCC_APP_CUSTOM_SPLASH_BACKGROUND_COLOR_DARK,
                ) ?? "#010322",
            },
          },
        ],
        "expo-localization",
        "expo-sharing",
        "expo-status-bar",
        "expo-web-browser",
        "react-native-edge-to-edge",
      ],
      extra: {
        iosAppGroup,
        fontFamilies: {
          bold: parse(fontBold).name,
          medium: parse(fontMedium).name,
        },
        themePrimaryLight: getColorEnv(
          Envs.EVCC_APP_CUSTOM_THEME_PRIMARY_LIGHT,
        ),
        themePrimaryDark: getColorEnv(Envs.EVCC_APP_CUSTOM_THEME_PRIMARY_DARK),
        onboardingIconSvg: readFileSync(
          resolve(projectRoot ?? __dirname, onboardingIcon),
          "utf8",
        ),
        eas: {
          projectId:
            getEnv(Envs.EVCC_APP_CUSTOM_EAS_PROJECT_ID) ??
            "b1b49826-1d85-42bf-997f-653600e16c51",
        },
      },
      owner: getEnv(Envs.EVCC_APP_CUSTOM_EXPO_OWNER) ?? "evcc-io",
    },
  } satisfies AppJSONConfig;
};
