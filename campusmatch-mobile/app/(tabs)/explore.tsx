import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";
import { Feather, MaterialIcons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { AppPalette, DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT, SCREEN_TINT_DISCOVERY } from "@/constants/palette";
import { AppFonts } from "@/constants/fonts";
import { PremiumUpsellPopup } from "../../components/premium/premium-upsell-popup";
import { UpsellGlassModal } from "@/components/premium/upsell-glass-modal";
import { PremiumUpsellModal } from "@/components/premium/premium-upsell-modal";
import { preloadProfileTimelinePosts } from "@/src/api/posts";
import {
  DiscoveryProfileItem,
  type DiscoveryProfileItemData,
} from "@/components/discovery/discovery-profile-item";
import { getDiscoveryFeed } from "@/src/api/discovery";
import { getMe } from "@/src/api/auth";
import { usePremiumUpsellManager } from "@/src/upsell/use-premium-upsell-manager";
import { useFollowStateStore } from "@/src/social/follow-state-store";
import { useDiscoveryActions } from "@/src/discovery/use-discovery-actions";
import { useDiscoveryProfileActionsStore } from "@/src/discovery/discovery-profile-actions-store";

const COLORS = {
  primary: "#F45F7A",
  text: "#251A2B",
  lightText: "#756A81",
  discoveryAccent: "#7C3AED",
  // Solid fill for the premium pill and the search glyph. Matches the brand
  // purple in constants/palette.ts rather than the deeper discoveryAccent,
  // which reads too heavy as a large filled surface.
  brand: "#6D5DF6",
};

type DiscoveryProfile = DiscoveryProfileItemData;

type DiscoveryDecision = "like" | "pass";

const LAYERED_CARD_SHADOW = {
  shadowColor: "#000",
  shadowOpacity: 0.04,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 3 },
  elevation: 2,
} as const;

export default function DiscoveryScreen() {
  const { height: viewportHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const PAGE_SIZE = 8;
  const [profiles, setProfiles] = useState<DiscoveryProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [remainingSwipes, setRemainingSwipes] = useState<number | null>(null);
  const [unlimitedSwipes, setUnlimitedSwipes] = useState(false);
  const [showSwipeLimitModal, setShowSwipeLimitModal] = useState(false);
  const [isPremium, setIsPremium] = useState(false);
  const [isVerified, setIsVerified] = useState(false);

  const seedFollowStates = useFollowStateStore((state) => state.seedFollowStates);
  const consumeProfileDecisions = useDiscoveryProfileActionsStore((state) => state.consumeDecisions);
  const setDiscoveryDecision = useDiscoveryProfileActionsStore((state) => state.setDecision);

  const actedByUserRef = useRef<Record<string, DiscoveryDecision>>({});

  const upsellManager = usePremiumUpsellManager({
    screenName: "discover",
    isPremium,
    isVerified,
  });

  const canActOnDiscovery = useCallback(() => {
    if (!unlimitedSwipes && !isPremium && remainingSwipes === 0) {
      setShowSwipeLimitModal(true);
      return false;
    }
    return true;
  }, [isPremium, remainingSwipes, unlimitedSwipes]);

  const discoveryActions = useDiscoveryActions({
    canAct: canActOnDiscovery,
    onSwipesLeftUpdate: setRemainingSwipes,
    onDecisionRecorded: (userId, decision) => {
      actedByUserRef.current[userId] = decision;
      setDiscoveryDecision(userId, decision);
    },
  });

  const mergeUniqueProfiles = useCallback((current: DiscoveryProfile[], incoming: DiscoveryProfile[]) => {
    const seen = new Set(current.map((profile) => profile.user_id));
    const fresh = incoming.filter((profile) => !seen.has(profile.user_id));
    return [...current, ...fresh];
  }, []);

  const fetchProfiles = useCallback(
    async (targetPage = 1, mode: "reset" | "append" = "reset") => {
      try {
        if (mode === "reset") {
          setLoading(true);
          setError("");
        } else {
          setLoadingMore(true);
        }

        const response = await getDiscoveryFeed({ page: targetPage, page_size: PAGE_SIZE });
        const incoming: DiscoveryProfile[] = (response.results || []).map((profile) => ({
          ...profile,
          age: typeof profile.age === "number" ? profile.age : null,
          bio: profile.bio || "",
          major: profile.major || "",
          year_of_study: profile.year_of_study || "",
          campus: profile.campus || null,
          last_active_status: profile.last_active_status || "",
          primary_photo: profile.primary_photo || null,
        }));

        setRemainingSwipes(typeof response.remaining === "number" ? response.remaining : null);
        setUnlimitedSwipes(!!response.unlimited_swipes);
        setHasNext(Boolean(response.next));
        setPage(targetPage);

        setProfiles((current) => (mode === "reset" ? incoming : mergeUniqueProfiles(current, incoming)));
      } catch (err: any) {
        if (__DEV__) console.log("DISCOVERY FEED ERROR", err?.response?.data || err.message);
        setError("Failed to load discovery feed.");
      } finally {
        if (mode === "reset") {
          setLoading(false);
        } else {
          setLoadingMore(false);
        }
      }
    },
    [PAGE_SIZE, mergeUniqueProfiles]
  );

  const loadMe = useCallback(async () => {
    try {
      const me = await getMe();
      setIsPremium(!!me.is_premium);
      setIsVerified(!!me.is_verified);
    } catch (err: any) {
      if (__DEV__) console.log("DISCOVERY ME ERROR", err?.response?.data || err.message);
    }
  }, []);

  useEffect(() => {
    void loadMe();
    void fetchProfiles(1, "reset");
  }, [fetchProfiles, loadMe]);

  useEffect(() => {
    if (!profiles.length) return;
    seedFollowStates(
      Object.fromEntries(profiles.map((profile) => [profile.user_id, !!profile.is_following]))
    );
  }, [profiles, seedFollowStates]);

  useFocusEffect(
    useCallback(() => {
      const decisions = consumeProfileDecisions();
      const userIds = Object.keys(decisions);
      if (!userIds.length) return;
      setProfiles((current) => current.filter((profile) => !decisions[profile.user_id]));
    }, [consumeProfileDecisions])
  );

  const onRefresh = useCallback(async () => {
    upsellManager.registerInteraction("refresh");
    setRefreshing(true);
    await fetchProfiles(1, "reset");
    await loadMe();
    setRefreshing(false);
  }, [fetchProfiles, loadMe, upsellManager]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || !hasNext) return;
    upsellManager.registerInteraction("load_more");
    await fetchProfiles(page + 1, "append");
  }, [fetchProfiles, hasNext, loading, loadingMore, page, upsellManager]);

  // Fix: onViewableItemsChanged must be a stable reference across renders
  // (FlatList only reads it once and warns/ignores updates otherwise), which
  // is why this was wrapped in useRef(...).current. But that also froze the
  // `loadMore` closure at its very first-render value forever — where
  // `hasNext` starts as `false` — so the auto-pagination call inside this
  // handler was silently a no-op for the lifetime of the screen. The
  // "latest ref" pattern below keeps the outer function identity stable for
  // FlatList while always invoking the current `loadMore`.
  const loadMoreRef = useRef(loadMore);
  useEffect(() => {
    loadMoreRef.current = loadMore;
  }, [loadMore]);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      upsellManager.registerScroll(event.nativeEvent.contentOffset.y);
    },
    [upsellManager]
  );

  const handleViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: { item: DiscoveryProfile; index: number | null }[] }) => {
      const visibleIds = new Set(viewableItems.map((entry) => entry.item.user_id));
      const indices = viewableItems
        .map((entry) => entry.index)
        .filter((value): value is number => typeof value === "number");
      const minVisibleIndex = indices.length ? Math.min(...indices) : 0;

      let removedCount = 0;
      setProfiles((current) =>
        current.filter((profile, index) => {
          const acted = actedByUserRef.current[profile.user_id];
          const shouldRemove = !!acted && index < minVisibleIndex && !visibleIds.has(profile.user_id);
          if (shouldRemove) {
            removedCount += 1;
            delete actedByUserRef.current[profile.user_id];
            return false;
          }
          return true;
        })
      );

      if (removedCount > 0) {
        setTimeout(() => {
          void loadMoreRef.current();
        }, 80);
      }
    }
  ).current;

  const keyExtractor = useCallback(
    (item: DiscoveryProfile) => String(item.id || item.user_id),
    []
  );

  const renderItem = useCallback(
    ({ item }: { item: DiscoveryProfile }) => {
      const busy = discoveryActions.getBusy(item.user_id);
      const feedback = discoveryActions.getFeedback(item.user_id);

      return (
        <DiscoveryProfileItem
          profile={item}
          viewportHeight={viewportHeight}
          likeBusy={busy.like}
          passBusy={busy.pass}
          messageBusy={busy.message}
          feedback={feedback}
          onLike={() => {
            upsellManager.registerInteraction("like_profile");
            void discoveryActions.like(item);
          }}
          onPass={() => {
            upsellManager.registerInteraction("pass_profile");
            void discoveryActions.pass(item);
          }}
          onMessage={() => {
            upsellManager.registerInteraction("message_profile");
            void discoveryActions.message({
              user_id: item.user_id,
              full_name: item.full_name,
              campus: item.campus,
              photos: item.photos?.length ? item.photos : item.primary_photo ? [item.primary_photo] : [],
            });
          }}
          onOpenProfile={() =>
            {
              void preloadProfileTimelinePosts(item.user_id, 1, 8, "posts");
              router.push({
                pathname: "/profile/[userId]",
                params: { userId: item.user_id, source: "discovery" },
              });
            }
          }
        />
      );
    },
    [discoveryActions, upsellManager, viewportHeight]
  );

  const listEmpty = useMemo(
    () => (
      <View style={styles.emptyContainer}>
        <MaterialIcons name="sentiment-very-satisfied" size={62} color={COLORS.primary} />
        <Text style={styles.emptyTitle}>No more profiles for now</Text>
        <Text style={styles.emptyText}>Check back soon for new people on your campus.</Text>
      </View>
    ),
    []
  );

  if (loading) {
    return (
      <View style={styles.screenRoot}>
        <LinearGradient
          colors={[DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      </View>
    );
  }

  if (error && profiles.length === 0) {
    return (
      <View style={styles.screenRoot}>
        <LinearGradient
          colors={[DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable
            style={styles.retryButton}
            onPress={() => void fetchProfiles(1, "reset")}
            accessibilityRole="button"
            accessibilityLabel="Retry loading discovery feed"
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screenRoot}>
      <LinearGradient
        colors={[DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFillObject}
      />
      <StatusBar style="dark" translucent backgroundColor="transparent" />
      <PremiumUpsellPopup
        visible={upsellManager.isVisible}
        variant={upsellManager.activeVariant}
        featuredPlan={upsellManager.featuredPlan}
        onPrimaryAction={() => {
          upsellManager.onPrimaryCta();
          router.push("/premium");
        }}
        onSecondaryAction={() => upsellManager.dismissUpsell("maybe_later")}
        onRequestClose={() => upsellManager.dismissUpsell("backdrop_close")}
      />

      <PremiumUpsellModal
        visible={discoveryActions.premiumGate.showUpsell}
        title="Unlock Premium Messaging"
        subtitle="Upgrade to send message requests and open more chat opportunities."
        icon="workspace-premium"
        ctaLabel="Try Premium"
        secondaryLabel="Maybe later"
        triggerSource="chat_restriction"
        onUpgrade={() => {
          discoveryActions.premiumGate.closeUpsell();
          router.push("/premium");
        }}
        onSecondaryAction={discoveryActions.premiumGate.closeUpsell}
        onClose={discoveryActions.premiumGate.closeUpsell}
      />

      <PremiumUpsellModal
        visible={showSwipeLimitModal}
        title="Unlock Unlimited Swipes"
        subtitle="You've used today's swipes. Upgrade to Premium for unlimited discovery."
        icon="workspace-premium"
        ctaLabel="Try Premium"
        secondaryLabel="Maybe later"
        triggerSource="discovery_limit"
        onUpgrade={() => {
          setShowSwipeLimitModal(false);
          router.push("/premium");
        }}
        onSecondaryAction={() => setShowSwipeLimitModal(false)}
        onClose={() => setShowSwipeLimitModal(false)}
      />

      <UpsellGlassModal
        visible={!!discoveryActions.matchNotice}
        title={discoveryActions.matchNotice?.title || "It's a match!"}
        description={discoveryActions.matchNotice?.description || "You both liked each other."}
        icon="favorite"
        featureType="New match"
        primaryCtaText={discoveryActions.matchNotice?.primaryCtaText || "Open Chat"}
        secondaryCtaText={discoveryActions.matchNotice?.secondaryCtaText || "Keep swiping"}
        onPrimaryAction={
          discoveryActions.matchNotice?.onPrimaryAction || discoveryActions.closeMatchNotice
        }
        onSecondaryAction={discoveryActions.closeMatchNotice}
        onRequestClose={discoveryActions.closeMatchNotice}
      />

      <UpsellGlassModal
        visible={!!discoveryActions.messageNotice}
        title={discoveryActions.messageNotice?.title || "Message status"}
        description={discoveryActions.messageNotice?.description || ""}
        icon="chat-bubble-outline"
        featureType="Message status"
        primaryCtaText={discoveryActions.messageNotice?.primaryCtaText || "Open Chat"}
        secondaryCtaText={discoveryActions.messageNotice?.secondaryCtaText || "Close"}
        onPrimaryAction={
          discoveryActions.messageNotice?.onPrimaryAction || discoveryActions.closeMessageNotice
        }
        onSecondaryAction={discoveryActions.closeMessageNotice}
        onRequestClose={discoveryActions.closeMessageNotice}
      />

      <View style={[styles.discoveryHeaderContainer, { paddingTop: insets.top }]}>
      <View style={styles.discoveryHeader}>
        <View style={styles.discoveryHeaderLeft}>
          <Text style={styles.discoveryTitle}>Discovery</Text>
          {!unlimitedSwipes && !isPremium && typeof remainingSwipes === "number" ? (
            <Text style={[styles.swipeCounterText, remainingSwipes === 0 && styles.swipeCounterTextDanger]}>
              {remainingSwipes > 0 ? `${remainingSwipes} swipes left today` : "Daily swipe limit reached"}
            </Text>
          ) : null}
        </View>
        <View style={styles.discoveryHeaderActions}>
          <Pressable
            style={({ pressed }) => [styles.searchHeaderButton, pressed && styles.searchHeaderButtonPressed]}
            onPress={() => router.push("/people-search")}
            android_ripple={{ color: "rgba(109,93,246,0.12)", borderless: true, radius: 18 }}
            accessibilityRole="button"
            accessibilityLabel="Search people"
          >
            <Feather name="search" size={17} color={COLORS.brand} />
          </Pressable>

          {!unlimitedSwipes && !isPremium ? (
            <Pressable
              style={({ pressed }) => [styles.goUnlimitedBtn, pressed && styles.goUnlimitedBtnPressed]}
              onPress={() => (remainingSwipes === 0 ? setShowSwipeLimitModal(true) : router.push("/premium"))}
              accessibilityRole="button"
              accessibilityLabel="Go unlimited with Premium"
            >
              <Feather name="zap" size={12} color="#FFFFFF" />
              <Text style={styles.goUnlimitedBtnText}>Unlimited</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      </View>

      <FlatList
        data={profiles}
        style={[styles.feedList, { position: "relative", zIndex: 1 }]}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={5}
        removeClippedSubviews={true}
        contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(insets.bottom + 18, 22) }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.55}
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.footerLoader}>
              <ActivityIndicator size="small" color={COLORS.primary} />
            </View>
          ) : null
        }
        ListEmptyComponent={listEmpty}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        onViewableItemsChanged={handleViewableItemsChanged}
        viewabilityConfig={{ itemVisiblePercentThreshold: 45 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: "transparent",
    position: "relative",
  },
  feedList: {
    backgroundColor: "transparent",
    zIndex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 1,
  },
  errorContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 1,
  },
  errorText: {
    color: COLORS.text,
    fontSize: 16,
    marginBottom: 16,
  },
  retryButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  retryText: {
    color: "#FFFFFF",
    fontWeight: "600",
  },
  discoveryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 12,
  },
  discoveryHeaderContainer: {
    backgroundColor: SCREEN_TINT_DISCOVERY,
    zIndex: 2,
  },
  discoveryHeaderLeft: {
    flex: 1,
    gap: 2,
  },
  discoveryTitle: {
    fontFamily: AppFonts.heading,
    fontSize: 24,
    color: COLORS.text,
    letterSpacing: -0.4,
  },
  swipeCounterText: {
    fontFamily: AppFonts.bodyMedium,
    fontSize: 12,
    color: COLORS.brand,
    marginTop: 1,
  },
  swipeCounterTextDanger: {
    fontFamily: AppFonts.bodySemiBold,
    color: "#C0294C",
  },
  goUnlimitedBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    backgroundColor: COLORS.brand,
    paddingHorizontal: 13,
    paddingVertical: 8,
    shadowColor: COLORS.brand,
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  goUnlimitedBtnPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
  goUnlimitedBtnText: {
    fontFamily: AppFonts.bodySemiBold,
    color: "#FFFFFF",
    fontSize: 11,
    letterSpacing: 0.1,
  },
  listContent: {
    paddingHorizontal: 0,
    paddingTop: 4,
    paddingBottom: 22,
    justifyContent: "flex-start",
    backgroundColor: "transparent",
  },
  discoveryHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  searchHeaderButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E4DCF5",
  },
  searchHeaderButtonPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.96 }],
  },
  footerLoader: {
    paddingVertical: 16,
    alignItems: "center",
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 80,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: COLORS.text,
    marginTop: 16,
  },
  emptyText: {
    fontSize: 14,
    color: COLORS.lightText,
    marginTop: 8,
    textAlign: "center",
  },
});

