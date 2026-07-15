import axios from "axios";
import { useAuthStore } from "./store/authStore";

// Default to localhost so the Expo dev client (with adb reverse) reaches the local Django server.
// If you want a different host (device on LAN), set `EXPO_PUBLIC_API_BASE_URL` in your environment.
const DEFAULT_DEV_API_BASE_URL = "http://localhost:8000/api";

function normalizeApiBaseUrl(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  return trimmed.endsWith("/api") ? trimmed : `${trimmed}/api`;
}

const resolvedApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL
  ? normalizeApiBaseUrl(process.env.EXPO_PUBLIC_API_BASE_URL)
  : DEFAULT_DEV_API_BASE_URL;

const resolvedApiOrigin = resolvedApiBaseUrl.replace(/\/api$/, "");

function normalizeMediaUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed || /^(null|undefined)$/i.test(trimmed)) return "";

  if (trimmed.startsWith("/media/")) {
    return `${resolvedApiOrigin}${trimmed}`;
  }

  try {
    const parsed = new URL(trimmed);
    if (!parsed.pathname.startsWith("/media/")) {
      return value;
    }

    return `${resolvedApiOrigin}${parsed.pathname}${parsed.search}`;
  } catch {
    return value;
  }
}

function normalizeMediaPayload<T>(value: T): T {
  if (typeof value === "string") {
    return normalizeMediaUrl(value) as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => normalizeMediaPayload(item)) as T;
  }

  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      normalizeMediaPayload(item),
    ]);

    return Object.fromEntries(entries) as T;
  }

  return value;
}

function toWebSocketOrigin(origin: string) {
  if (origin.startsWith("https://")) {
    return `wss://${origin.slice("https://".length)}`;
  }
  if (origin.startsWith("http://")) {
    return `ws://${origin.slice("http://".length)}`;
  }
  return origin;
}

const WEBSOCKET_AUTH_SUBPROTOCOL = "campusmatch.jwt";
const WEBSOCKET_AUTH_TOKEN_PREFIX = `${WEBSOCKET_AUTH_SUBPROTOCOL}.`;

export function getChatWebSocketUrl(matchId: string) {
  const wsOrigin = toWebSocketOrigin(resolvedApiOrigin);
  return `${wsOrigin}/ws/chat/${matchId}/`;
}

export function getNotificationsWebSocketUrl() {
  const wsOrigin = toWebSocketOrigin(resolvedApiOrigin);
  return `${wsOrigin}/ws/notifications/`;
}

export function createAuthenticatedWebSocket(url: string, accessToken: string) {
  return new WebSocket(url, [
    WEBSOCKET_AUTH_SUBPROTOCOL,
    `${WEBSOCKET_AUTH_TOKEN_PREFIX}${accessToken}`,
  ]);
}

export const api = axios.create({
  baseURL: resolvedApiBaseUrl,
  timeout: 10000,
});

type RetriableRequestConfig = {
  _retry?: boolean;
  headers?: Record<string, string>;
};

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  const { refreshToken, setTokens, clearTokens } = useAuthStore.getState();

  if (!refreshToken) {
    clearTokens();
    return null;
  }

  refreshPromise = (async () => {
    try {
      // Use a plain axios call to avoid interceptor recursion on refresh requests.
      const response = await axios.post(`${resolvedApiBaseUrl}/auth/refresh/`, {
        refresh: refreshToken,
      });

      const nextAccess = response?.data?.access;
      const nextRefresh = response?.data?.refresh;
      if (!nextAccess || typeof nextAccess !== "string") {
        clearTokens();
        return null;
      }

      setTokens(nextAccess, typeof nextRefresh === "string" ? nextRefresh : refreshToken);
      return nextAccess;
    } catch {
      clearTokens();
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

api.interceptors.request.use(
  async (config) => {
    const token = useAuthStore.getState().accessToken;

    if (token) {
      config.headers = config.headers ?? {};
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => {
    response.data = normalizeMediaPayload(response.data);
    return response;
  },
  async (error) => {
    const originalRequest = error?.config as RetriableRequestConfig | undefined;
    const status = error?.response?.status;

    if (!originalRequest || status !== 401 || originalRequest._retry) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;

    const nextAccess = await refreshAccessToken();
    if (!nextAccess) {
      return Promise.reject(error);
    }

    originalRequest.headers = {
      ...(originalRequest.headers || {}),
      Authorization: `Bearer ${nextAccess}`,
    };

    return api(originalRequest);
  }
);
