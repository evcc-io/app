import { useCallback, useEffect, useRef, useState } from "react";
import * as ServiceDiscovery from "@inthepocket/react-native-service-discovery";
import { Alert, Animated, Easing, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import IconHome from "@material-symbols/svg-400/rounded/home.svg";
import IconSearchOff from "@material-symbols/svg-400/rounded/search_off.svg";
import IconCheck from "@material-symbols/svg-400/rounded/check.svg";
import IconCheckCircle from "@material-symbols/svg-400/rounded/check_circle-fill.svg";
import { useTranslation } from "react-i18next";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { NewServer, RootStackParamList } from "types";
import { useAppContext } from "components/AppContext";
import {
  fetchTitle,
  getTitle,
  networkDetails,
  sameServer,
  verifyEvccServer,
} from "utils/server";
import AppText from "components/AppText";
import Button from "components/Button";
import TextLink from "components/TextLink";
import ServerCard from "components/ServerCard";
import ServerEntry from "components/ServerEntry";
import SearchPulse from "components/SearchPulse";
import StatusCircle from "components/StatusCircle";
import { useThemeColors } from "utils/theme";
import { testingEnvironment } from "helper/launchArguments";
import { elapsedMs, errorDetails, log, nextLogId } from "utils/log";

const SEARCH_DURATION = 60 * 1000;
const DISCOVERY_PROTOCOLS = ["http", "https"];

function toServer(service: ServiceDiscovery.Service): NewServer {
  const scheme = service.type === "_http._tcp." ? "http" : "https";
  const hostName = service.hostName.replace(/\.$/, "");
  const port =
    service.port === 80 || service.port === 443 ? "" : `:${service.port}`;
  return { url: `${scheme}://${hostName}${port}`, basicAuth: {} };
}

export default function SearchServerScreen({
  navigation,
}: NativeStackScreenProps<RootStackParamList, "SearchServer">) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { addServer, setActiveServer } = useAppContext();

  const [found, setFound] = useState<NewServer[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [finished, setFinished] = useState(false);
  const [notPossible, setNotPossible] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [scan, setScan] = useState(() => ({
    scanId: nextLogId(),
    trigger: "initial",
  }));
  const badgeProgress = useRef(new Animated.Value(0)).current;

  const scanNetwork = useCallback(() => {
    setScan({ scanId: nextLogId(), trigger: "retry" });
  }, []);

  useEffect(() => {
    const label = `mDNS scan #${scan.scanId}`;
    const startedAt = performance.now();
    const discoveredServers = new Map<string, NewServer>();
    let servicesWithoutHost = 0;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    log(
      `${label} started (${scan.trigger}, ${DISCOVERY_PROTOCOLS.join("/")}, ${SEARCH_DURATION / 1000}s timeout)`,
    );
    void networkDetails().then(({ description }) => {
      if (!stopped) log(`${label} on ${description}`);
    });

    setNotPossible(false);
    setFinished(false);
    setFound([]);
    setSelectedIndex(0);

    // prefix match: mDNS renames conflicting instances ("evcc (2)", "evcc @ host")
    const isEvcc = (service: ServiceDiscovery.Service) =>
      service.name.toLowerCase().startsWith("evcc");

    function showServer(server: NewServer, title?: string) {
      // Ignore lookups from a previous scan or a service that has since disappeared.
      if (stopped || discoveredServers.get(server.url) !== server) return;
      try {
        server.title = title || getTitle(server);
      } catch (error) {
        discoveredServers.delete(server.url);
        log(`${label} could not prepare server (${errorDetails(error)})`);
        return;
      }
      setFound((found) => [...found, server]);
    }

    const foundListener = ServiceDiscovery.addEventListener(
      "serviceFound",
      async (service) => {
        if (stopped || !isEvcc(service)) return;
        if (!service.hostName) {
          servicesWithoutHost++;
          return;
        }
        const server = toServer(service);
        if (discoveredServers.has(server.url)) return;
        discoveredServers.set(server.url, server);
        const addresses = service.addresses.join(", ");
        log(
          `${label} found ${server.url} (${addresses || "no addresses"}) port=${service.port} hasInternalUrl=${!!service.txt?.["internal_url"]} hasExternalUrl=${!!service.txt?.["external_url"]}`,
        );
        showServer(server, await fetchTitle(server));
      },
    );

    const lostListener = ServiceDiscovery.addEventListener(
      "serviceLost",
      (service) => {
        if (stopped || !isEvcc(service) || !service.hostName) return;
        const server = toServer(service);
        if (!discoveredServers.delete(server.url)) return;
        log(`${label} lost ${server.url}`);
        setFound((found) => found.filter((f) => !sameServer(f, server)));
      },
    );

    function stop(reason: string) {
      if (stopped) return;
      stopped = true;
      const ready = [...discoveredServers.values()].filter(
        (server) => server.title !== undefined,
      ).length;
      log(
        `${label} ${reason} after ${elapsedMs(startedAt)} ms, ${ready} of ${discoveredServers.size} servers ready withoutHost=${servicesWithoutHost}`,
      );
      clearTimeout(timeout);
      foundListener.remove();
      lostListener.remove();
      for (const protocol of DISCOVERY_PROTOCOLS) {
        ServiceDiscovery.stopSearch(protocol).catch((error: unknown) => {
          log(`${label} could not stop ${protocol} (${errorDetails(error)})`);
        });
      }
    }

    async function start(protocol: string) {
      try {
        await ServiceDiscovery.startSearch(protocol);
      } catch (error) {
        if (stopped) return;
        stop(`failed to start ${protocol} (${errorDetails(error)})`);
        setNotPossible(true);
      }
    }

    void Promise.all(DISCOVERY_PROTOCOLS.map(start)).then(() => {
      if (stopped) return;
      timeout = setTimeout(() => {
        // Keep late discoveries selectable even if their title request is pending.
        for (const server of discoveredServers.values()) {
          if (server.title === undefined) showServer(server);
        }
        stop("finished");
        setFinished(true);
      }, SEARCH_DURATION);
    });

    return () => stop("stopped");
  }, [scan]);

  // success badge pop-in once the first instance appears
  const hasResult = found.length > 0;
  useEffect(() => {
    if (!hasResult || testingEnvironment()) {
      badgeProgress.setValue(hasResult ? 1 : 0);
      return;
    }
    Animated.timing(badgeProgress, {
      toValue: 1,
      duration: 350,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [hasResult, badgeProgress]);

  const connect = useCallback(
    async (server: NewServer) => {
      setConnecting(true);
      try {
        const finalUrl = await verifyEvccServer(
          server,
          `discovery #${scan.scanId}`,
        );
        await setActiveServer(await addServer({ ...server, url: finalUrl }));
      } catch (error) {
        Alert.alert((error as Error).message);
      } finally {
        setConnecting(false);
      }
    },
    [addServer, setActiveServer, scan.scanId],
  );

  const goBack = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    }
  }, [navigation]);

  const manualEntry = useCallback(() => {
    navigation.navigate("AddServer");
  }, [navigation]);

  const selected = found[selectedIndex] ?? found[0];
  const multi = found.length > 1;

  return (
    <View
      style={{
        flex: 1,
        paddingHorizontal: 24,
        backgroundColor: colors.background,
      }}
    >
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            width: "100%",
            maxWidth: 480,
            alignSelf: "center",
          }}
          showsVerticalScrollIndicator={false}
        >
          {notPossible || (finished && !hasResult) ? (
            <>
              <View
                style={{
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <StatusCircle color={colors.surface}>
                  <IconSearchOff
                    width={60}
                    height={60}
                    fill={colors.textHint}
                  />
                </StatusCircle>
                <AppText style={{ textAlign: "center" }}>
                  {t(
                    notPossible
                      ? "servers.search.notAvailable"
                      : "servers.search.nothingFound",
                  )}
                </AppText>
              </View>
              <View style={{ paddingBottom: 8, gap: 12 }}>
                <Button onPress={manualEntry} testID="searchManualEntry">
                  {t("servers.manually.specify")}
                </Button>
                {!notPossible ? (
                  <Button
                    variant="outline"
                    onPress={scanNetwork}
                    testID="searchRetry"
                  >
                    {t("servers.search.tryAgain")}
                  </Button>
                ) : null}
                <TextLink onPress={goBack} testID="searchCancel">
                  {t("servers.search.cancel")}
                </TextLink>
              </View>
            </>
          ) : hasResult ? (
            <>
              <View
                style={{
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "center",
                }}
                testID="searchResult"
              >
                <Animated.View
                  style={{
                    opacity: badgeProgress,
                    transform: [
                      {
                        scale: badgeProgress.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.4, 1],
                        }),
                      },
                    ],
                  }}
                >
                  <StatusCircle color={colors.primary}>
                    <IconCheck width={72} height={72} fill={colors.onPrimary} />
                  </StatusCircle>
                </Animated.View>
                <AppText variant="h3" style={{ textAlign: "center" }}>
                  {multi
                    ? t("servers.search.foundMany", { count: found.length })
                    : t("servers.search.foundOne")}
                </AppText>
                {multi ? (
                  <AppText
                    color="hint"
                    style={{ fontSize: 14, marginTop: 8, textAlign: "center" }}
                  >
                    {t("servers.search.selectHelper")}
                  </AppText>
                ) : null}
                <View style={{ alignSelf: "stretch", marginTop: 28, gap: 10 }}>
                  {found.map((server, index) => {
                    const isSelected = index === selectedIndex;
                    return (
                      <ServerCard
                        key={server.url ?? `server-${index}`}
                        selected={multi && isSelected}
                      >
                        <ServerEntry
                          title={server.title}
                          url={server.url}
                          leftIcon={
                            multi && isSelected ? (
                              <IconCheckCircle
                                width={24}
                                height={24}
                                fill={colors.primary}
                              />
                            ) : (
                              <IconHome
                                width={24}
                                height={24}
                                fill={colors.text}
                              />
                            )
                          }
                          onPress={
                            multi ? () => setSelectedIndex(index) : undefined
                          }
                        />
                      </ServerCard>
                    );
                  })}
                </View>
              </View>
              <View style={{ paddingBottom: 8 }}>
                <Button
                  loading={connecting}
                  onPress={() => selected && connect(selected)}
                  testID="searchConnect"
                >
                  {t("servers.search.connect")}
                </Button>
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "center",
                    gap: 20,
                    marginTop: 12,
                  }}
                >
                  <TextLink onPress={scanNetwork} testID="searchRetry">
                    {t("servers.search.tryAgain")}
                  </TextLink>
                  <TextLink onPress={manualEntry} testID="searchManualEntry">
                    {t("servers.manually.specify")}
                  </TextLink>
                </View>
              </View>
            </>
          ) : (
            <>
              <View
                style={{
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "center",
                }}
                testID="searchInProgress"
              >
                <SearchPulse />
                <AppText
                  variant="h3"
                  style={{ marginTop: 36, textAlign: "center" }}
                >
                  {t("servers.search.inProgress")}
                </AppText>
                <AppText
                  color="hint"
                  style={{ marginTop: 8, textAlign: "center" }}
                >
                  {t("servers.search.hint")}
                </AppText>
              </View>
              <View style={{ paddingBottom: 8 }}>
                <Button
                  variant="outline"
                  status="basic"
                  onPress={goBack}
                  testID="searchCancel"
                >
                  {t("servers.search.cancel")}
                </Button>
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
