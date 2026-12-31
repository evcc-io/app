import React, { useRef, useState } from "react";
import {
  Platform,
  Switch,
  TextInput,
  TextInputInstance,
  TextInputProps,
  View,
} from "react-native";
import { cleanServerUrl, sameServer, verifyEvccServer } from "../utils/server";
import { useTranslation } from "react-i18next";
import { BasicAuth, NewServer } from "types";
import { useAppContext } from "./AppContext";
import ScanQRCodeButton from "./ScanQRCodeButton";
import AppText from "components/AppText";
import Button from "components/Button";
import { radius, useThemeColors } from "utils/theme";

interface ServerFormProps {
  server: NewServer | undefined;
  serverSelected: (server: NewServer) => void;
  mode: "create" | "update";
}

interface FormInputProps extends TextInputProps {
  danger?: boolean;
  ref?: React.Ref<TextInputInstance>;
}

function FormInput({ danger, style, ...props }: FormInputProps) {
  const colors = useThemeColors();
  return (
    <TextInput
      {...props}
      placeholderTextColor={colors.textHint}
      style={[
        {
          backgroundColor: colors.surface,
          borderColor: danger ? colors.danger : colors.border,
          borderWidth: 1,
          borderRadius: radius.card,
          paddingHorizontal: 16,
          paddingVertical: Platform.OS === "ios" ? 14 : 10,
          fontSize: 16,
          color: colors.text,
        },
        style,
      ]}
    />
  );
}

export default function ServerForm({
  server,
  serverSelected,
  mode,
}: ServerFormProps) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { servers } = useAppContext();
  const [inProgress, setInProgress] = useState(false);
  const [error, setError] = useState("");

  const urlRef = useRef<TextInputInstance | null>(null);
  const usernameRef = useRef<TextInputInstance | null>(null);
  const passwordRef = useRef<TextInputInstance | null>(null);

  const [internalServer, setInternalServer] = useState<NewServer | undefined>(
    server,
  );
  React.useEffect(() => setInternalServer(server), [server]);

  const update = (patch: Partial<NewServer>) =>
    setInternalServer({ url: "", basicAuth: {}, ...internalServer, ...patch });
  const setInternalTitle = (title: string) => update({ title });
  const setInternalUrl = (url: string) => update({ url });
  const setInternalAuth = (basicAuth: BasicAuth) => update({ basicAuth });

  const validateAndSaveURL = async () => {
    if (inProgress) return;
    if (!internalServer?.title?.trim()) return;
    if (!internalServer?.url) return;

    const cleanUrl = cleanServerUrl(internalServer?.url || "");
    setInternalUrl(cleanUrl);
    setError("");
    setInProgress(true);

    try {
      const finalUrl = await verifyEvccServer({
        url: cleanUrl,
        basicAuth: internalServer?.basicAuth || {},
        externalAuth: internalServer?.externalAuth,
      });

      const server = {
        title: internalServer?.title,
        url: finalUrl,
        basicAuth: internalServer?.basicAuth || {},
        externalAuth: internalServer?.externalAuth,
      };

      const sameServerCount = servers.filter((s) =>
        sameServer(server, s),
      ).length;
      if (sameServerCount > (mode === "create" ? 0 : 1)) {
        throw Error(t("servers.manually.serverExistsAlready"));
      }

      serverSelected(server);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      // reveal the login fields the server asks for
      if ((err as { loginRequired?: boolean }).loginRequired) {
        setInternalServer((s) => ({
          url: s?.url || "",
          ...s,
          basicAuth: { ...s?.basicAuth, required: true },
        }));
      }
    } finally {
      setInProgress(false);
    }
  };

  return (
    <>
      <FormInput
        style={{ marginBottom: 16 }}
        placeholder={t("servers.manually.title")}
        value={internalServer?.title}
        onChangeText={setInternalTitle}
        inputMode="text"
        keyboardType="default"
        autoCapitalize="none"
        onSubmitEditing={() => urlRef.current?.focus()}
        returnKeyType={"next"}
        autoCorrect={false}
        testID="serverFormTitle"
      />

      <FormInput
        style={{ marginBottom: 16 }}
        placeholder="http://evcc.local:7070/"
        value={internalServer?.url}
        danger={!!error}
        onChangeText={setInternalUrl}
        inputMode="url"
        keyboardType="url"
        autoCapitalize="none"
        onSubmitEditing={() =>
          internalServer?.basicAuth.required
            ? usernameRef.current?.focus()
            : validateAndSaveURL()
        }
        ref={urlRef}
        returnKeyType={internalServer?.basicAuth.required ? "next" : "go"}
        autoCorrect={false}
        testID="serverFormUrl"
      />

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          marginTop: 8,
          marginBottom: 16,
        }}
      >
        <Switch
          value={!!internalServer?.basicAuth.required}
          onValueChange={(v) =>
            setInternalAuth({ ...internalServer?.basicAuth, required: v })
          }
          trackColor={{ true: colors.primary }}
          testID="serverFormAuth"
        />
        <AppText style={{ marginLeft: 12, flex: 1 }}>
          {t("servers.manually.authenticationRequired")}
        </AppText>
      </View>

      {internalServer?.basicAuth.required && (
        <>
          <FormInput
            style={{ marginTop: 8, marginBottom: 16 }}
            onChangeText={(v) =>
              setInternalAuth({ ...internalServer?.basicAuth, username: v })
            }
            value={internalServer?.basicAuth.username}
            inputMode="text"
            keyboardType="default"
            autoCapitalize="none"
            returnKeyType="next"
            autoCorrect={false}
            placeholder={t("servers.manually.user")}
            ref={usernameRef}
            onSubmitEditing={() => passwordRef.current?.focus()}
            testID="serverFormAuthUser"
          />
          <FormInput
            style={{ marginTop: 8, marginBottom: 16 }}
            onChangeText={(v) =>
              setInternalAuth({ ...internalServer?.basicAuth, password: v })
            }
            value={internalServer?.basicAuth.password}
            inputMode="text"
            keyboardType="default"
            autoCapitalize="none"
            returnKeyType="go"
            autoCorrect={false}
            placeholder={t("servers.manually.password")}
            secureTextEntry
            ref={passwordRef}
            onSubmitEditing={validateAndSaveURL}
            testID="serverFormAuthPassword"
          />
        </>
      )}

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          marginBottom: 8,
        }}
      >
        <Switch
          value={!!internalServer?.externalAuth}
          onValueChange={(externalAuth) => update({ externalAuth })}
          trackColor={{ true: colors.primary }}
          testID="serverFormExternalAuth"
        />
        <AppText style={{ marginLeft: 12, flex: 1 }}>
          {t("servers.manually.externalAuth")}
        </AppText>
      </View>
      {internalServer?.externalAuth && (
        <AppText variant="c1" style={{ marginBottom: 16 }} color="hint">
          {t("servers.manually.externalAuthHint")}
        </AppText>
      )}

      {error ? (
        <AppText style={{ marginBottom: 16 }} color="danger">
          {error}
        </AppText>
      ) : null}

      <Button
        style={{ marginTop: 8, marginBottom: 16 }}

        disabled={!internalServer?.url || !internalServer?.title?.trim()}
        loading={inProgress}
        onPress={validateAndSaveURL}
        testID="serverFormCheckAndSave"
      >
        {t("servers.manually.checkAndSave")}
      </Button>

      {mode === "create" && <ScanQRCodeButton shown="Addserverform" />}
    </>
  );
}
