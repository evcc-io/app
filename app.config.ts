import "tsx/cjs";
import { AppJSONConfig, ConfigContext } from "expo/config";
import { SCHEME } from "utils/constants";
import { isFdroidBuild } from "scripts/buildType";

export default ({ config }: ConfigContext) =>
  ({
    ...config,
    expo: {
      name: "evcc",
      slug: "evcc",
      scheme: SCHEME,
      description: "smart charging",
      version: "1.7.2",
      orientation: "default",
      icon: "./assets/icon-light.png",
      userInterfaceStyle: "automatic",
      assetBundlePatterns: ["**/*"],
      ios: {
        supportsTablet: true,
        icon: "./assets/icon-liquid.icon",
        bundleIdentifier: "io.evcc.ios",
        appleTeamId: "UX3KG7U4Y6",
        // Shared App Group: the app writes the server list here and the widget
        // extension reads it. `@bacons/apple-targets` auto-syncs this group to
        // the widget target on prebuild.
        entitlements: {
          "com.apple.security.application-groups": ["group.io.evcc.app"],
        },
        infoPlist: {
          CFBundleLocalizations: ["de"],
          CFBundleDevelopmentRegion: "de",
          CFBundleAllowMixedLocalizations: true,
          NSLocalNetworkUsageDescription:
            "Die App benötigt Zugriff auf das lokale Netzwerk, um deine evcc Instanz zu finden.",
          NSAppTransportSecurity: {
            NSAllowsArbitraryLoads: true,
          },
          NSBonjourServices: ["_http._tcp.", "_https._tcp."],
        },
        config: {
          usesNonExemptEncryption: false,
        },
        buildNumber: "54",
      },
      android: {
        permissions: [
          "android.permission.ACCESS_NETWORK_STATE",
          "android.permission.ACCESS_WIFI_STATE",
          "android.permission.CHANGE_WIFI_MULTICAST_STATE",
        ],
        package: "io.evcc.android",
        adaptiveIcon: {
          foregroundImage: "./assets/adaptive-icon.png",
          backgroundColor: "#010322",
        },
        versionCode: 54,
      },
      web: {
        favicon: "./assets/favicon.png",
      },
      plugins: [
        "@bacons/apple-targets",
        ["./scripts/androidWidget/withAndroidWidget.ts"],
        ["./scripts/wearModule/withWearModule.ts"],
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
            fonts: [
              "./assets/fonts/Montserrat-Bold.ttf",
              "./assets/fonts/Montserrat-Medium.ttf",
            ],
          },
        ],
        [
          "expo-splash-screen",
          {
            image: "./assets/splash-icon-light.png",
            backgroundColor: "#0FDE41",
            resizeMode: "contain",
            dark: {
              image: "./assets/splash-icon-dark.png",
              backgroundColor: "#010322",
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
        eas: {
          projectId: "b1b49826-1d85-42bf-997f-653600e16c51",
        },
      },
      owner: "evcc-io",
    },
  }) satisfies AppJSONConfig;
