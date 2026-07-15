import { useCallback, useEffect, useRef } from "react";
import {
  ActivityIndicator,
  AppState,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Stack, usePathname, useRouter } from "expo-router";
import Constants from "expo-constants";
import { LinearGradient } from "expo-linear-gradient";
import {
  QueryClientProvider,
  focusManager,
  useQueryClient,
} from "@tanstack/react-query";
import { saveExpoPushToken } from "@/src/api/auth";
import { sendCallSignal } from "@/src/api/chat";
import { useNotificationBadgeStore } from "@/src/notifications/notification-badge-store";
import { NotificationProvider } from "@/src/notifications/notification-context";
import { useChatUnreadStore } from "@/src/chat/chat-unread-store";
import { useAuthStore } from "@/src/api/store/authStore";
import { queryClient } from "@/src/query/client";
import {
  DYNAMIC_MESH_BOTTOM_RIGHT,
  DYNAMIC_MESH_TOP_LEFT,
  DYNAMIC_MESH_TOP_LEFT_STRONG,
  DYNAMIC_MESH_MID,
} from "@/constants/palette";
import { clearChatApiCaches } from "@/src/api/chat";
import { invalidateDiscoveryFeedCache } from "@/src/api/discovery";
import { clearPeopleSearchCache } from "@/src/api/search";
import { invalidatePostFeedCache, preloadProfileTimelinePosts } from "@/src/api/posts";
import { clearProfilePostsCache } from "@/src/profile-view/use-profile-posts";

const PUSH_TOKEN_RETRY_DELAY_MS = 1200;
const PUSH_CHAT_NAV_DEDUPE_WINDOW_MS = 1500;
const PUSH_CALL_NAV_DEDUPE_WINDOW_MS = 3000;

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function isFirebaseInitializationError(error: unknown): boolean {
  return /default firebaseapp is not initialized/i.test(getErrorMessage(error));
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getOpenChatMatchIdFromPath(pathname: string) {
  if (!pathname.startsWith("/chat-thread/")) {
    return null;
  }

  const segments = pathname.split("/").filter(Boolean);
  const matchId = decodeURIComponent(segments[1] || "");
  return matchId || null;
}

function getChatPushMatchId(data: Record<string, unknown> | null | undefined) {
  const rawMatchId = data?.match_id ?? data?.matchId;
  const matchId = String(rawMatchId || "").trim();
  return matchId || null;
}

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

function RootLayoutInner() {
  const queryClientInstance = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const accessToken = useAuthStore((state) => state.accessToken);
  const authUserId = useAuthStore((state) => state.authUserId);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);

  const refreshNotificationUnread = useNotificationBadgeStore(
    (state) => state.refreshUnread
  );
  const clearNotificationState = useNotificationBadgeStore(
    (state) => state.clearNotificationState
  );
  const incrementChatUnread = useChatUnreadStore((state) => state.incrementUnread);
  const clearChatUnread = useChatUnreadStore((state) => state.clearUnread);
  const refreshChatUnread = useChatUnreadStore((state) => state.refreshUnread);
  const clearChatUnreadState = useChatUnreadStore(
    (state) => state.clearChatUnreadState
  );

  const pathnameRef = useRef(pathname);
  const previousUserIdRef = useRef<string | null>(null);
  const appStateRef = useRef(AppState.currentState);
  const lastChatPushNavigationRef = useRef<{
    matchId: string;
    handledAt: number;
  } | null>(null);
  const lastIncomingCallNavigationRef = useRef<{
    callId: string;
    handledAt: number;
  } | null>(null);

  const refreshNotifications = useCallback(async (_reason: string = "manual") => {
    if (!authUserId) return;
    await refreshNotificationUnread(authUserId);
  }, [authUserId, refreshNotificationUnread]);

  const resetAuthScopedState = useCallback(() => {
    lastChatPushNavigationRef.current = null;
    lastIncomingCallNavigationRef.current = null;

    clearNotificationState();
    clearChatUnreadState("auth_reset");

    clearChatApiCaches();
    invalidateDiscoveryFeedCache();
    clearPeopleSearchCache();
    invalidatePostFeedCache();
    clearProfilePostsCache();

    void queryClientInstance.cancelQueries();
    queryClientInstance.clear();
  }, [clearChatUnreadState, clearNotificationState, queryClientInstance]);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const isChatThreadVisible = useCallback((matchId: string) => {
    const safeMatchId = String(matchId || "").trim();
    if (!safeMatchId) {
      return false;
    }

    if (appStateRef.current !== "active") {
      return false;
    }

    return getOpenChatMatchIdFromPath(pathnameRef.current || "") === safeMatchId;
  }, []);

  const openChatThreadFromPush = useCallback((matchId: string) => {
    const safeMatchId = String(matchId || "").trim();
    if (!safeMatchId) {
      router.push("/(tabs)/chat" as any);
      return false;
    }

    clearChatUnread(safeMatchId);

    const activePath = pathnameRef.current || "";
    const openChatMatchId = getOpenChatMatchIdFromPath(activePath);
    if (openChatMatchId === safeMatchId) {
      return false;
    }

    const now = Date.now();
    const lastNavigation = lastChatPushNavigationRef.current;
    if (
      lastNavigation &&
      lastNavigation.matchId === safeMatchId &&
      now - lastNavigation.handledAt < PUSH_CHAT_NAV_DEDUPE_WINDOW_MS
    ) {
      return false;
    }

    lastChatPushNavigationRef.current = {
      matchId: safeMatchId,
      handledAt: now,
    };

    const navigationTarget = `/chat-thread/${encodeURIComponent(safeMatchId)}` as any;

    if (openChatMatchId) {
      router.replace(navigationTarget);
      return true;
    }

    router.push(navigationTarget);
    return true;
  }, [clearChatUnread, router]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) => {
      appStateRef.current = status;
      focusManager.setFocused(status === "active");
      if (status === "active" && hasHydrated && accessToken && authUserId) {
        void refreshNotifications("app_active");
        void refreshChatUnread(authUserId, "app_resume");
      }
    });

    return () => {
      subscription.remove();
    };
  }, [accessToken, authUserId, hasHydrated, refreshChatUnread, refreshNotifications]);

  useEffect(() => {
    if (!hasHydrated) return;

    const previous = previousUserIdRef.current;
    const switchedUsers = previous && previous !== authUserId;
    const loggedOut = previous && !authUserId;

    if (switchedUsers || loggedOut) {
      void resetAuthScopedState();
    }

    if (authUserId && previous !== authUserId) {
      void refreshNotifications("user_change");
      void refreshChatUnread(authUserId, "user_change");
    }

    previousUserIdRef.current = authUserId;
  }, [
    authUserId,
    clearChatUnreadState,
    clearNotificationState,
    hasHydrated,
    queryClientInstance,
    resetAuthScopedState,
    refreshChatUnread,
    refreshNotifications,
  ]);

  useEffect(() => {
    if (!hasHydrated || !authUserId) return;
    void refreshNotifications("hydrate");
  }, [authUserId, hasHydrated, refreshNotifications]);

  const openIncomingCallScreen = useCallback(
    (data: Record<string, unknown>, autoAnswer = false) => {
      const matchId = String(data.match_id || "");
      const callId = String(data.call_id || "");
      const callType =
        String(data.call_type || "voice").toLowerCase() === "video"
          ? "video"
          : "voice";

      if (!matchId || !callId) return;

      const now = Date.now();
      const lastNavigation = lastIncomingCallNavigationRef.current;
      if (
        lastNavigation &&
        lastNavigation.callId === callId &&
        now - lastNavigation.handledAt < PUSH_CALL_NAV_DEDUPE_WINDOW_MS
      ) {
        return;
      }

      if (pathnameRef.current === `/chat/call/${matchId}`) {
        lastIncomingCallNavigationRef.current = {
          callId,
          handledAt: now,
        };
        return;
      }

      lastIncomingCallNavigationRef.current = {
        callId,
        handledAt: now,
      };

      router.push({
        pathname: "/chat/call/[matchId]",
        params: {
          matchId,
          callId,
          callType,
          direction: "incoming",
          autoAnswer: autoAnswer ? "1" : "0",
          name: String(data.caller_name || "Campus match"),
          photo: String(data.caller_photo || ""),
          verified: String(data.caller_is_verified ? "1" : "0"),
        },
      } as any);
    },
    [router]
  );

  const openUserProfileScreen = useCallback(
    (data: Record<string, unknown>) => {
      const userId = String(data.actor_user_id || data.user_id || "");
      if (!userId) return false;

      void preloadProfileTimelinePosts(userId, 1, 8, "posts");
      router.push({
        pathname: "/profile/[userId]",
        params: { userId },
      } as any);
      return true;
    },
    [router]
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
                event.request.content.data as Record<string, unknown>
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
              event.request.content.data as Record<string, unknown>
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

        responseSub =
          Notifications.addNotificationResponseReceivedListener((response) => {
            const data = response.notification.request.content.data || {};
            const type = String(data.type || "").toLowerCase();
            const storyId = String(data.status_id || data.story_id || "");
            const statusOwnerId = String(
              data.status_owner_id || data.actor_user_id || ""
            );
            const actionIdentifier = String(
              response.actionIdentifier || ""
            ).toLowerCase();

            if (type !== "call") {
              void refreshNotifications(`tap:${type || "unknown"}`);
            }

            if (type === "call") {
              const matchId = String(data.match_id || "");
              const callId = String(data.call_id || "");
              const callType =
                String(data.call_type || "voice").toLowerCase() === "video"
                  ? "video"
                  : "voice";

              if (actionIdentifier === "decline" && matchId && callId) {
                void sendCallSignal(matchId, {
                  action: "reject",
                  call_type: callType,
                  call_id: callId,
                });
                return;
              }

              openIncomingCallScreen(
                data as Record<string, unknown>,
                actionIdentifier === "answer"
              );
              return;
            }

            if ((type === "status_like" || type === "story_liked") && storyId) {
              router.push({
                pathname: "/stories/[storyId]",
                params: { storyId, statusOwnerId },
              } as any);
              return;
            }

            if (type === "message_request") {
              router.push("/chat/requests" as any);
              return;
            }

            if (type === "message_request_approved") {
              const approvedMatchId = getChatPushMatchId(
                data as Record<string, unknown>
              );
              if (approvedMatchId) {
                openChatThreadFromPush(approvedMatchId);
                return;
              }

              router.push("/(tabs)/chat" as any);
              return;
            }

            if (type === "follow" || type === "profile_visit") {
              if (openUserProfileScreen(data as Record<string, unknown>)) {
                return;
              }
            }

            if (type === "profile_like" || type === "liked_you") {
              router.push("/notifications" as any);
              return;
            }

            if (
              type === "message" ||
              type === "new_message" ||
              type === "match" ||
              type === "new_match"
            ) {
              const matchId = getChatPushMatchId(data as Record<string, unknown>);
              if (matchId) {
                openChatThreadFromPush(matchId);
                return;
              }

              router.push("/(tabs)/chat" as any);
              return;
            }

            router.push("/notifications" as any);
          });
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
    openChatThreadFromPush,
    openUserProfileScreen,
    refreshChatUnread,
    refreshNotifications,
    router,
  ]);

  if (!hasHydrated) {
    return (
      <View style={styles.rootContainer}>
        <LinearGradient
          colors={[DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={styles.meshOrbTopLeft} />
        <View style={styles.meshOrbBottomRight} />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="small" color="#F45F7A" />
          <Text style={{ marginTop: 8, color: "#3D3046", fontWeight: "600" }}>
            Loading...
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.rootContainer}>
      <LinearGradient
        colors={[
          DYNAMIC_MESH_TOP_LEFT_STRONG,
          DYNAMIC_MESH_MID,
          DYNAMIC_MESH_TOP_LEFT,
          DYNAMIC_MESH_BOTTOM_RIGHT,
        ]}
        locations={[0, 0.06, 0.14, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFillObject}
      />
      <View style={styles.meshOrbTopLeft} />
      <View style={styles.meshOrbBottomRight} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "transparent" } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="chat/new" />
        <Stack.Screen name="chat/requests" />
        <Stack.Screen name="premium" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="modal" options={{ presentation: "modal" }} />
        <Stack.Screen
          name="chat/call/[matchId]"
          options={{ gestureEnabled: false }}
        />
      </Stack>
    </View>
  );
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <NotificationProvider>
        <SafeAreaProvider>
          <RootLayoutInner />
        </SafeAreaProvider>
      </NotificationProvider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    backgroundColor: "transparent",
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  meshOrbTopLeft: {
    position: "absolute",
    top: -110,
    left: -60,
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: DYNAMIC_MESH_TOP_LEFT_STRONG,
  },
  meshOrbBottomRight: {
    position: "absolute",
    right: -96,
    bottom: -120,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: DYNAMIC_MESH_BOTTOM_RIGHT,
  },
});
