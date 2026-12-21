import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable } from "react-native";
import AppText from "components/AppText";
import SharedFileMarker from "components/SharedFileMarker";
import { log } from "utils/log";
import type { SharedFile } from "utils/shareFile";
import { shareLogs } from "utils/shareLogs";

export default function ShareLogsButton() {
  const { t } = useTranslation();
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
        accessibilityHint={t("logs.share")}
        onPress={onPress}
        testID="shareLogs"
        style={{
          minHeight: 48,
          justifyContent: "center",
          paddingHorizontal: 8,
        }}
      >
        <AppText
          color="hint"
          variant="c1"
          style={{ textDecorationLine: "underline" }}
        >
          {t("logs.diagnostics")}
        </AppText>
      </Pressable>
      <SharedFileMarker file={exportedLogs} />
    </>
  );
}
