import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AuroraBackground } from "@/components/ui/aurora-background";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { THEME_BG } from "@/constants/palette";
import { preloadProfileTimelinePosts } from "@/src/api/posts";
import { getMe } from "@/src/api/auth";
import { getWhoLikedMe } from "@/src/api/discovery";
import { goBackOrFallback } from "@/src/navigation/go-back";

// Replace GlassCard with plain View to keep markup but remove blur/glass effects.
const GlassCard = ({ children, style }: { children?: any; style?: any; intensity?: number }) => (
  <View style={style}>{children}</View>
);

type LikeEntry = {
  user_id: string | null;
  full_name: string;
  primary_photo: string | null;
  blurred: boolean;
  age?: number | null;
  campus?: string | null;
  is_verified?: boolean;
};

const LOCKED_LINES = [
  "Someone noticed you",
  "Your next match may already be waiting",
  "Unlock likes and see who is into you",
  "You are getting attention. Tap to reveal who",
];

function getLockedLine(index: number) {
  return LOCKED_LINES[index % LOCKED_LINES.length];
}

const LAYERED_CARD_RADIUS = 15;
const LAYERED_CARD_SHADOW = {
  shadowColor: "#000",
  shadowOpacity: 0.04,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 3 },
  elevation: 2,
} as const;

function AnimatedLikeRow({
  index,
  children,
}: {
  index: number;
  children: React.ReactNode;
}) {
  const rowAnim = React.useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(rowAnim, {
      toValue: 1,
      duration: 240,
      delay: Math.min(index * 35, 240),
      useNativeDriver: true,
    }).start();
  }, [index, rowAnim]);

  return (
    <Animated.View
      style={{
        opacity: rowAnim,
        transform: [
          {
            translateY: rowAnim.interpolate({
              inputRange: [0, 1],
              outputRange: [8, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

export default function LikesScreen() {
  const insets = useSafeAreaInsets();
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isPremiumView, setIsPremiumView] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [likes, setLikes] = useState<LikeEntry[]>([]);

  const load = async (withLoader = true) => {
    try {
      if (withLoader) setIsLoading(true);
      const [me, response] = await Promise.all([getMe(), getWhoLikedMe()]);
      const premiumOrUnlocked =
        !!me.is_premium ||
        (!!me.who_liked_unlock_until && new Date(me.who_liked_unlock_until).getTime() > Date.now());
      setIsPremiumView(premiumOrUnlocked);
      setLikes(response.results || []);
      setLikeCount(response.like_count || 0);
    } catch {
      setLikes([]);
      setLikeCount(0);
    } finally {
      if (withLoader) setIsLoading(false);
    }
  };

  useEffect(() => {
    void load(true);
  }, []);

  const premiumSubtitle = useMemo(() => {
    if (likeCount <= 0) return "No profile likes yet. Keep showing up and stay active.";
    if (likeCount === 1) return "1 person liked your profile.";
    return `${likeCount} people liked your profile.`;
  }, [likeCount]);

  const onRefresh = async () => {
    setIsRefreshing(true);
    await load(false);
    setIsRefreshing(false);
  };

  const renderPremiumItem = ({ item }: { item: LikeEntry }) => {
    const displayMeta = [item.age ? `${item.age}` : null, item.campus || null]
      .filter(Boolean)
      .join(" • ");

    return (
      <Pressable
        style={({ pressed }) => [styles.premiumCard, pressed && styles.pressed]}
        onPress={() => {
          if (item.user_id) {
            void preloadProfileTimelinePosts(item.user_id, 1, 8, "posts");
            router.push({ pathname: "/profile/[userId]", params: { userId: item.user_id, source: "likes" } });
          }
        }}
      >
        {item.primary_photo ? (
          <Image source={{ uri: item.primary_photo }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarFallback]}>
            <Text style={styles.avatarFallbackText}>{(item.full_name || "S").charAt(0).toUpperCase()}</Text>
          </View>
        )}

        <View style={styles.premiumContent}>
          <View style={styles.nameRow}>
            <Text style={styles.nameText} numberOfLines={1}>{item.full_name || "Someone"}</Text>
            {item.is_verified ? <VerifiedBadge variant="campus" size={14} /> : null}
          </View>
          <Text style={styles.metaText}>{displayMeta || "Campus member"}</Text>
        </View>

        <MaterialIcons name="chevron-right" size={18} color="rgba(76,49,102,0.6)" />
      </Pressable>
    );
  };

  const renderLockedPreview = ({ item, index }: { item: LikeEntry; index: number }) => (
    <AnimatedLikeRow index={index}>
      <View style={styles.lockedCard}>
      <View style={styles.lockedAvatarWrap}>
        <View style={[styles.avatar, styles.lockedAvatar]}>
          {item.primary_photo ? (
            <Image source={{ uri: item.primary_photo }} style={styles.avatar} blurRadius={16} />
          ) : (
            <MaterialIcons name="person" size={28} color="rgba(255,255,255,0.75)" />
          )}
        </View>
        <View style={styles.lockIconBubble}>
          <MaterialIcons name="lock" size={12} color="#FFFFFF" />
        </View>
      </View>

      <View style={styles.premiumContent}>
        <Text style={styles.nameText}>Someone</Text>
        <Text style={styles.metaText} numberOfLines={2}>{getLockedLine(index)}</Text>
      </View>

      <MaterialIcons name="visibility" size={16} color="rgba(114,77,151,0.78)" />
      </View>
    </AnimatedLikeRow>
  );

  const renderAnimatedPremiumItem = ({ item, index }: { item: LikeEntry; index: number }) => (
    <AnimatedLikeRow index={index}>{renderPremiumItem({ item })}</AnimatedLikeRow>
  );

  if (isLoading) {
    return (
      <AuroraBackground variant="romantic">
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#D95CA9" />
        </View>
      </AuroraBackground>
    );
  }

  return (
    <AuroraBackground variant="romantic">
      <View style={[styles.container, { paddingTop: Math.max(insets.top + 8, 12) }]}>
        <View style={styles.header}>
          <Pressable
            style={styles.iconButton}
            onPress={() =>
              goBackOrFallback({
                signedInFallback: "/(tabs)/home",
                signedOutFallback: "/login",
              })
            }
            hitSlop={{ top: 14, right: 14, bottom: 14, left: 14 }}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <MaterialIcons name="arrow-back" size={20} color="#4E2E64" />
          </Pressable>
          <Text style={styles.headerTitle}>Who liked you</Text>
          <View style={styles.iconButtonGhost} />
        </View>

        {isPremiumView ? (
          <>
            <Text style={styles.subtitle}>{premiumSubtitle}</Text>
            <FlatList
              data={likes}
              keyExtractor={(item, index) => `${item.user_id || "locked"}-${index}`}
              renderItem={renderAnimatedPremiumItem}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />}
              ListEmptyComponent={
                <View style={styles.emptyWrap}>
                  <MaterialIcons name="favorite-border" size={34} color="rgba(98,70,128,0.68)" />
                  <Text style={styles.emptyTitle}>No likes yet</Text>
                  <Text style={styles.emptyBody}>Keep your profile active and you will start seeing likes here.</Text>
                </View>
              }
            />
          </>
        ) : (
          <View style={styles.lockedWrap}>
            <GlassCard intensity={42} style={styles.lockedHeroCard}>
              <LinearGradient
                colors={["rgba(255,255,255,0.92)", "rgba(245,234,255,0.84)", "rgba(255,241,251,0.8)"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.lockedHeroGlow}
              />
              <Text style={styles.lockedTitle}>Your admirers are waiting ✨</Text>
              <Text style={styles.lockedBody}>
                {likeCount > 1
                  ? `This and ${likeCount - 1} others liked your profile. Unlock to reveal everyone.`
                  : "Someone liked your profile. Unlock to reveal them."}
              </Text>
              <Pressable style={styles.upgradeCta} onPress={() => router.push("/premium") }>
                <MaterialIcons name="workspace-premium" size={16} color="#FFFFFF" />
                <Text style={styles.upgradeCtaText}>Unlock likes</Text>
              </Pressable>
            </GlassCard>

            <FlatList
              data={likes.slice(0, 8)}
              keyExtractor={(_, index) => `locked-${index}`}
              renderItem={renderLockedPreview}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />}
            />
          </View>
        )}
      </View>
    </AuroraBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 14,
    backgroundColor: THEME_BG,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.06)",
    backgroundColor: "rgba(242, 244, 247, 0.86)",
    borderRadius: LAYERED_CARD_RADIUS,
    paddingHorizontal: 12,
    paddingVertical: 10,
    ...LAYERED_CARD_SHADOW,
  },
  iconButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
  },
  iconButtonGhost: {
    width: 34,
    height: 34,
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: "#2E1C3E",
  },
  subtitle: {
    color: "rgba(68,49,87,0.78)",
    fontSize: 13,
    marginTop: 10,
    marginBottom: 6,
    paddingHorizontal: 2,
  },
  listContent: {
    paddingTop: 6,
    paddingBottom: 26,
    gap: 10,
    backgroundColor: THEME_BG,
  },
  premiumCard: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.06)",
    backgroundColor: "#FFFFFF",
    borderRadius: LAYERED_CARD_RADIUS,
    padding: 10,
    gap: 12,
    ...LAYERED_CARD_SHADOW,
  },
  pressed: {
    transform: [{ scale: 0.986 }],
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
  },
  avatarFallback: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(140,84,187,0.75)",
  },
  avatarFallbackText: {
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "800",
  },
  premiumContent: {
    flex: 1,
    gap: 4,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  nameText: {
    color: "#2F1F3E",
    fontSize: 16,
    fontWeight: "800",
  },
  metaText: {
    color: "rgba(82,62,104,0.74)",
    fontSize: 13,
    lineHeight: 18,
  },
  emptyWrap: {
    alignItems: "center",
    marginTop: 48,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: {
    color: "#2D1E3B",
    fontSize: 18,
    fontWeight: "800",
  },
  emptyBody: {
    color: "rgba(82,62,104,0.74)",
    textAlign: "center",
    fontSize: 14,
    lineHeight: 20,
  },
  lockedWrap: {
    flex: 1,
    marginTop: 10,
  },
  lockedHeroCard: {
    borderRadius: LAYERED_CARD_RADIUS,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.06)",
    backgroundColor: "#FFFFFF",
    padding: 16,
    overflow: "hidden",
    marginBottom: 10,
    ...LAYERED_CARD_SHADOW,
  },
  lockedHeroGlow: {
    ...StyleSheet.absoluteFillObject,
  },
  lockedTitle: {
    color: "#2B1A39",
    fontSize: 22,
    fontWeight: "800",
  },
  lockedBody: {
    marginTop: 8,
    color: "rgba(73,53,94,0.82)",
    fontSize: 14,
    lineHeight: 21,
  },
  upgradeCta: {
    marginTop: 14,
    alignSelf: "flex-start",
    borderRadius: 999,
    backgroundColor: "#A45BD3",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  upgradeCtaText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  lockedCard: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.06)",
    backgroundColor: "#FFFFFF",
    borderRadius: LAYERED_CARD_RADIUS,
    padding: 10,
    gap: 12,
    ...LAYERED_CARD_SHADOW,
  },
  lockedAvatarWrap: {
    position: "relative",
  },
  lockedAvatar: {
    backgroundColor: "rgba(120,83,163,0.58)",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  lockIconBubble: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#A45BD3",
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
  },
});
