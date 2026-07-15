import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

function decodeBase64Ascii(input: string): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
  let str = "";
  let c1 = 0;
  let c2 = 0;
  let c3 = 0;
  let e1 = 0;
  let e2 = 0;
  let e3 = 0;
  let e4 = 0;
  let i = 0;

  while (i < input.length) {
    e1 = chars.indexOf(input.charAt(i++));
    e2 = chars.indexOf(input.charAt(i++));
    e3 = chars.indexOf(input.charAt(i++));
    e4 = chars.indexOf(input.charAt(i++));

    c1 = (e1 << 2) | (e2 >> 4);
    c2 = ((e2 & 15) << 4) | (e3 >> 2);
    c3 = ((e3 & 3) << 6) | e4;

    str += String.fromCharCode(c1);
    if (e3 !== 64) str += String.fromCharCode(c2);
    if (e4 !== 64) str += String.fromCharCode(c3);
  }

  return str;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const normalized = `${base64}${"=".repeat((4 - (base64.length % 4)) % 4)}`;
    const json = globalThis.atob ? globalThis.atob(normalized) : decodeBase64Ascii(normalized);
    return json ? (JSON.parse(json) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function extractUserIdFromToken(token: string | null): string | null {
  if (!token) return null;
  const payload = decodeJwtPayload(token);
  const raw = payload?.user_id ?? payload?.sub ?? payload?.id;
  return typeof raw === "string" || typeof raw === "number" ? String(raw) : null;
}

type AuthState = {
  accessToken: string | null;
  refreshToken: string | null;
  authUserId: string | null;
  rememberSession: boolean;
  hasHydrated: boolean;
  setTokens: (access: string, refresh: string, rememberSession?: boolean) => void;
  clearTokens: () => void;
  setHasHydrated: (hasHydrated: boolean) => void;
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      refreshToken: null,
      authUserId: null,
      rememberSession: true,
      hasHydrated: false,
      setTokens: (access, refresh, rememberSession = true) =>
        set({
          accessToken: access,
          refreshToken: refresh,
          authUserId: extractUserIdFromToken(access),
          rememberSession,
        }),
      clearTokens: () =>
        set({
          accessToken: null,
          refreshToken: null,
          authUserId: null,
        }),
      setHasHydrated: (hasHydrated) => set({ hasHydrated }),
    }),
    {
      name: "campusmatch-auth-store",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        rememberSession: state.rememberSession,
        ...(state.rememberSession
          ? {
              authUserId: state.authUserId,
              accessToken: state.accessToken,
              refreshToken: state.refreshToken,
            }
          : {}),
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);