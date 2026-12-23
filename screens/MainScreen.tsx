import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { WebView, WebViewMessageEvent } from "react-native-webview";
import {
  StyleSheet,
  Animated,
  View,
  Platform,
  BackHandler,
  AppState,
  useWindowDimensions,
} from "react-native";
import * as Linking from "expo-linking";
import * as Haptics from "expo-haptics";
import * as WebBrowser from "expo-web-browser";
import { addNetworkStateListener } from "expo-network";
import AppText from "components/AppText";
import TextLink from "components/TextLink";
import SharedFileMarker from "components/SharedFileMarker";
import {
  ConnectionProblem,
  httpUrl,
  networkDescription,
  probeServer,
  retryDelay,
} from "utils/server";
import { useThemeColors } from "utils/theme";
import { useAppContext } from "components/AppContext";
import { useTranslation } from "react-i18next";
import { USER_AGENT } from "utils/constants";
import {
  ShouldStartLoadRequest,
  WebViewNavigation,
  WebViewNavigationEvent,
  WebViewErrorEvent,
  WebViewOpenWindowEvent,
} from "react-native-webview/lib/WebViewTypes";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { RootStackParamList } from "types";
import CookieManager from "@preeternal/react-native-cookie-manager";
import { encode } from "base-64";
import {
  downloadFileFromUrl,
  shareFile,
  type SharedFile,
} from "utils/shareFile";
import { EdgeInsets, useSafeAreaInsets } from "react-native-safe-area-context";
import { isIosAppOnMac } from "modules/ios-app-on-mac";
import Spinner from "components/Spinner";
import { testingEnvironment } from "helper/launchArguments";
import {
  connectionProblems,
  elapsedMs,
  errorDetails,
  log,
  nextLogId,
} from "utils/log";
import {
  webViewModuleErrorJs,
  webViewPageInfo,
  webViewPageInfoJs,
} from "utils/webViewDiagnostics";

// env(safe-area-inset-*) reads as 0 inside the WebView, so insets are pushed in as CSS variables
const safeAreaJs = (i: EdgeInsets) => `
  document.documentElement.style.setProperty("--safe-area-inset-top", "${i.top}px");
  document.documentElement.style.setProperty("--safe-area-inset-bottom", "${i.bottom}px");
  document.documentElement.style.setProperty("--safe-area-inset-left", "${i.left}px");
  document.documentElement.style.setProperty("--safe-area-inset-right", "${i.right}px");
  document.documentElement.classList.toggle("safe-area-side", ${i.left > 0 || i.right > 0});
  true;`;

type WebViewLoad = {
  id?: number;
  startedAt?: number;
  endedAt?: number;
  reportedOffline?: boolean;
  retry?: boolean;
};

function newConnection() {
  return {
    id: nextLogId(),
    startedAt: performance.now(),
    online: false,
    attempt: 0,
  };
}

export default function MainScreen({
  navigation,
}: NativeStackScreenProps<RootStackParamList, "Main">) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const { activeServer, targetPath, clearTargetPath } = useAppContext();
  const webViewRef = useRef<WebView>(null);
  const canGoBackRef = useRef(false);
  const [isConnected, setIsConnected] = useState(false);
  // the spinner would otherwise animate behind the web UI all session
  const [overlayHidden, setOverlayHidden] = useState(false);
  // 0 = not mounted; the WebView only loads once the server answered a probe
  const [webViewKey, setWebViewKey] = useState(0);
  const [problem, setProblem] = useState<ConnectionProblem>();
  const [probing, setProbing] = useState(false);
  const connectionRef = useRef<ReturnType<typeof newConnection>>(undefined);
  const probeRef = useRef<number>(undefined);
  const checkTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const loadRef = useRef<WebViewLoad>(undefined);
  const lastPageInfo = useRef<string>(undefined);
  const backgroundedAtRef = useRef<number>(undefined);
  const resumedAtRef = useRef<number>(undefined);
  const [downloadedFile, setDownloadedFile] = useState<SharedFile>();

  const contFade = useRef(new Animated.Value(isConnected ? 1 : 0)).current;
  const loadFade = useRef(new Animated.Value(isConnected ? 0 : 1)).current;
  const loadScale = useRef(new Animated.Value(isConnected ? 1.2 : 1)).current;

  const openSettings = useCallback(() => {
    navigation.navigate("SwitchServerModal");
  }, [navigation]);

  const { required, username, password } = activeServer?.basicAuth || {};
  const basicAuthCredential = useMemo(
    () =>
      required && username && password ? { username, password } : undefined,
    [required, username, password],
  );

  // Send updated insets and measure the viewport after the app window changes.
  useEffect(() => {
    webViewRef.current?.injectJavaScript(
      `${safeAreaJs(insets)}${webViewPageInfoJs}`,
    );
  }, [insets, width, height]);

  // Tell the web UI to navigate to a deep-linked path (e.g. "/forecast") once
  // it's connected. The web UI handles the actual routing (added separately).
  useEffect(() => {
    if (targetPath && isConnected && webViewRef.current) {
      webViewRef.current.postMessage(
        JSON.stringify({ type: "navigate", path: targetPath }),
      );
      clearTargetPath();
    }
  }, [targetPath, isConnected, clearTargetPath]);

  // Android back button navigates the web UI's history instead of leaving the app
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (navigation.isFocused() && canGoBackRef.current) {
          webViewRef.current?.goBack();
          return true;
        }
        return false;
      },
    );
    return () => subscription.remove();
  }, [navigation]);

  // Probes the server while disconnected and (re)loads the web UI once it
  // answers. Reschedules itself with backoff until the web UI reports online.
  const check = useCallback(
    async (trigger = "scheduled retry") => {
      const connection = connectionRef.current;
      if (!activeServer?.url || !connection || connection.online) return;
      if (probeRef.current !== undefined) return;

      clearTimeout(checkTimerRef.current);
      const probeId = nextLogId();
      probeRef.current = probeId;
      setProbing(true);
      const probe = await probeServer(activeServer);
      // The WebView may have reconnected or switched servers while we waited.
      if (probeRef.current !== probeId) return;
      probeRef.current = undefined;
      setProbing(false);

      const attempt = connection.attempt++;
      const timing = `attempt ${attempt + 1} in ${probe.durationMs} ms (${trigger})`;
      const load = loadRef.current;
      let result = probe.problem;
      if (result) {
        // Unmounting also stops the web UI's own reconnect attempts.
        loadRef.current = undefined;
        setWebViewKey(0);
      } else if (!load) {
        connectionProblems.reset();
        log(
          `Server responded to probe #${probeId} (${probe.description}), ${timing}`,
        );
        loadRef.current = {};
        setWebViewKey((key) => key + 1);
      } else if (
        load.endedAt !== undefined &&
        Date.now() - load.endedAt > 5000
      ) {
        // The HTTP check succeeded, but the web UI hasn't reported live data.
        result = { type: "websocket" };
        loadRef.current = { retry: true };
        setWebViewKey((key) => key + 1);
      }

      const delay = retryDelay(result, attempt);
      if (result) {
        connectionProblems.record(
          `Connection #${connection.id} failed (${result.type}, ${probe.description})`,
          `${timing} retryMs=${delay?.toFixed(0) ?? "none"}`,
        );
      }
      setProblem(result);
      if (delay !== undefined) checkTimerRef.current = setTimeout(check, delay);
    },
    [activeServer],
  );

  const retry = useCallback(
    (trigger: string) => {
      if (connectionRef.current) connectionRef.current.attempt = 0;
      check(trigger);
    },
    [check],
  );

  const retryManually = useCallback(() => {
    connectionProblems.reset();
    log("Manual connection retry");
    retry("manual retry");
  }, [retry]);

  // Switching servers starts disconnected. The WebView mounts after a successful probe.
  useEffect(() => {
    if (!activeServer?.url) return;
    const trigger = connectionRef.current ? "server changed" : "initial";
    connectionRef.current = newConnection();
    resumedAtRef.current = undefined;
    loadRef.current = undefined;
    lastPageInfo.current = undefined;
    setIsConnected(false);
    setProblem(undefined);
    setWebViewKey(0);
    log(
      `Connecting to server #${activeServer.id} at ${activeServer.url} (connection #${connectionRef.current.id}) auth=${!!basicAuthCredential}`,
    );
    check(trigger);
    return () => {
      probeRef.current = undefined;
      clearTimeout(checkTimerRef.current);
      connectionProblems.reset();
    };
  }, [activeServer, basicAuthCredential, check]);

  const setOnline = useCallback(() => {
    const connection = connectionRef.current;
    const resumedAt = resumedAtRef.current;
    if (!connection || (connection.online && resumedAt === undefined)) return;
    clearTimeout(checkTimerRef.current);
    probeRef.current = undefined;
    setProbing(false);
    connectionProblems.reset();
    log(
      `Connected to server (connection #${connection.id}) in ${elapsedMs(resumedAt ?? connection.startedAt)} ms resumed=${resumedAt !== undefined}`,
    );
    resumedAtRef.current = undefined;
    connection.online = true;
    connection.attempt = 0;
    setIsConnected(true);
    setProblem(undefined);
  }, []);

  const setOffline = useCallback(
    (
      source: "websocket" | "load error" | "HTTP error" | "process terminated",
    ) => {
      const load = loadRef.current;
      const wasOnline = connectionRef.current?.online;
      if (load && source === "websocket" && !load.reportedOffline) {
        load.reportedOffline = true;
        if (!wasOnline && !load.retry) log("Web UI reported offline");
      }
      if (!wasOnline) return; // probe loop already running
      setIsConnected(false);
      const next = newConnection();
      log(`Disconnected from server (${source}), reconnecting as #${next.id}`);
      connectionRef.current = next;
      // The web UI retries brief drops itself, give it a moment.
      checkTimerRef.current = setTimeout(() => check("disconnected"), 5000);
    },
    [check],
  );

  // A new network (back online, WiFi <-> mobile) may reach the server, try
  // right away. Only on actual changes, so a chatty listener can't hammer.
  useEffect(() => {
    let last = "";
    const sub = addNetworkStateListener((network) => {
      const state = networkDescription(network);
      if (state === last) return;
      last = state;
      log(`Network ${state} webViewOnline=${!!connectionRef.current?.online}`);
      if (!connectionRef.current?.online) retry("network changed");
    });
    return () => sub.remove();
  }, [retry]);

  // Timers don't run in background, check right away when coming back
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background" && backgroundedAtRef.current === undefined) {
        backgroundedAtRef.current = Date.now();
        resumedAtRef.current = undefined;
        log(`App entered background online=${!!connectionRef.current?.online}`);
      }
      if (state !== "active") return;
      const backgroundedAt = backgroundedAtRef.current;
      if (backgroundedAt !== undefined) {
        backgroundedAtRef.current = undefined;
        resumedAtRef.current = performance.now();
        log(
          `App resumed after ${Math.max(0, Date.now() - backgroundedAt)} ms online=${!!connectionRef.current?.online}`,
        );
      }
      if (!connectionRef.current?.online) check("foreground");
    });
    return () => sub.remove();
  }, [check]);

  useEffect(() => {
    const duration = 400;
    // hiding is quick; showing waits out brief outages — starting the hide
    // animation cancels a still-delayed show, so short blips never surface
    const hideDelay = 500;
    const showDelay = 2000;
    const stagger = duration * 0.3;

    if (!isConnected) setOverlayHidden(false);

    // snap straight to final state when running tests
    if (testingEnvironment()) {
      setOverlayHidden(isConnected);
      contFade.setValue(isConnected ? 1 : 0);
      loadFade.setValue(isConnected ? 0 : 1);
      loadScale.setValue(isConnected ? 1.2 : 1);
      return;
    }

    Animated.timing(contFade, {
      toValue: isConnected ? 1 : 0,
      delay: isConnected ? hideDelay + stagger : showDelay,
      duration,
      useNativeDriver: true,
    }).start();

    Animated.timing(loadFade, {
      toValue: isConnected ? 0 : 1,
      delay: isConnected ? hideDelay : showDelay + stagger,
      duration,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && isConnected) setOverlayHidden(true);
    });

    Animated.timing(loadScale, {
      toValue: isConnected ? 1.2 : 1,
      delay: isConnected ? hideDelay : showDelay + stagger,
      duration,
      useNativeDriver: true,
    }).start();
  }, [isConnected]);

  const handleDownload = useCallback(
    async ({
      url,
      headers,
    }: {
      url: string;
      headers?: Record<string, string>;
    }) => {
      const download = `WebView download #${nextLogId()}`;
      const startedAt = performance.now();
      let phase = "prepare";
      log(`${download} requested from ${url}`);
      // attach the webview's auth cookie, basic auth and event headers
      try {
        const requestHeaders = { ...headers };
        const cookies = await CookieManager.get(url, true);
        const cookieHeader = Object.values(cookies)
          .map((c) => `${c.name}=${c.value}`)
          .join("; ");
        if (cookieHeader) requestHeaders["Cookie"] = cookieHeader;
        if (basicAuthCredential) {
          const { username, password } = basicAuthCredential;
          requestHeaders["Authorization"] =
            `Basic ${encode(`${username}:${password}`)}`;
        }
        phase = "download";
        const hasCookie = Object.entries(requestHeaders).some(
          ([key, value]) => key.toLowerCase() === "cookie" && !!value,
        );
        log(
          `${download} started auth=${!!basicAuthCredential} hasCookie=${hasCookie}`,
        );
        const file = await downloadFileFromUrl(url, requestHeaders);
        phase = "share";
        log(`${download} ready in ${elapsedMs(startedAt)} ms`);
        setDownloadedFile(await shareFile(file));
        log(`${download} sharing finished after ${elapsedMs(startedAt)} ms`);
      } catch (error) {
        log(
          `${download} failed during ${phase} after ${elapsedMs(startedAt)} ms (${errorDetails(error)})`,
        );
      }
    },
    [basicAuthCredential],
  );

  const serverOrigin = useMemo(
    () => httpUrl(activeServer?.url)?.origin,
    [activeServer?.url],
  );

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      const data = JSON.parse(event.nativeEvent.data);
      switch (data.type) {
        case "offline":
          setOffline("websocket");
          break;
        case "online":
          setOnline();
          break;
        case "settings":
          openSettings();
          break;
        case "download":
          handleDownload(data);
          break;
        case "appPageInfo":
        case "appModuleLoadFailed": {
          if (
            !serverOrigin ||
            httpUrl(event.nativeEvent.url)?.origin !== serverOrigin
          )
            break;
          if (data.type === "appModuleLoadFailed") {
            log(`Web UI module load failed (${data.message})`);
            break;
          }
          const page = `${webViewPageInfo(data)}, window ${width}x${height}, font scale ${fontScale}, insets ${insets.top}/${insets.right}/${insets.bottom}/${insets.left}`;
          if (lastPageInfo.current !== page) {
            lastPageInfo.current = page;
            log(`WebView page ${page}`);
          }
          break;
        }
        case "vibrate": {
          const { Light, Medium, Heavy } = Haptics.ImpactFeedbackStyle;
          const d = Array.isArray(data.pattern)
            ? data.pattern[0]
            : data.pattern;
          Haptics.impactAsync(d <= 50 ? Light : d <= 100 ? Medium : Heavy);
          break;
        }
      }
    },
    [
      openSettings,
      handleDownload,
      setOnline,
      setOffline,
      serverOrigin,
      width,
      height,
      fontScale,
      insets,
    ],
  );

  const isServerUrl = useCallback(
    (url: string) =>
      new URL(url).host === new URL(activeServer?.url || "").host,
    [activeServer?.url],
  );

  // web pages open in an in-app browser sheet, everything else (mailto:, tel:,
  // evcc://) is handed to the OS
  const openExternal = useCallback(
    (url: string, source: "navigation" | "popup") => {
      const { protocol } = new URL(url);
      const inAppBrowser =
        (protocol === "http:" || protocol === "https:") && !isIosAppOnMac;
      log(`WebView ${source} to ${url} inAppBrowser=${inAppBrowser}`);

      if (!inAppBrowser) {
        Linking.openURL(url);
        return;
      }
      WebBrowser.openBrowserAsync(url, {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
        controlsColor: colors.primary,
        toolbarColor: colors.background,
        dismissButtonStyle: "done",
        enableBarCollapsing: true,
        showTitle: true,
      }).catch((error) => {
        log(
          `WebView ${source} to ${url} failed (${errorDetails(error)}), opening in system`,
        );
        return Linking.openURL(url); // Android without Custom Tabs support
      });
    },
    [colors],
  );

  const onShouldStartLoadWithRequest = useCallback(
    (event: ShouldStartLoadRequest) => {
      if (event.isTopFrame === false || isServerUrl(event.url)) return true;
      // Return the WebView decision before logging or opening the browser.
      const { url } = event;
      queueMicrotask(() => openExternal(url, "navigation"));
      return false;
    },
    [isServerUrl, openExternal],
  );

  // target="_blank" links; same-origin ones stay in the WebView to keep its
  // session cookie (e.g. /providerauth/login redirecting to a vendor login)
  const onOpenWindow = useCallback(
    ({ nativeEvent: { targetUrl } }: WebViewOpenWindowEvent) => {
      if (isServerUrl(targetUrl)) {
        log(`WebView opened popup at ${targetUrl}`);
        webViewRef.current?.injectJavaScript(
          `window.location.href = ${JSON.stringify(targetUrl)}; true;`,
        );
      } else {
        openExternal(targetUrl, "popup");
      }
    },
    [isServerUrl, openExternal],
  );

  const onLoadStart = useCallback(
    ({ nativeEvent }: WebViewNavigationEvent) => {
      const load = loadRef.current;
      if (!load) return;
      loadRef.current = {
        id: nextLogId(),
        startedAt: performance.now(),
        retry: load.retry && load.endedAt === undefined,
      };
      if (!loadRef.current.retry) {
        log(
          `WebView #${loadRef.current.id} loading ${nativeEvent.url} auth=${!!basicAuthCredential}`,
        );
      }
    },
    [basicAuthCredential],
  );

  const onLoadEnd = useCallback(
    ({ nativeEvent }: WebViewNavigationEvent | WebViewErrorEvent) => {
      const load = loadRef.current;
      if (!load || load.endedAt !== undefined) return;
      load.endedAt = Date.now();
      // Android can send this before a load error. Only "online" confirms live data.
      if (load.startedAt !== undefined && !load.retry) {
        log(
          `WebView #${load.id} finished loading ${nativeEvent.url} in ${elapsedMs(load.startedAt)} ms`,
        );
      }
    },
    [],
  );

  const onNavigationStateChange = useCallback((navState: WebViewNavigation) => {
    canGoBackRef.current = navState.canGoBack;
  }, []);

  const LayoutMemoized = useMemo(
    () => (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <Animated.View style={{ flex: 1, opacity: contFade }}>
          {webViewKey > 0 && (
            <WebView
              testID="mainWebView"
              basicAuthCredential={basicAuthCredential}
              source={{ uri: activeServer?.url || "" }}
              injectedJavaScript={`
              window.evccAppCapabilities = ["download"];
              ${safeAreaJs(insets)}
              if (!navigator.vibrate) {
                navigator.vibrate = function(pattern) {
                  if (pattern === 0 || (Array.isArray(pattern) && pattern.length === 0)) {
                    return true;
                  }
                  window.ReactNativeWebView.postMessage(JSON.stringify({ type: "vibrate", pattern: pattern }));
                  return true;
                };
              }
              ${webViewModuleErrorJs}
              ${webViewPageInfoJs}
            `}
              style={{ flex: 1 }}
              // Fresh WebView per server avoids leaking cookies/auth across servers.
              key={`${activeServer?.url}#${webViewKey}`}
              bounces={false}
              // macOS has no software keyboard, so the form accessory bar only covers the nav
              hideKeyboardAccessoryView={isIosAppOnMac}
              // Android passes the string to native unconverted and crashes
              decelerationRate={Platform.OS === "ios" ? "normal" : undefined}
              ref={webViewRef}
              overScrollMode="never"
              setBuiltInZoomControls={false}
              applicationNameForUserAgent={USER_AGENT}
              onLoadStart={onLoadStart}
              onLoadEnd={onLoadEnd}
              onError={({ nativeEvent }) => {
                const tls =
                  nativeEvent.description?.startsWith("SSL error: ") ?? false;
                log(
                  `WebView failed to load ${nativeEvent.url} (${nativeEvent.domain} ${nativeEvent.code}) tls=${tls} ${nativeEvent.description}`,
                );
                setOffline("load error");
              }}
              onHttpError={({ nativeEvent }) => {
                log(
                  `WebView HTTP ${nativeEvent.statusCode} from ${nativeEvent.url} (${nativeEvent.description})`,
                );
                setOffline("HTTP error");
              }}
              onContentProcessDidTerminate={() => {
                log("WebView process terminated");
                setOffline("process terminated");
              }}
              onRenderProcessGone={({ nativeEvent }) => {
                log(
                  `WebView process terminated didCrash=${nativeEvent.didCrash}`,
                );
                canGoBackRef.current = false;
                loadRef.current = undefined;
                setOffline("process terminated");
                retry("WebView terminated");
              }}
              onMessage={handleMessage}
              onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
              onOpenWindow={onOpenWindow}
              // web UI opens windows after async work too, all routed through onOpenWindow
              javaScriptCanOpenWindowsAutomatically
              onNavigationStateChange={onNavigationStateChange}
            />
          )}
        </Animated.View>
        <Animated.View
          style={{
            ...styles.overlay,
            opacity: loadFade,
            transform: [{ scale: loadScale }],
            pointerEvents: isConnected ? "none" : "auto",
            paddingLeft: insets.left,
            paddingRight: insets.right,
            backgroundColor: colors.background,
          }}
        >
          <View
            style={{
              flex: 1,
              justifyContent: "center",
              alignItems: "center",
              gap: 24,
              paddingHorizontal: 32,
            }}
          >
            {problem ? (
              <View style={{ gap: 8 }}>
                <AppText
                  testID={`connectionProblem-${problem.type}`}
                  variant="s1"
                  style={{ textAlign: "center" }}
                >
                  {t(`connection.${problem.type}.title`, problem)}
                </AppText>
                <AppText color="hint" style={{ textAlign: "center" }}>
                  {t(`connection.${problem.type}.hint`)}
                </AppText>
              </View>
            ) : (
              <AppText color="hint">{t("servers.search.searching")}</AppText>
            )}
            {/* failed logins aren't retried automatically */}
            <View
              style={{ opacity: problem?.type === "auth" && !probing ? 0 : 1 }}
            >
              {!overlayHidden && <Spinner />}
            </View>
            {/* retrying early doesn't lift a rate limit */}
            {problem && problem.type !== "rateLimited" && (
              <RetryLink probing={probing} onPress={retryManually} />
            )}
          </View>
          <View
            style={{
              paddingTop: 32,
              paddingBottom: Math.max(insets.bottom, 32),
            }}
          >
            <TextLink onPress={openSettings} testID="changeServerOffline">
              {t("servers.changeServer")}
            </TextLink>
          </View>
        </Animated.View>
      </View>
    ),
    [
      activeServer?.url,
      basicAuthCredential,
      webViewKey,
      contFade,
      loadFade,
      loadScale,
      isConnected,
      overlayHidden,
      problem,
      probing,
      retryManually,
      onLoadStart,
      onLoadEnd,
      setOffline,
      retry,
      onShouldStartLoadWithRequest,
      onOpenWindow,
      onNavigationStateChange,
      handleMessage,
      openSettings,
      colors,
      t,
      insets,
    ],
  );

  if (!activeServer?.url) {
    return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  }

  return (
    <>
      {LayoutMemoized}
      <SharedFileMarker file={downloadedFile} />
    </>
  );
}

// Hides on tap and fades in a while after that attempt, so the user isn't
// invited to hammer the server. Keeps its space to avoid layout jumps.
function RetryLink({
  probing,
  onPress,
}: {
  probing: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);
  const [shown, setShown] = useState(false);
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!probing) setPending(false);
  }, [probing]);
  useEffect(() => {
    setShown(false);
    opacity.setValue(0);
    if (pending) return;
    const id = setTimeout(() => {
      setShown(true);
      Animated.timing(opacity, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }).start();
    }, 5000);
    return () => clearTimeout(id);
  }, [pending, opacity]);
  const press = useCallback(() => {
    setPending(true);
    onPress();
  }, [onPress]);
  return (
    <Animated.View
      style={{ alignSelf: "stretch", opacity }}
      pointerEvents={shown ? "auto" : "none"}
    >
      <TextLink testID={shown ? "connectionRetry" : undefined} onPress={press}>
        {t("connection.retry")}
      </TextLink>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
  },
});
