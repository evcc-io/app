import axios, { AxiosRequestConfig } from "axios";
import { t } from "i18next";
import { getNetworkStateAsync } from "expo-network";
import { USER_AGENT } from "./constants";
import { NewServer } from "types";
import { log } from "utils/log";

const AXIOS_OPTIONS: AxiosRequestConfig = {
  timeout: 10000,
  headers: { "User-Agent": USER_AGENT },
};

export function cleanServerUrl(url: string) {
  const trimmed = url.trim();
  const scheme = trimmed.match(/^https?:\/\//i)?.[0];
  let result = scheme
    ? scheme.toLowerCase() + trimmed.slice(scheme.length)
    : `http://${trimmed}`;
  if (!result.endsWith("/")) {
    result += "/";
  }
  return result;
}

function requestOptions(server: NewServer): AxiosRequestConfig {
  const options: AxiosRequestConfig = { ...AXIOS_OPTIONS };
  if (server.basicAuth) {
    const { username, password } = server.basicAuth;
    if (username && password) {
      options.auth = { username, password };
    }
  }
  return options;
}

export type ConnectionProblem =
  | {
      type:
        | "offline" // device has no network at all
        | "unreachable"
        | "timeout"
        | "auth"
        | "rateLimited"
        | "remoteOffline"
        | "websocket"; // page loads, live connection doesn't
    }
  | { type: "httpError"; status: number };

// Single request to explain why the web UI can't connect. Basic auth is sent
// upfront, so a wrong password costs one failed login, not a WebView retry loop.
export async function probeServer(
  server: NewServer,
): Promise<ConnectionProblem | undefined> {
  if ((await getNetworkStateAsync()).isConnected === false) {
    return { type: "offline" };
  }
  const start = Date.now();
  let response;
  try {
    response = await axios.get<string>(server.url, {
      ...requestOptions(server),
      validateStatus: () => true,
    });
  } catch {
    // Android reports timeouts as generic network errors, so measure instead
    const timeout = Date.now() - start >= 0.9 * AXIOS_OPTIONS.timeout!;
    return { type: timeout ? "timeout" : "unreachable" };
  }

  const { status, data } = response;
  if (status < 400) return undefined;
  // An opted-in auth proxy may serve its login page with 401 or 403
  if (server.externalAuth && (status === 401 || status === 403))
    return undefined;
  if (status === 401) return { type: "auth" };
  if (status === 429) return { type: "rateLimited" };
  // evcc.cloud: no tunnel from the evcc instance
  if (status === 502 && String(data).includes("instance offline")) {
    return { type: "remoteOffline" };
  }
  return { type: "httpError", status };
}

// undefined: don't retry automatically, wait for the user
export function retryDelay(
  problem: ConnectionProblem | undefined,
  attempt: number,
): number | undefined {
  if (problem?.type === "auth") return undefined;
  // evcc blocks remote logins for a minute after too many failures
  const min = problem?.type === "rateLimited" ? 60_000 : 5_000;
  const delay = Math.max(min, Math.min(5_000 * 2 ** attempt, 60_000));
  return delay * (0.8 + Math.random() * 0.4); // jitter, avoid synchronized retries
}

export async function verifyEvccServer(server: NewServer) {
  const options = requestOptions(server);

  // an auth proxy answers with a login page (302 to the IdP, 401/403 or a
  // same-host form) instead of evcc; without a browser session only
  // reachability can be checked
  if (server.externalAuth) {
    options.validateStatus = () => true;
  }

  let response;
  try {
    response = await axios.get(server.url, options);
  } catch (error) {
    const status = axios.isAxiosError(error)
      ? error.response?.status
      : undefined;
    log(
      status
        ? `Server verification failed (HTTP ${status})`
        : "Server verification failed",
      String(error),
    );
    if (status === 401) {
      if (!options.auth) {
        throw Object.assign(new Error(t("servers.manually.loginRequired")), {
          loginRequired: true,
        });
      }
      throw new Error(t("servers.manually.missingOrWrongAuthentication"));
    }
    throw new Error(t("servers.manually.serverNotAvailable"));
  }

  // check if response is from evcc
  const finalUrl = response.request.responseURL;
  const { data } = response;
  if (server.externalAuth && !String(data).includes("evcc-app-compatible")) {
    return server.url;
  }
  if (!data.includes("evcc-app-compatible")) {
    if (data.includes("evcc")) {
      log("Incompatible evcc server");
      throw new Error(t("servers.manually.serverIncompatible"));
    } else {
      log("Not an evcc server");
      throw new Error(t("servers.manually.checkAdress"));
    }
  }
  log("Server verified");
  return finalUrl;
}

export function getTitle(server: NewServer): string {
  const url = new URL(server.url);
  let host = url.host;
  for (const s of [`:${url.port}`, ".local.", ".fritz.box"]) {
    if (host.endsWith(s)) {
      host = host.slice(0, -1 * s.length);
    }
  }

  return host;
}

export async function fetchTitle(server: NewServer) {
  try {
    const resp = await axios.get(
      `${server.url}/api/state?jq=.siteTitle`,
      AXIOS_OPTIONS,
    );

    return await resp.data;
  } catch {}
}

export async function fetchOrGetTitle(server: NewServer) {
  const title = await fetchTitle(server);
  return title ? title : getTitle(server);
}

export function sameServer(s1?: NewServer, s2?: NewServer) {
  return s1 && s2 && s1.url === s2.url;
}
