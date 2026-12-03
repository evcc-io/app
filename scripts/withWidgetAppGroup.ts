import { withXcodeProjectBeta } from "@bacons/apple-targets/build/with-bacons-xcode";
import type { ConfigPlugin } from "expo/config-plugins";

// Register before @bacons/apple-targets, which provides this Xcode mod
const withWidgetAppGroup: ConfigPlugin = (config) =>
  withXcodeProjectBeta(config, (mod) => {
    const appGroup =
      mod.ios?.entitlements?.["com.apple.security.application-groups"]?.[0];
    const { buildConfigurations } =
      mod.modResults.rootObject.props.buildConfigurationList.props;
    for (const { props } of buildConfigurations) {
      Object.assign(props.buildSettings, { EVCC_APP_GROUP: appGroup });
    }
    return mod;
  });

export default withWidgetAppGroup;
