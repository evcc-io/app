import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ConfigPlugin, withDangerousMod } from "expo/config-plugins";

// App Intents needs static localization keys; substitute the name in the catalog.
const withIosWidgetStrings: ConfigPlugin = (config) =>
  withDangerousMod(config, [
    "ios",
    (config) => {
      const { projectRoot } = config.modRequest;
      const catalog = JSON.parse(
        readFileSync(
          join(projectRoot, "targets/widget-strings.xcstrings"),
          "utf8",
        ),
      );
      const output = JSON.stringify(
        catalog,
        (key, value) =>
          key === "value" && typeof value === "string"
            ? value.replaceAll("{{- appName}}", () => config.name)
            : value,
        2,
      );
      writeFileSync(
        join(projectRoot, "targets/_shared/Localizable.xcstrings"),
        `${output}\n`,
      );
      return config;
    },
  ]);

export default withIosWidgetStrings;
