import { useEffect, useRef } from "react";
import { AppStateStatus, AppState } from "react-native";
import { focusManager } from "@tanstack/react-query";

type Params = {
  hasHydrated: boolean;
  accessToken: string | null;
  authUserId: string | null;

  refreshNotifications: (reason?: string) => Promise<void>;
  refreshChatUnread: (
    userId: string,
    reason?: string
  ) => Promise<void>;
};

export function useAppStateSync({
  hasHydrated,
  accessToken,
  authUserId,
  refreshNotifications,
  refreshChatUnread,
}: Params) {
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) => {
      appStateRef.current = status;

      focusManager.setFocused(status === "active");

      if (
        status === "active" &&
        hasHydrated &&
        accessToken &&
        authUserId
      ) {
        void refreshNotifications("app_active");
        void refreshChatUnread(authUserId, "app_resume");
      }
    });

    return () => subscription.remove();
  }, [
    accessToken,
    authUserId,
    hasHydrated,
    refreshChatUnread,
    refreshNotifications,
    appStateRef,
  ]);

  return appStateRef;
}