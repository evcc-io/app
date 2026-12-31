import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  testLegacyServerConfig,
  testServersWithoutId,
} from "helper/launchArguments";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  PropsWithChildren,
} from "react";
import * as Linking from "expo-linking";
import { BasicAuth, NewServer, Server } from "types";
import { sameServer } from "utils/server";
import { syncWidgetServers } from "utils/widgetSync";
import { errorDetails, log } from "utils/log";
import {
  storeActiveServer,
  addServer as storageAddServer,
  updateServer as storageUpdateServer,
  removeServer as storageRemoveServer,
  loadServers,
  loadActiveServer,
} from "utils/storage";

// Create a context
const AppContext = createContext({
  activeServer: undefined as Server | undefined,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  setActiveServer: async (_server?: Server) => {},
  servers: [] as Server[],
  isLoading: true,
  addServer: async (server: NewServer): Promise<Server> => ({
    ...server,
    id: "",
  }),
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  updateServer: async (_server: NewServer, _index: number) => {},
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  removeServer: async (_index: number) => {},
  // webview path a deep link wants to open (e.g. "/forecast"); MainScreen consumes it
  targetPath: undefined as string | undefined,
  clearTargetPath: () => {},
});

// Provider component
export const AppProvider = ({ children }: PropsWithChildren) => {
  const [activeServer, setActiveServerState] = useState<Server | undefined>();
  const [servers, setServers] = useState<Server[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [targetPath, setTargetPath] = useState<string>();
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);

  // Load the URL from AsyncStorage on startup
  useEffect(() => {
    let phase = "load saved servers";
    (async () => {
      // needed for e2e migration test
      if (testLegacyServerConfig()) {
        // seed the literal keys the pre-multi-server app wrote, so the
        // migration test guards the real key names rather than the enum
        await AsyncStorage.setMany({
          serverUrl: "http://localhost:7080",
          basicAuth: JSON.stringify({
            username: "admin",
            password: "secret",
            required: true,
          } satisfies BasicAuth),
        });
      }

      // needed for e2e migration test
      if (testServersWithoutId()) {
        // literal schema from before servers had ids
        const servers = [
          { title: "Local", url: "http://localhost:7070/", basicAuth: {} },
          {
            title: "Local Auth",
            url: "http://localhost:7080/",
            basicAuth: {
              username: "admin",
              password: "secret",
              required: true,
            },
          },
          { title: "Demo", url: "https://demo.evcc.io/", basicAuth: {} },
        ];
        await AsyncStorage.setMany({
          servers: JSON.stringify(servers),
          activeServer: JSON.stringify(servers[1]),
        });
      }

      const loadedServers = await loadServers();
      log(`Loaded servers count=${loadedServers.length}`);
      phase = "load active server";
      const stored = await loadActiveServer();
      // take the active server from the list: a copy stored before servers
      // had ids doesn't carry one
      const matchingServer = loadedServers.find((s) => sameServer(s, stored));
      const active = matchingServer ?? loadedServers[0];
      if (stored && !matchingServer) {
        log(
          `Saved selection #${stored.id} missing from server list (${stored.url})`,
        );
      }
      phase = "save active server";
      await saveActiveServer(active);
      setServers(loadedServers);
      setIsLoading(false);
    })().catch((error: unknown) => {
      log(`Could not ${phase} (${errorDetails(error)})`);
      throw error;
    });
  }, []);

  // Keep the iOS widget's shared App Group in sync with the server list.
  useEffect(() => {
    if (!isLoading) syncWidgetServers(servers, activeServer);
  }, [servers, activeServer, isLoading]);

  // Capture incoming deep links (cold start + while running).
  useEffect(() => {
    Linking.getInitialURL().then((url) => url && setPendingUrl(url));
    const sub = Linking.addEventListener("url", ({ url }) =>
      setPendingUrl(url),
    );
    return () => sub.remove();
  }, []);

  // Process a widget deep link once servers are loaded: switch to the matching
  // server and ask MainScreen to open the target page.
  // `evcc://forecast?server=<id>` or `evcc://loadpoint?server=<id>&lp=<n>`.
  useEffect(() => {
    if (!pendingUrl || isLoading) return;
    const { hostname, queryParams } = Linking.parse(pendingUrl);
    if (hostname === "server") log("Server setup link opened");
    if (hostname === "forecast" || hostname === "loadpoint") {
      const id = queryParams?.["server"];
      if (typeof id === "string") {
        const match = servers.find((s) => s.id === id);
        if (match && !sameServer(match, activeServer)) setActiveServer(match);
      }
      if (hostname === "loadpoint") {
        const lp = queryParams?.["lp"];
        setTargetPath(typeof lp === "string" ? `/?lp=${lp}` : "/");
      } else {
        setTargetPath("/forecast");
      }
    }
    setPendingUrl(null);
  }, [pendingUrl, isLoading, servers, activeServer]);

  const saveActiveServer = async (server?: Server) => {
    setActiveServerState(server);
    await storeActiveServer(server);
  };

  const setActiveServer = async (server?: Server) => {
    await saveActiveServer(server);
    if (server) log(`Selected server #${server.id}`);
    else log("Active server cleared");
  };

  const addServer = async (server: NewServer) => {
    // ignore duplicates — double-taps and repeated deep links otherwise add
    // the same server twice
    const existing = await loadServers();
    const saved =
      existing.find((s) => sameServer(s, server)) ??
      (await storageAddServer(server));
    setServers(await loadServers());
    return saved;
  };

  const updateServer = async (server: NewServer, index: number) => {
    const updated = await storageUpdateServer(server, index);
    setServers(await loadServers());
    if (activeServer?.id === updated.id) await setActiveServer(updated);
  };

  const removeServer = async (index: number) => {
    const removedServer = await storageRemoveServer(index);
    const remaining = await loadServers();
    setServers(remaining);

    if (sameServer(activeServer, removedServer)) {
      await setActiveServer(remaining.length > 0 ? remaining[0] : undefined);
    }
  };

  return (
    <AppContext.Provider
      value={{
        activeServer,
        setActiveServer,
        servers,
        isLoading,
        addServer,
        updateServer,
        removeServer,
        targetPath,
        clearTargetPath: () => setTargetPath(undefined),
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useAppContext = () => useContext(AppContext);
