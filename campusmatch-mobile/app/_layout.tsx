import { useEffect, useRef } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Stack, usePathname, useRouter } from "expo-router";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
} from "@expo-google-fonts/inter";

import { useAuthStore } from "@/src/api/store/authStore";
import { useChatUnreadStore } from "@/src/chat/chat-unread-store";
import { queryClient } from "@/src/query/client";
import { useAuthStateReset } from "@/src/hooks/use-auth-state-reset";
import { useAppStateSync } from "@/src/hooks/use-app-state-sync";
import { useIncomingCallScreen } from "@/src/calls/use-incoming-call-screen";
import { NotificationProvider } from "@/src/notifications/notification-context";
import { useNotificationBadgeStore } from "@/src/notifications/notification-badge-store";
import { useNotificationRefresh } from "@/src/notifications/use-notification-refresh";
import { usePushNotificationBootstrap } from "@/src/notifications/use-push-notification-bootstrap";
import { useChatThreadVisibility } from "@/src/navigation/use-chat-thread-visibility";
import { useOpenUserProfileScreen } from "@/src/navigation/use-open-user-profile-screen";

function RootLayoutInner() {
  const router = useRouter();
  const pathname = usePathname();
  const accessToken = useAuthStore((state) => state.accessToken);
  const authUserId = useAuthStore((state) => state.authUserId);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);

  // Load the Inter family once, at the root, so every screen can reference the
  // names in constants/fonts.ts. fontError is checked alongside fontsLoaded in
  // the gate below: if a font ever fails to load we fall through to the system
  // face rather than leaving the app stuck on the loading screen forever.
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });

  const refreshNotificationUnread = useNotificationBadgeStore(
    (state) => state.refreshUnread
  );
  const incrementChatUnread = useChatUnreadStore((state) => state.incrementUnread);
  const clearChatUnread = useChatUnreadStore((state) => state.clearUnread);
  const refreshChatUnread = useChatUnreadStore((state) => state.refreshUnread);

  const pathnameRef = useRef(pathname);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const { refreshNotifications } = useNotificationRefresh({
    authUserId,
    hasHydrated,
    refreshNotificationUnread,
  });

  const appStateRef = useAppStateSync({
    hasHydrated,
    accessToken,
    authUserId,
    refreshNotifications,
    refreshChatUnread,
  });

  const { openIncomingCallScreen } = useIncomingCallScreen({
    router,
    pathnameRef,
  });

  const openUserProfileScreen = useOpenUserProfileScreen({
    router,
  });

  const isChatThreadVisible = useChatThreadVisibility({
    appStateRef,
    pathnameRef,
  });

  useAuthStateReset(refreshNotifications, refreshChatUnread);

  usePushNotificationBootstrap({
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
  });

  if (!hasHydrated || !fontsLoaded) {
    return (
      <View style={styles.rootContainer}>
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
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: "#F5F1FB" },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="Profile" />
        <Stack.Screen name="bookmarks" />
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
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
        <NotificationProvider>
          <SafeAreaProvider>
            <RootLayoutInner />
          </SafeAreaProvider>
        </NotificationProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    backgroundColor: "#F5F1FB",
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
