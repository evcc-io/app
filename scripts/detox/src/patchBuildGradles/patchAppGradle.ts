import { ConfigPlugin, withAppBuildGradle } from "expo/config-plugins";

const patchAppGradle: ConfigPlugin = (config) => {
  return withAppBuildGradle(config, (config) => {
    for (const f of [
      addDetoxDefaultConfigBlock,
      addDetoxProguardRules,
      setGradleAndroidTestImplementation,
    ]) {
      config.modResults.contents = f(config.modResults.contents);
    }

    return config;
  });
};

const addDetoxDefaultConfigBlock = (config: string) => {
  console.log("» Detox config plugin: Edit defaultConfig block");

  return config.replace(
    "defaultConfig {",
    `defaultConfig {
        testBuildType System.getProperty('testBuildType', 'debug')
        testInstrumentationRunner 'androidx.test.runner.AndroidJUnitRunner'`,
  );
};

const addDetoxProguardRules = (config: string) => {
  console.log("» Detox config plugin: Add proguard rules");

  const patched = config.replace(
    /proguardFiles getDefaultProguardFile\("[^"]+"\), "proguard-rules.pro"/,
    (line) => `${line}
            proguardFile "\${rootProject.projectDir}/../node_modules/detox/android/detox/proguard-rules-app.pro"
            proguardFile "\${rootProject.projectDir}/../scripts/detox/proguard-rules.pro"`,
  );
  // release builds are minified, without the rules Detox can't drive the app
  if (patched === config)
    throw new Error("Detox: proguardFiles line not found");
  return patched;
};

const setGradleAndroidTestImplementation = (config: string) => {
  console.log(
    "» Detox config plugin: Add android test implementation in dependencies block",
  );

  return config.replace(
    "dependencies {",
    `dependencies {
    androidTestImplementation('com.wix:detox:+')
    implementation 'androidx.appcompat:appcompat:1.1.0'`,
  );
};

export default patchAppGradle;
