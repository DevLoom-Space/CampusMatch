import { useCallback, useEffect, useRef } from "react";
import Constants from "expo-constants";
import { Platform } from "react-native";

import { saveExpoPushToken } from "@/src/api/auth";
import { getChatPushMatchId } from "@/src/navigation/chat-route-helpers";
import { openChatThreadFromPush as navigateToChatThreadFromPush } from "@/src/navigation/chat-thread-navigation";
import { handleNotificationResponseRouting } from "@/src/notifications/use-notification-response-routing";
import {
  getErrorMessage,
  isFirebaseInitializationError,
  wait,
} from "@/src/utils/errors";
import { PUSH_CONFIG } from "@/src/config/notifications";

type PushNotificationData = Record<string, unknown>;

type PushRouter = {
  push: (target: any) => void;
  replace: (target: any) => void;
};

type Params = {
  hasHydrated: boolean;
  accessToken: string | null;
  authUserId: string | null;
  pathnameRef: { current: string };
  router: PushRouter;
  refreshNotifications: (reason?: string) => Promise<void>;
  refreshChatUnread: (userId: string | null, reason?: string) => Promise<void>;
  incrementChatUnread: (matchId: string) => void;
  clearChatUnread: (matchId: string) => void;
  isChatThreadVisible: (matchId: string) => boolean;
  openIncomingCallScreen: (data: PushNotificationData, autoAnswer?: boolean) => void;
  openUserProfileScreen: (data: PushNotificationData) => boolean;
};

const PUSH_TOKEN_RETRY_DELAY_MS = PUSH_CONFIG.RETRY_DELAY_MS;

async function fetchExpoPushTokenWithRetry(
  Notifications: typeof import("expo-notifications"),
  projectId?: string
) {
  try {
    const response = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();

    return response.data;
  } catch (error) {
    if (isFirebaseInitializationError(error)) {
      throw error;
    }

    await wait(PUSH_TOKEN_RETRY_DELAY_MS);

    const response = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();

    return response.data;
  }
}

export function usePushNotificationBootstrap({
  hasHydrated,
  accessToken,
  authUserId,
  pathnameRef,
  router,
  refreshNotifications,
  refreshChatUnread,
  incrementChatUnread,
  clearChatUnread,
  isChatThreadVisible,
  openIncomingCallScreen,
  openUserProfileScreen,
}: Params) {
  const lastChatPushNavigationRef = useRef<{
    matchId: string;
    handledAt: number;
  } | null>(null);

  const openChatThreadFromPush = useCallback(
    (matchId: string) =>
      navigateToChatThreadFromPush({
        matchId,
        pathname: pathnameRef.current || "",
        router,
        clearChatUnread,
        lastChatPushNavigationRef,
        dedupeWindowMs: PUSH_CONFIG.CHAT_NAVIGATION_DEDUPE_MS,
      }),
    [clearChatUnread, router, pathnameRef]
  );

  useEffect(() => {
    let mounted = true;
    let receivedSub: { remove: () => void } | null = null;
    let responseSub: { remove: () => void } | null = null;
    let resolvedProjectId: string | undefined;

    const isExpoGo = Constants.executionEnvironment === "storeClient";

    const setupNotifications = async () => {
      if (!hasHydrated || !accessToken || isExpoGo || Platform.OS === "web") {
        return;
      }

      try {
        const Notifications = await import("expo-notifications");

        if (Platform.OS === "android") {
          await Notifications.setNotificationChannelAsync("calls", {
            name: "Calls",
            importance: Notifications.AndroidImportance.MAX,
            sound: "default",
            vibrationPattern: [0, 250, 250, 250],
            lockscreenVisibility:
              Notifications.AndroidNotificationVisibility.PUBLIC,
          });
        }

        await Notifications.setNotificationCategoryAsync("incoming-call", [
          { identifier: "answer", buttonTitle: "Answer" },
          {
            identifier: "decline",
            buttonTitle: "Decline",
            options: { isDestructive: true },
          },
        ]);

        Notifications.setNotificationHandler({
          handleNotification: async () => ({
            shouldShowAlert: true,
            shouldShowBanner: true,
            shouldShowList: true,
            shouldPlaySound: false,
            shouldSetBadge: true,
          }),
        });

        const permission = await Notifications.getPermissionsAsync();
        let status = permission.status;

        if (status !== "granted") {
          const requested = await Notifications.requestPermissionsAsync();
          status = requested.status;
        }

        if (status !== "granted" || !mounted) return;

        resolvedProjectId =
          Constants.expoConfig?.extra?.eas?.projectId ||
          Constants.easConfig?.projectId;

        const expoPushToken = await fetchExpoPushTokenWithRetry(
          Notifications,
          resolvedProjectId
        );

        if (!mounted) return;

        try {
          await saveExpoPushToken(expoPushToken);
          if (__DEV__) {
            console.log("[push] registered expo token", {
              userId: authUserId,
              projectId: resolvedProjectId || "default",
            });
          }
        } catch (error) {
          if (__DEV__) {
            console.log("[push] token save failed", {
              userId: authUserId,
              projectId: resolvedProjectId || "default",
              error: getErrorMessage(error),
            });
          }
        }

        receivedSub = Notifications.addNotificationReceivedListener((event) => {
          const type = String(event.request.content.data?.type || "").toLowerCase();
          const activePath = pathnameRef.current || "";
          const inChatThread = activePath.startsWith("/chat-thread/");
          const inCallScreen = activePath.startsWith("/chat/call/");

          if (
            type === "match" ||
            type === "new_match" ||
            type === "liked_you" ||
            type === "profile_like" ||
            type === "profile_visit" ||
            type === "post_like" ||
            type === "status_like" ||
            type === "story_liked"
          ) {
            void refreshNotifications(`push:${type}`);
          } else if (type === "call") {
            if (!inChatThread && !inCallScreen) {
              openIncomingCallScreen(
                event.request.content.data as PushNotificationData
              );
            }
          } else if (type === "message_request") {
            void refreshNotifications(`push:${type}`);
            void refreshChatUnread(authUserId, `push:${type}`);
          } else if (type === "message_request_approved") {
            void refreshNotifications(`push:${type}`);
            void refreshChatUnread(authUserId, `push:${type}`);
          } else if (type === "message" || type === "new_message") {
            const matchId = getChatPushMatchId(
              event.request.content.data as PushNotificationData
            );
            void refreshNotifications(`push:${type}`);
            if (matchId && !isChatThreadVisible(matchId)) {
              incrementChatUnread(matchId);
            } else if (matchId) {
              clearChatUnread(matchId);
            } else {
              void refreshChatUnread(authUserId, `push:${type}`);
            }
          } else {
            void refreshNotifications(`push:${type || "unknown"}`);
          }
        });

        responseSub = Notifications.addNotificationResponseReceivedListener(
          handleNotificationResponseRouting({
            router,
            pathnameRef,
            refreshNotifications,
            openIncomingCallScreen,
            openChatThreadFromPush,
            openUserProfileScreen,
          })
        );
      } catch (error) {
        if (__DEV__) {
          console.log("[push] setup failed", {
            userId: authUserId,
            platform: Platform.OS,
            projectId: resolvedProjectId || "default",
            error: getErrorMessage(error),
            hint: isFirebaseInitializationError(error)
              ? "Android Firebase is missing google-services.json or the app needs a fresh rebuild. Put google-services.json in campusmatch-mobile/, keep the Android package as com.devloom.campusmatch, uninstall the old app, and rebuild the dev client."
              : undefined,
          });
        }
      }
    };

    if (hasHydrated && accessToken) {
      void refreshNotifications("startup");
      void refreshChatUnread(authUserId, "startup");
    }

    void setupNotifications();

    return () => {
      mounted = false;
      receivedSub?.remove();
      responseSub?.remove();
    };
  }, [
    accessToken,
    authUserId,
    clearChatUnread,
    hasHydrated,
    incrementChatUnread,
    isChatThreadVisible,
    openIncomingCallScreen,
    openUserProfileScreen,
    openChatThreadFromPush,
    pathnameRef,
    refreshChatUnread,
    refreshNotifications,
    router,
  ]);
}
