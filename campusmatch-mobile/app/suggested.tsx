import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { getDiscoveryFeed } from "@/src/api/discovery";
import { THEME_BG } from "@/constants/palette";
import { useFollowStateStore } from "@/src/social/follow-state-store";
import { useFollowState } from "@/src/social/use-follow-state";
import { FollowButton } from "@/components/profile-view/follow-button";
import { goBackOrFallback } from "@/src/navigation/go-back";
import { useDiscoveryProfileActionsStore } from "@/src/discovery/discovery-profile-actions-store";
import { prepareDiscoveryProfiles } from "@/src/discovery/discovery-feed-helpers";
import { getDiscoveryReasonBadge } from "@/src/discovery/discovery-reason-badge";
import { preloadProfileTimelinePosts } from "@/src/api/posts";

const COLORS = {
  primary: "#F45F7A",
  primarySoft: "#FFF1F7",
  background: "transparent",
  text: "#251A2B",
  lightText: "#756A81",
};

interface SuggestedProfile {
  user_id: string;
  full_name: string;
  primary_photo: string | null;
  is_verified?: boolean;
  major?: string | null;
  graduation_year?: number | null;
  bio?: string | null;
  age?: number | null;
  campus_name?: string | null;
  campus?: string | null;
  is_following?: boolean;
  is_same_campus?: boolean;
  is_related_campus?: boolean;
  is_same_major?: boolean;
  is_same_year?: boolean;
  recommendation_score?: number;
  recommendation_reason?: string;
}

function SuggestedPersonCard({ item }: { item: SuggestedProfile }) {
  const router = useRouter();
  const follow = useFollowState(item.user_id, !!item.is_following);
  const primaryReasonBadge = useMemo(() => getDiscoveryReasonBadge(item), [item]);

  const subtitle = useMemo(() => {
    const chunks = [item.major, item.campus_name || item.campus].filter(Boolean);
    if (chunks.length > 0) {
      return chunks.join(" • ");
    }
    if (item.bio) {
      return item.bio;
    }
    return "Discover someone new";
  }, [item.bio, item.campus, item.campus_name, item.major]);

  return (
    <View style={styles.card}>
      <Pressable
        style={styles.cardMain}
        onPress={() => {
          void preloadProfileTimelinePosts(item.user_id, 1, 8, "posts");
          router.push({ pathname: "/profile/[userId]", params: { userId: item.user_id, source: "suggested_people" } } as any);
        }}
      >
        <Image
          source={item.primary_photo ? { uri: item.primary_photo } : require("@/assets/branding/icon.png")}
          style={styles.avatar}
        />

        <View style={styles.cardContent}>
          <View style={styles.nameRow}>
            <Text style={styles.nameText} numberOfLines={1}>
              {item.full_name || "CampusMatch User"}
            </Text>
            {item.is_verified ? <Ionicons name="checkmark-circle" size={16} color="#5E8CFF" /> : null}
          </View>

          {primaryReasonBadge ? (
            <View style={styles.reasonPill}>
              <MaterialIcons name={primaryReasonBadge.icon} size={12} color="#8B4FC2" />
              <Text style={styles.reasonPillText} numberOfLines={1}>
                {primaryReasonBadge.label}
              </Text>
            </View>
          ) : null}

          <Text style={styles.subtitleText} numberOfLines={2}>
            {subtitle}
          </Text>
        </View>
      </Pressable>

      <FollowButton
        isFollowing={follow.isFollowing}
        busy={follow.isBusy}
        onPress={() => {
          if (follow.isFollowing) {
            return;
          }
          void follow.toggle();
        }}
        style={styles.followButton}
      />
    </View>
  );
}

export default function SuggestedScreen() {
  const seedFollowStates = useFollowStateStore((state) => state.seedFollowStates);
  const getRecentProfileDecisions = useDiscoveryProfileActionsStore(
    (state) => state.getRecentDecisions
  );
  const [profiles, setProfiles] = useState<SuggestedProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const suggestionsRequestGenerationRef = useRef(0);

  const loadSuggestions = useCallback(
    async (isRefresh = false) => {
      const requestGeneration = ++suggestionsRequestGenerationRef.current;

      try {
        if (isRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }

        const res = await getDiscoveryFeed(
          { page_size: 28, context: "home_inline" },
          { force: isRefresh }
        );
        const nextProfiles = prepareDiscoveryProfiles(
          (res.results || []) as SuggestedProfile[],
          {
            recentDecisions: getRecentProfileDecisions(),
          }
        );

        if (requestGeneration !== suggestionsRequestGenerationRef.current) {
          return;
        }

        setProfiles(nextProfiles);
        seedFollowStates(
          Object.fromEntries(
            nextProfiles.map((profile) => [profile.user_id, !!profile.is_following])
          )
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [getRecentProfileDecisions, seedFollowStates]
  );

  useEffect(() => {
    void loadSuggestions();
  }, [loadSuggestions]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />

      <View style={styles.header}>
        <Pressable
          style={styles.backButton}
          onPress={() =>
            goBackOrFallback({
              signedInFallback: "/(tabs)/home",
              signedOutFallback: "/login",
            })
          }
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </Pressable>
        <View>
          <Text style={styles.title}>Suggested people</Text>
          <Text style={styles.subtitle}>People you might want to follow this week</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      ) : (
        <FlatList
          data={profiles}
          renderItem={({ item }) => <SuggestedPersonCard item={item} />}
          keyExtractor={(item) => item.user_id}
          contentContainerStyle={styles.listContent}
          refreshing={refreshing}
          onRefresh={() => loadSuggestions(true)}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyTitle}>No suggestions right now</Text>
              <Text style={styles.emptyText}>We are learning your vibe. Check back in a little bit.</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: THEME_BG,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 12,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.74)",
    backgroundColor: "rgba(255,255,255,0.72)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: "800",
  },
  subtitle: {
    color: COLORS.lightText,
    fontSize: 13,
    marginTop: 2,
  },
  loaderWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  listContent: {
    paddingHorizontal: 12,
    paddingBottom: 28,
    gap: 10,
    backgroundColor: THEME_BG,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.8)",
    backgroundColor: "rgba(252,247,255,0.74)",
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    shadowColor: "#B881CF",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 2,
  },
  cardMain: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.primarySoft,
  },
  cardContent: {
    flex: 1,
    minWidth: 0,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  nameText: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "700",
    flexShrink: 1,
  },
  subtitleText: {
    color: COLORS.lightText,
    fontSize: 12,
    marginTop: 4,
    lineHeight: 16,
  },
  reasonPill: {
    alignSelf: "flex-start",
    marginTop: 6,
    marginBottom: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(225,204,245,0.92)",
    backgroundColor: "rgba(255,250,255,0.94)",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  reasonPillText: {
    color: "#7B4D9D",
    fontSize: 11,
    fontWeight: "700",
  },
  followButton: {
    minWidth: 96,
  },
  emptyWrap: {
    marginTop: 56,
    alignItems: "center",
    paddingHorizontal: 28,
  },
  emptyTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "700",
  },
  emptyText: {
    color: COLORS.lightText,
    marginTop: 6,
    textAlign: "center",
  },
});
