import { LinkingOptions, NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import { Appearance, View } from "react-native";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { getLocales } from "expo-localization";

import OnboardingScreen from "./screens/OnboardingScreen";
import SearchServerScreen from "./screens/SearchServerScreen";
import AddServerScreen from "./screens/AddServerScreen";
import MainScreen from "./screens/MainScreen";
import { AppProvider, useAppContext } from "./components/AppContext";
import * as SplashScreen from "expo-splash-screen";
import { decode, encode } from "base-64";
import translations from "./i18n";
import { SwitchServerStackParamList, RootStackParamList } from "types";
import { SCHEME } from "utils/constants";
import SwitchServerScreen from "screens/SwitchServerScreen";
import EditServerScreen from "screens/EditServerScreen";
import { KeyboardProvider } from "react-native-keyboard-controller";
import QRCodeCameraScreen from "screens/QRCodeCameraScreen";
import {
  testDarkMode,
  testHideStatusBar,
  testLanguage,
  testingEnvironment,
} from "helper/launchArguments";

if (testingEnvironment()) {
  Appearance.setColorScheme(testDarkMode() ? "dark" : "light");
}

if (!global.btoa) {
  global.btoa = encode;
}

if (!global.atob) {
  global.atob = decode;
}

SplashScreen.preventAutoHideAsync();

const Stack = createNativeStackNavigator<RootStackParamList>();
const SwitchServerStackNav =
  createNativeStackNavigator<SwitchServerStackParamList>();
const testLanguageTag = testingEnvironment() ? testLanguage() : undefined;

i18n.use(initReactI18next).init({
  resources: translations,
  // full tag so script/region locales (zh-Hans, nb-NO) resolve
  lng: testLanguageTag ?? getLocales()[0].languageTag,
  fallbackLng: { zh: ["zh-Hans", "en"], default: ["en"] },
  returnEmptyString: false,
});

const hideSplash = () => {
  setTimeout(async () => {
    await SplashScreen.hideAsync();
  }, 500);
};

function SwitchServerStack() {
  return (
    <SwitchServerStackNav.Navigator
      screenOptions={{ headerShown: false, animation: "slide_from_right" }}
    >
      <SwitchServerStackNav.Screen
        name="SwitchServer"
        component={SwitchServerScreen}
      />
      <SwitchServerStackNav.Screen
        name="EditServer"
        component={EditServerScreen}
      />
      <SwitchServerStackNav.Screen
        name="AddServer"
        component={AddServerScreen}
      />
      <SwitchServerStackNav.Screen
        name="QRCodeCamera"
        component={QRCodeCameraScreen}
        options={{
          animation: "slide_from_bottom",
          presentation: "modal",
        }}
      />
    </SwitchServerStackNav.Navigator>
  );
}

function AppNavigator() {
  const { isLoading, servers } = useAppContext();

  // Show splash/loading while determining initial route
  if (isLoading) {
    return null;
  }

  const sheetOpts = {
    animation: "slide_from_bottom" as const,
    presentation: "modal" as const,
  };

  const linking: LinkingOptions<RootStackParamList> = {
    prefixes: [SCHEME + "://"],
    config: {
      screens:
        servers.length > 0
          ? {
              SwitchServerModal: {
                initialRouteName: "SwitchServer",
                screens: { AddServer: "server" },
              },
            }
          : { AddServer: "server" },
    },
  };

  return (
    <KeyboardProvider>
      <NavigationContainer onReady={hideSplash} linking={linking}>
        <Stack.Navigator
          screenOptions={{
            headerShown: false,
          }}
        >
          {servers.length > 0 ? (
            <>
              <Stack.Screen name="Main" component={MainScreen} />
              <Stack.Screen
                name="SwitchServerModal"
                component={SwitchServerStack}
                options={sheetOpts}
              />
            </>
          ) : (
            <>
              <Stack.Screen name="Onboarding" component={OnboardingScreen} />
              <Stack.Screen
                name="SearchServer"
                component={SearchServerScreen}
                options={{ animation: "slide_from_right" }}
              />
              <Stack.Screen
                name="AddServer"
                component={AddServerScreen}
                options={sheetOpts}
              />
              <Stack.Screen
                name="QRCodeCamera"
                component={QRCodeCameraScreen}
                options={sheetOpts}
              />
            </>
          )}
        </Stack.Navigator>
      </NavigationContainer>
    </KeyboardProvider>
  );
}

export default function App() {
  const isTesting = testingEnvironment();
  const hideStatusBar = isTesting && testHideStatusBar();

  return (
    <>
      <AppProvider>
        <AppNavigator />
      </AppProvider>
      <StatusBar style="auto" hidden={hideStatusBar ? true : undefined} />
      {isTesting && (
        <View
          testID={hideStatusBar ? "status-bar-hidden" : "status-bar-visible"}
        />
      )}
    </>
  );
}
