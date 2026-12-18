import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, StyleProp, ViewStyle } from "react-native";
import IconDescription from "@material-symbols/svg-400/rounded/description.svg";
import SharedFileMarker from "components/SharedFileMarker";
import { useThemeColors } from "utils/theme";
import { log } from "utils/log";
import type { SharedFile } from "utils/shareFile";
import { shareLogs } from "utils/shareLogs";

export default function ShareLogsButton({
  style,
}: {
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const sharing = useRef(false);
  const [exportedLogs, setExportedLogs] = useState<SharedFile>();

  const onPress = useCallback(async () => {
    if (sharing.current) return;
    sharing.current = true;
    try {
      setExportedLogs(await shareLogs());
    } catch (error) {
      log("Could not share logs", String(error));
      Alert.alert(t("logs.shareFailed"));
    } finally {
      sharing.current = false;
    }
  }, [t]);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("logs.share")}
        onPress={onPress}
        testID="shareLogs"
        style={[
          {
            width: 44,
            height: 44,
            alignItems: "center",
            justifyContent: "center",
          },
          style,
        ]}
      >
        <IconDescription width={24} height={24} fill={colors.textHint} />
      </Pressable>
      <SharedFileMarker file={exportedLogs} />
    </>
  );
}
