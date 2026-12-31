import axios, { type AxiosRequestConfig, type AxiosResponse } from "axios";
import { t } from "i18next";
import { getNetworkStateAsync, type NetworkState } from "expo-network";
import { USER_AGENT } from "./constants";
import { NewServer } from "types";
import { elapsedMs, errorDetails, log, nextLogId } from "utils/log";

const AXIOS_OPTIONS: AxiosRequestConfig = {
  timeout: 10000,
  headers: { "User-Agent": USER_AGENT },
};

export function httpUrl(url?: string) {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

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

function responseInfo(url: string, response?: AxiosResponse) {
  if (!response) return "no response";
  const auth = response.headers?.["www-authenticate"] ?? "none";
  let info = `HTTP ${response.status} requestedAuth=${auth}`;
  const target = response.request?.responseURL;
  if (target && target !== url) info += `, redirected to ${target}`;
  return info;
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

type ServerProbe = {
  problem?: ConnectionProblem;
  description: string;
  durationMs: number;
};

export function networkDescription({ type, isConnected }: NetworkState) {
  return `${type} connected=${isConnected}`;
}

export async function networkDetails() {
  try {
    const state = await getNetworkStateAsync();
    const description = networkDescription(state);
    return { isConnected: state.isConnected, description };
  } catch (error) {
    // An unavailable network state doesn't prevent an HTTP check.
    return {
      isConnected: undefined,
      description: `network check failed (${errorDetails(error)})`,
    };
  }
}

// Single request to explain why the web UI can't connect. Basic auth is sent
// upfront, so a wrong password costs one failed login, not a WebView retry loop.
export async function probeServer(server: NewServer): Promise<ServerProbe> {
  const { isConnected, description } = await networkDetails();
  if (isConnected === false) {
    return { problem: { type: "offline" }, description, durationMs: 0 };
  }

  const startedAt = performance.now();
  let response;
  try {
    response = await axios.get<string>(server.url, {
      ...requestOptions(server),
      validateStatus: () => true,
    });
  } catch (error) {
    const elapsed = elapsedMs(startedAt);
    // Android reports timeouts as generic network errors, so measure instead
    const timeout = elapsed >= 0.9 * AXIOS_OPTIONS.timeout!;
    return {
      problem: { type: timeout ? "timeout" : "unreachable" },
      description: `${errorDetails(error)}, ${description}`,
      durationMs: elapsed,
    };
  }

  return {
    problem: probeProblem(response),
    description: `${responseInfo(server.url, response)}, ${description}`,
    durationMs: elapsedMs(startedAt),
  };
}

function probeProblem(
  response: AxiosResponse<unknown>,
): ConnectionProblem | undefined {
  const { status, data } = response;
  if (status < 400) return undefined;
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

export async function verifyEvccServer(
  server: NewServer,
  source: "create" | "update" | "demo" | `discovery #${number}`,
): Promise<string> {
  const options = requestOptions(server);
  const id = nextLogId();
  log(
    `Verifying ${server.url} (#${id}, ${source}, ${AXIOS_OPTIONS.timeout} ms timeout) auth=${!!options.auth}`,
  );
  const startedAt = performance.now();

  let response;
  try {
    response = await axios.get<unknown>(server.url, options);
  } catch (error) {
    const response = axios.isAxiosError(error) ? error.response : undefined;
    log(
      `Server verification #${id} failed after ${elapsedMs(startedAt)} ms (${responseInfo(server.url, response)}, ${errorDetails(error)})`,
    );
    if (response?.status === 401) {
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
  const data = typeof response.data === "string" ? response.data : "";
  const info = `#${id} (${responseInfo(server.url, response)} in ${elapsedMs(startedAt)} ms)`;
  if (!data.includes("evcc-app-compatible")) {
    if (data.includes("evcc")) {
      log(`Incompatible evcc server ${info}`);
      throw new Error(t("servers.manually.serverIncompatible"));
    } else {
      log(`Not an evcc server ${info}, received ${typeof response.data}`);
      throw new Error(t("servers.manually.checkAdress"));
    }
  }
  log(`Server verified ${info}`);
  return response.request.responseURL;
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
    const { data } = await axios.get<unknown>(
      `${server.url}/api/state?jq=.siteTitle`,
      AXIOS_OPTIONS,
    );

    return typeof data === "string" ? data : undefined;
  } catch {
    return undefined;
  }
}

export function sameServer(s1?: NewServer, s2?: NewServer) {
  return s1 && s2 && s1.url === s2.url;
}
