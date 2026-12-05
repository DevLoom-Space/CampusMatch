import { Tabs, Redirect } from "expo-router";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, View, Text, StyleSheet, InteractionManager } from "react-native";
import { useAuthStore } from "@/src/api/store/authStore";
import { getProfile, isProfileSetupComplete } from "@/src/api/profile";
import { getHomeFeed } from "@/src/api/posts";
import { getDiscoveryFeed } from "@/src/api/discovery";
import { getAllMatches } from "@/src/api/chat";
import { getActiveStories } from "@/src/api/stories";
import { useChatUnreadStore } from "@/src/chat/chat-unread-store";
import { formatUnreadBadgeCount } from "@/src/chat/unread-selectors";
import { useTabReselectStore, type MainTabKey } from "@/src/navigation/tab-reselect-store";
import {
  AppPalette,
  DYNAMIC_MESH_TOP_LEFT_STRONG,
} from "@/constants/palette";
import { LinearGradient } from "expo-linear-gradient";
import { WinkoraTabIcon } from "@/components/navigation/winkora-tab-icon";

const ACTIVE_TAB_COLOR = AppPalette.brand.primary;
const INACTIVE_TAB_COLOR = AppPalette.neutral.iconInactive;

function PremiumTabIcon({
  activeName,
  inactiveName,
  size,
  focused,
}: {
  activeName: keyof typeof MaterialCommunityIcons.glyphMap;
  inactiveName: keyof typeof MaterialCommunityIcons.glyphMap;
  size: number;
  focused: boolean;
}) {
  return (
    <View style={styles.tabIconShell}>
      <MaterialCommunityIcons
        name={focused ? activeName : inactiveName}
        size={size}
        color={focused ? ACTIVE_TAB_COLOR : INACTIVE_TAB_COLOR}
      />
    </View>
  );
}

function PremiumTabLabel({
  label,
  focused,
}: {
  label: string;
  focused: boolean;
}) {
  return (
    <View>
      <Text
        style={[
          styles.tabLabelBase,
          focused ? styles.tabLabelActive : styles.tabLabelInactive,
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

export default function TabLayout() {
  const accessToken = useAuthStore((state) => state.accessToken);
  const authUserId = useAuthStore((state) => state.authUserId);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [profileGateChecked, setProfileGateChecked] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const totalUnreadCount = useChatUnreadStore((state) => state.totalUnreadCount);
  const refreshUnread = useChatUnreadStore((state) => state.refreshUnread);
  const emitReselect = useTabReselectStore((state) => state.emitReselect);
  const tabDataWarmupDoneRef = useRef(false);
  const secondaryWarmupTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastReselectAtRef = useRef<Record<MainTabKey, number>>({
    home: 0,
    discovery: 0,
    chat: 0,
    winkora: 0,
  });
  const resolveTabKey = useCallback((routeName: string): MainTabKey | null => {
    switch (routeName) {
      case "home":
        return "home";
      case "index":
        return "discovery";
      case "chat":
        return "chat";
      case "winkora":
        return "winkora";
      default:
        return null;
    }
  }, []);
  const gateLoadingScreen = (
    <View style={styles.gateLoadingRoot}>
      <ActivityIndicator size="small" color={AppPalette.brand.primary} />
      <Text style={styles.gateLoadingText}>Loading...</Text>
    </View>
  );

  useEffect(() => {
    let mounted = true;

    const checkProfileSetup = async () => {
      if (!accessToken) {
        if (!mounted) return;
        setProfileReady(false);
        setProfileGateChecked(true);
        return;
      }

      try {
        const profile = await getProfile();
        if (!mounted) return;
        setProfileReady(isProfileSetupComplete(profile));
      } catch {
        if (!mounted) return;
        setProfileReady(false);
      } finally {
        if (!mounted) return;
        setProfileGateChecked(true);
      }
    };

    checkProfileSetup();

    return () => {
      mounted = false;
    };
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    const syncUnread = async () => {
      await refreshUnread(authUserId, "tabs_interval");
    };

    const initialSyncTask = InteractionManager.runAfterInteractions(() => {
      void syncUnread();
    });
    const interval = setInterval(() => {
      void syncUnread();
    }, 60000);

    return () => {
      initialSyncTask.cancel();
      clearInterval(interval);
    };
  }, [accessToken, authUserId, refreshUnread]);

  useEffect(() => {
    if (!hasHydrated || !accessToken || !profileReady || tabDataWarmupDoneRef.current) {
      return;
    }

    tabDataWarmupDoneRef.current = true;
    const task = InteractionManager.runAfterInteractions(() => {
      void Promise.allSettled([getHomeFeed(1), getDiscoveryFeed(undefined)]);

      secondaryWarmupTimeoutRef.current = setTimeout(() => {
        void Promise.allSettled([getAllMatches(2), getActiveStories()]);
      }, 600);
    });

    return () => {
      task.cancel();
      if (secondaryWarmupTimeoutRef.current) {
        clearTimeout(secondaryWarmupTimeoutRef.current);
        secondaryWarmupTimeoutRef.current = null;
      }
    };
  }, [accessToken, hasHydrated, profileReady]);

  if (!hasHydrated) {
    return gateLoadingScreen;
  }

  if (!accessToken) {
    return <Redirect href="/login" />;
  }

  if (!profileGateChecked) {
    return gateLoadingScreen;
  }

  if (!profileReady) {
    return <Redirect href="/profile-setup" />;
  }

  return (
    <Tabs
      initialRouteName="home"
      screenListeners={({ navigation, route }) => ({
        tabPress: () => {
          if (!navigation.isFocused()) {
            return;
          }
          const tabKey = resolveTabKey(route.name);
          if (!tabKey) {
            return;
          }
          const now = Date.now();
          const last = lastReselectAtRef.current[tabKey] || 0;
          if (now - last < 600) {
            return;
          }
          lastReselectAtRef.current[tabKey] = now;
          emitReselect(tabKey);
        },
      })}
      screenOptions={{
        headerShown: false,
        lazy: true,
        freezeOnBlur: true,
        tabBarActiveTintColor: ACTIVE_TAB_COLOR,
        tabBarInactiveTintColor: INACTIVE_TAB_COLOR,
        tabBarShowLabel: true,
        tabBarLabelStyle: {
          paddingBottom: 4,
          fontSize: 12,
          fontWeight: "600",
        },
        tabBarStyle: {
          backgroundColor: "rgba(242,238,255,0.9)",
          borderTopColor: "rgba(109, 93, 246, 0.14)",
          borderTopWidth: 1,
          height: 80,
          paddingTop: 9,
          paddingBottom: 11,
          paddingHorizontal: 10,
          elevation: 0,
          shadowColor: "#120A3A",
          shadowOpacity: 0.08,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: -3 },
          position: "absolute",
        },
        tabBarBackground: () => (
          <LinearGradient
            colors={[
              "rgba(247,244,255,0.985)",
              "rgba(243,238,255,0.975)",
              DYNAMIC_MESH_TOP_LEFT_STRONG,
              "rgba(241,236,255,0.95)",
            ]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.tabBarBackground}
          />
        ),
        tabBarItemStyle: {
          backgroundColor: "transparent",
          marginHorizontal: 6,
          paddingVertical: 2,
          alignItems: "center",
          justifyContent: "center",
        },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: "Home",
          tabBarIcon: ({ size, focused }) => (
            <PremiumTabIcon
              activeName="home"
              inactiveName="home-outline"
              size={size}
              focused={focused}
            />
          ),
          tabBarLabel: ({ focused }) => <PremiumTabLabel label="Home" focused={focused} />,
        }}
      />

      <Tabs.Screen
        name="index"
        options={{
          title: "Discovery",
          tabBarIcon: ({ size, focused }) => (
            <PremiumTabIcon
              activeName="compass"
              inactiveName="compass-outline"
              size={size}
              focused={focused}
            />
          ),
          tabBarLabel: ({ focused }) => <PremiumTabLabel label="Discovery" focused={focused} />,
        }}
      />

      <Tabs.Screen
        name="chat"
        options={{
          title: "Chat",
          tabBarIcon: ({ size, focused }) => (
            <View style={styles.chatIconWrap}>
              <PremiumTabIcon
                activeName="message"
                inactiveName="message-outline"
                size={size}
                focused={focused}
              />
              {totalUnreadCount > 0 ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{formatUnreadBadgeCount(totalUnreadCount)}</Text>
                </View>
              ) : null}
            </View>
          ),
          tabBarLabel: ({ focused }) => <PremiumTabLabel label="Chat" focused={focused} />,
          tabBarBadge: undefined,
        }}
      />

      <Tabs.Screen
        name="winkora"
        options={{
          title: "Winkora",
          tabBarIcon: ({ size, focused }) => (
            <WinkoraTabIcon size={size} focused={focused} />
          ),
          tabBarLabel: ({ focused }) => (
            <View>
              <Text
                style={[
                  styles.tabLabelBase,
                  focused ? styles.winkoraLabelActive : styles.winkoraLabelInactive,
                ]}
              >
                Winkora
              </Text>
            </View>
          ),
        }}
      />

      <Tabs.Screen
        name="profile"
        options={{
          href: null,
        }}
      />

      <Tabs.Screen
        name="explore"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  gateLoadingRoot: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: AppPalette.background.base,
  },
  gateLoadingText: {
    marginTop: 8,
    color: AppPalette.text.primary,
    fontWeight: "600",
  },
  tabIconShell: {
    minWidth: 30,
    minHeight: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  tabLabelBase: {
    fontSize: 12.5,
    fontWeight: "400",
    paddingBottom: 4,
    letterSpacing: 0.1,
    lineHeight: 16,
    textAlign: "center",
  },
  tabLabelActive: {
    color: ACTIVE_TAB_COLOR,
    fontWeight: "700",
  },
  tabLabelInactive: {
    color: INACTIVE_TAB_COLOR,
    fontWeight: "400",
  },
  winkoraLabelActive: {
    color: "#C6A15B",
    fontWeight: "700",
  },
  winkoraLabelInactive: {
    color: "#AFA07A",
    fontWeight: "400",
  },
  chatIconWrap: {
    position: "relative",
  },
  badge: {
    position: "absolute",
    top: -7,
    right: -16,
    minWidth: 20,
    height: 20,
    borderRadius: 999,
    backgroundColor: AppPalette.brand.primary,
    borderWidth: 1,
    borderColor: AppPalette.background.surfaceSolid,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.28,
    shadowRadius: 6,
    elevation: 5,
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
  },
  tabBarBackground: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(244,240,255,0.96)",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },
});
