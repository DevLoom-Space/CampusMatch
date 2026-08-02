import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { router, type Href } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppPalette, DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT } from "@/constants/palette";
import ChatImageViewer from "@/components/chat/chat-image-viewer";
import { HomeFeedPost } from "@/components/home/home-feed-post";
import { ProfileActionRow } from "@/components/profile-view/profile-action-row";
import { ProfileMetaSection } from "@/components/profile-view/profile-meta-section";
import { MutualConnections } from "@/components/profile-view/mutual-connections";
import { SocialProfileHeader } from "@/components/profile-view/social-profile-header";
import { PremiumUpsellModal } from "@/components/premium/premium-upsell-modal";
import { UpsellGlassModal } from "@/components/premium/upsell-glass-modal";
import { ProgressiveImage, buildProgressiveThumbnailUri } from "@/components/ui/progressive-image";

import { likePost, preloadProfileTimelinePosts, type Post, type ProfileTimelineTab } from "@/src/api/posts";
import { getPublicProfile } from "@/src/api/profile";
import { useAuthStore } from "@/src/api/store/authStore";
import { useDiscoveryActions, type DiscoveryProfileLite } from "@/src/discovery/use-discovery-actions";
import { formatCount, formatStatLabel } from "@/src/profile/format-profile-stat";
import { formatHandle } from "@/src/profile/format-handle";
import { mergePostWithEngagement, usePostEngagementStore } from "@/src/posts/post-engagement-store";
import { useProfileTimelinePosts } from "@/src/profile-view/use-profile-timeline";
import { useDiscoveryProfileActionsStore } from "@/src/discovery/discovery-profile-actions-store";
import { useFollowState } from "@/src/social/use-follow-state";
import { goBackOrFallback } from "@/src/navigation/go-back";
import { showSubtleErrorToast } from "@/src/ui/subtle-toast";

type ProfileViewScreenProps = {
  userId: string;
  source?: string;
};

type PublicProfile = {
  user_id: string;
  full_name: string;
  username?: string | null;
  display_handle?: string | null;
  age: number | null;
  bio?: string | null;
  campus?: string | null;
  year_of_study?: string | null;
  major?: string | null;
  cover_image_url?: string | null;
  last_active_status?: string | null;
  is_following?: boolean;
  is_verified?: boolean;
  is_premium?: boolean;
  followers_count?: number;
  following_count?: number;
  primary_photo?: string | null;
  photos?: ({ image_url?: string | null } | string)[];
  mutual_count?: number;
  mutuals?: { id: string; username?: string | null; full_name?: string | null; avatar?: string | null }[];
};

type TimelineFeedItem = { kind: "tabs" } | { kind: "loading" } | { kind: "empty" } | Post;

function normalizePhoto(photo: { image_url?: string | null } | string | null | undefined) {
  if (!photo) return "";
  return typeof photo === "string" ? photo : photo.image_url || "";
}

function getProfilePhotos(profile: PublicProfile | null) {
  if (!profile) return [];

  const photoUrls = (profile.photos || []).map(normalizePhoto).filter(Boolean) as string[];
  if (photoUrls.length) return photoUrls;
  if (profile.primary_photo) return [profile.primary_photo];
  return [];
}

const AnimatedFlatList = Animated.createAnimatedComponent(FlatList) as unknown as typeof FlatList;

export function ProfileViewScreen({
  userId,
  source = "other",
}: ProfileViewScreenProps) {
  const entryAnim = useRef(new Animated.Value(0)).current;
  const insets = useSafeAreaInsets();
  const { height: viewportHeight, width: viewportWidth } = useWindowDimensions();
  const authUserId = useAuthStore((state) => state.authUserId);
  const setDiscoveryDecision = useDiscoveryProfileActionsStore((state) => state.setDecision);

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [imageViewerVisible, setImageViewerVisible] = useState(false);
  const [imageViewerUri, setImageViewerUri] = useState<string | null>(null);

  const isDiscoveryVariant = source === "discovery";

  const discoveryActions = useDiscoveryActions({
    canAct: () => true,
    onSwipesLeftUpdate: () => {},
    onDecisionRecorded: (actedUserId, decision) => {
      setDiscoveryDecision(actedUserId, decision);
    },
  });

  const follow = useFollowState(profile?.user_id, !!profile?.is_following);

  const coverHeight = useMemo(() => {
    const widthDriven = Math.round((viewportWidth - 32) * 0.92);
    const heightDriven = Math.round(viewportHeight * 0.3);
    return Math.max(240, Math.min(340, Math.min(widthDriven, heightDriven + 44)));
  }, [viewportHeight, viewportWidth]);

  const socialCoverHeight = useMemo(() => {
    const widthDriven = Math.round(viewportWidth * 0.5);
    const heightDriven = Math.round(viewportHeight * 0.22);
    return Math.max(156, Math.min(206, Math.min(widthDriven, heightDriven + 16)));
  }, [viewportHeight, viewportWidth]);
  const socialHeroHeight = useMemo(
    () => socialCoverHeight + insets.top + 24,
    [insets.top, socialCoverHeight]
  );

  const photos = useMemo(() => getProfilePhotos(profile), [profile]);
  const avatarUri = profile?.primary_photo || photos[0] || null;
  const heroImageUri = profile?.cover_image_url || photos[0] || profile?.primary_photo || null;
  const profilePrefetchUris = useMemo(
    () =>
      Array.from(
        new Set(
          [heroImageUri, avatarUri, ...photos.slice(0, 4)].filter(Boolean) as string[]
        )
      ),
    [avatarUri, heroImageUri, photos]
  );
  const isOwnProfileView =
    !!authUserId && !!profile?.user_id && String(authUserId) === String(profile.user_id);
  const fallbackRoute = useMemo<Href>(() => {
    switch (source) {
      case "discovery":
        return "/(tabs)/explore";
      case "likes":
        return "/likes";
      case "suggested_people":
        return "/suggested";
      case "notifications":
        return "/notifications";
      case "chat":
        return "/(tabs)/chat";
      case "preview":
        return "/(tabs)/profile";
      case "home":
        return "/(tabs)/home";
      default:
        return isOwnProfileView ? "/(tabs)/profile" : "/(tabs)/home";
    }
  }, [isOwnProfileView, source]);
  const handleSafeBack = useCallback(() => {
    goBackOrFallback({
      signedInFallback: fallbackRoute,
      signedOutFallback: "/login",
    });
  }, [fallbackRoute]);

  const publicStats = useMemo(
    () => [
      {
        key: "followers",
        icon: "groups-2" as const,
        label: formatStatLabel(profile?.followers_count ?? 0, "Follower", "Followers"),
        value: profile?.followers_count ?? 0,
      },
      {
        key: "following",
        icon: "favorite-border" as const,
        label: formatStatLabel(profile?.following_count ?? 0, "Following", "Following"),
        value: profile?.following_count ?? 0,
      },
    ],
    [profile?.followers_count, profile?.following_count]
  );

  const actionableProfile = useMemo<DiscoveryProfileLite | null>(() => {
    if (!profile?.user_id) return null;

    return {
      user_id: profile.user_id,
      full_name: profile.full_name,
      campus: profile.campus ?? null,
      photos,
    };
  }, [photos, profile]);

  const busyState = actionableProfile
    ? discoveryActions.getBusy(actionableProfile.user_id)
    : { like: false, pass: false, message: false };

  const discoveryFeedback = actionableProfile
    ? discoveryActions.getFeedback(actionableProfile.user_id)
    : undefined;

  const [activeTimelineTab, setActiveTimelineTab] = useState<ProfileTimelineTab>("posts");
  const listRef = useRef<FlatList<any> | null>(null);
  const engagementByPostId = usePostEngagementStore((state) => state.engagementByPostId);
  const setPostEngagement = usePostEngagementStore((state) => state.setPostEngagement);
  const setPostLikeBusy = usePostEngagementStore((state) => state.setPostLikeBusy);
  const timeline = useProfileTimelinePosts(profile?.user_id, activeTimelineTab, {
    pageSize: 8,
  });
  const timelinePosts = useMemo(
    () => timeline.posts.map((post) => mergePostWithEngagement(post, engagementByPostId[String(post.id)])),
    [engagementByPostId, timeline.posts]
  );
  const visibleTimelinePosts = useMemo(() => {
    if (!profile?.user_id) {
      return timelinePosts;
    }

    if (activeTimelineTab === "replies") {
      return timelinePosts;
    }

    const profileUserId = String(profile.user_id);
    return timelinePosts.filter((post) => String(post.author_id) === profileUserId);
  }, [activeTimelineTab, profile?.user_id, timelinePosts]);

  const timelinePostsRef = useRef<Post[]>(timelinePosts);
  const feedMediaWidth = Math.max(300, Math.round(viewportWidth - 32));

  useEffect(() => {
    timelinePostsRef.current = timelinePosts;
  }, [timelinePosts]);

  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [activeTimelineTab, profile?.user_id]);

  useEffect(() => {
    if (!profile?.user_id) return;

    void preloadProfileTimelinePosts(profile.user_id, 1, 8, activeTimelineTab);
  }, [activeTimelineTab, profile?.user_id]);

  const handleLikePost = useCallback(
    async (postId: string) => {
      const postIdKey = String(postId);
      if (usePostEngagementStore.getState().busyByPostId[postIdKey]) {
        return;
      }

      const currentPost = timelinePostsRef.current.find((post) => String(post.id) === postIdKey);
      if (!currentPost) {
        return;
      }

      const previousState = {
        likes_count: Number(currentPost.likes_count || 0),
        is_liked: !!currentPost.is_liked,
        my_reaction: currentPost.my_reaction ?? null,
        reaction_counts: currentPost.reaction_counts || [],
      };

      const optimisticState = {
        ...previousState,
        is_liked: !previousState.is_liked,
        likes_count: previousState.is_liked
          ? Math.max(0, previousState.likes_count - 1)
          : previousState.likes_count + 1,
      };

      setPostLikeBusy(postIdKey, true);
      setPostEngagement(postIdKey, optimisticState);
      timeline.setPosts((current) =>
        current.map((post) => (String(post.id) === postIdKey ? { ...post, ...optimisticState } : post))
      );

      void Haptics.selectionAsync();

      try {
        const response = await likePost(postIdKey);
        const serverState = {
          likes_count: Number(response.likes_count || 0),
          is_liked: !!response.is_liked,
          my_reaction: response.my_reaction ?? null,
          reaction_counts: response.reaction_counts || [],
        };

        setPostEngagement(postIdKey, serverState);
        timeline.setPosts((current) =>
          current.map((post) => (String(post.id) === postIdKey ? { ...post, ...serverState } : post))
        );
      } catch {
        setPostEngagement(postIdKey, previousState);
        timeline.setPosts((current) =>
          current.map((post) => (String(post.id) === postIdKey ? { ...post, ...previousState } : post))
        );
        showSubtleErrorToast("Couldn't update like. Try again.");
      } finally {
        setPostLikeBusy(postIdKey, false);
      }
    },
    [setPostEngagement, setPostLikeBusy, timeline]
  );

  const feedItems = useMemo(() => {
    const items: TimelineFeedItem[] = [{ kind: "tabs" }];

    if (timeline.loading && visibleTimelinePosts.length === 0) {
      items.push({ kind: "loading" });
      return items;
    }

    if (visibleTimelinePosts.length === 0) {
      items.push({ kind: "empty" });
      return items;
    }

    items.push(...visibleTimelinePosts);
    return items;
  }, [timeline.loading, visibleTimelinePosts]);

  const scrollY = useRef(new Animated.Value(0)).current;
  const coverScale = scrollY.interpolate({
    inputRange: [-140, 0, 120],
    outputRange: [1.18, 1, 0.96],
    extrapolate: "clamp",
  });
  const avatarScale = scrollY.interpolate({
    inputRange: [0, 140],
    outputRange: [1, 0.72],
    extrapolate: "clamp",
  });
  const avatarTranslateY = scrollY.interpolate({
    inputRange: [0, 140],
    outputRange: [0, -18],
    extrapolate: "clamp",
  });
  const headerTranslateY = scrollY.interpolate({
    inputRange: [0, 180],
    outputRange: [0, -100],
    extrapolate: "clamp",
  });
  const stickyBarOpacity = scrollY.interpolate({
    inputRange: [20, 80],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });

  const openProfile = useCallback(
    (targetUserId: string, nextSource: string) => {
      if (authUserId && String(authUserId) === String(targetUserId)) {
        router.push("/(tabs)/profile" as any);
        return;
      }

      router.push({
        pathname: "/profile/[userId]",
        params: { userId: targetUserId, source: nextSource },
      } as any);
    },
    [authUserId]
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        getPublicProfile(userId).then((data) => {
          if (data) setProfile(data as PublicProfile);
        }),
        timeline.refetch?.(),
      ]);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      console.log("[profile-view] refresh error:", err);
    } finally {
      setRefreshing(false);
    }
  }, [timeline, userId]);

  const handleTabPress = useCallback((tab: ProfileTimelineTab) => {
    setActiveTimelineTab(tab);
  }, []);

  const openImageViewer = useCallback((uri: string | null | undefined) => {
    const nextUri = typeof uri === "string" ? uri.trim() : "";
    if (!nextUri) {
      return;
    }

    setImageViewerUri(nextUri);
    setImageViewerVisible(true);
  }, []);

  const closeImageViewer = useCallback(() => {
    setImageViewerVisible(false);
  }, []);

  const openFollowList = useCallback(
    (type: "followers" | "following") => {
      if (!profile?.user_id) {
        return;
      }

      router.push({
        pathname: "/follow-list",
        params: {
          type,
          userId: profile.user_id,
        },
      } as any);
    },
    [profile?.user_id]
  );

  const refreshControl = useMemo(
    () => <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />,
    [handleRefresh, refreshing]
  );

  const renderTimelineTab = useCallback(
    ({ item }: { item: { kind: "tabs" } }) => {
      return (
        <View style={styles.timelineTabsWrap}>
          <View style={styles.timelineTabsRail}>
            {(["posts", "replies", "media"] as ProfileTimelineTab[]).map((tab) => {
              const isActive = activeTimelineTab === tab;
              const label = tab === "posts" ? "Posts" : tab === "replies" ? "Replies" : "Media";

              return (
                <Pressable
                  key={tab}
                  onPress={() => handleTabPress(tab)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isActive }}
                  style={({ pressed }) => [
                    styles.timelineTabButton,
                    isActive && styles.timelineTabButtonActive,
                    pressed && styles.timelineTabButtonPressed,
                  ]}
                >
                  <Text style={[styles.timelineTabText, isActive && styles.timelineTabTextActive]}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      );
    },
    [activeTimelineTab, handleTabPress]
  );

  const renderTimelinePost = useCallback(
    ({ item }: { item: Post }) => (
      <HomeFeedPost
        post={item}
        mediaWidth={feedMediaWidth}
        onLikePost={handleLikePost}
        onOpenProfile={openProfile}
        onSharePost={() => {}}
        onOpenComments={() => {}}
        onPostImageTap={() => {}}
      />
    ),
    [feedMediaWidth, handleLikePost, openProfile]
  );

  useEffect(() => {
    Animated.timing(entryAnim, {
      toValue: 1,
      duration: 260,
      useNativeDriver: true,
    }).start();
  }, [entryAnim]);

  useEffect(() => {
    let active = true;

    const loadProfile = async () => {
      if (__DEV__) {
        console.log("[profile-view] fetching profile for userId:", userId);
      }
      try {
        setLoading(true);
        setLoadError(null);
        setActivePhotoIndex(0);

        const data = await getPublicProfile(userId);
        if (!active) return;

        if (!data) {
          setProfile(null);
          setLoadError("Couldn't load this profile.");
          return;
        }

        setProfile(data as PublicProfile);
        if (__DEV__) {
          console.log("[profile-view] public profile loaded successfully", {
            userId,
            userName: data?.user?.name,
            postsCount: data?.posts_count,
          });
        }
      } catch (error: any) {
        if (!active) return;

        if (__DEV__) {
          console.log("[profile-view] public profile failed", {
            userId,
            source,
            baseURL: error?.config?.baseURL,
            url: error?.config?.url,
            status: error?.response?.status,
            errorMessage: error?.message,
            errorCode: error?.code,
            errorData: error?.response?.data,
          });
        }

        const detail =
          typeof error?.response?.data?.error === "string"
            ? error.response.data.error
            : typeof error?.response?.data?.detail === "string"
              ? error.response.data.detail
              : null;

        setProfile(null);
        setLoadError(detail || "Couldn't load this profile right now.");
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void loadProfile();

    return () => {
      active = false;
    };
  }, [source, userId]);

  useEffect(() => {
    if (!isDiscoveryVariant || !discoveryFeedback) return;

    const timeout = setTimeout(() => {
      handleSafeBack();
    }, 420);

    return () => clearTimeout(timeout);
  }, [discoveryFeedback, handleSafeBack, isDiscoveryVariant]);

  useEffect(() => {
    if (!profilePrefetchUris.length) return;

    void ExpoImage.prefetch(profilePrefetchUris, { cachePolicy: "disk" }).catch(() => {
      // Best-effort cache warmup; rendering still falls back to normal progressive loading.
    });
  }, [profilePrefetchUris]);

  const handleLike = useCallback(() => {
    if (!actionableProfile) return;
    void discoveryActions.like(actionableProfile);
  }, [actionableProfile, discoveryActions]);

  const handlePass = useCallback(() => {
    if (!actionableProfile) return;
    void discoveryActions.pass(actionableProfile);
  }, [actionableProfile, discoveryActions]);

  const handleMessage = useCallback(() => {
    if (!actionableProfile) return;
    void discoveryActions.message(actionableProfile);
  }, [actionableProfile, discoveryActions]);

  const syncViewedProfileFollowState = useCallback((nextFollowing: boolean) => {
    setProfile((current) => {
      if (!current) return current;

      const wasFollowing = !!current.is_following;
      if (wasFollowing === nextFollowing) return current;

      const currentFollowers = Number(current.followers_count ?? 0);
      const delta = nextFollowing ? 1 : -1;

      return {
        ...current,
        is_following: nextFollowing,
        followers_count: Math.max(0, currentFollowers + delta),
      };
    });
  }, []);

  const handleFollowToggle = useCallback(async () => {
    if (!profile?.user_id || follow.isBusy) return;

    const currentFollowing = follow.isFollowing;
    const optimisticNext = !currentFollowing;

    // Optimistic UI: reflect follower count immediately.
    syncViewedProfileFollowState(optimisticNext);
    void Haptics.selectionAsync();

    const resolvedFollowing = await follow.toggle();

    if (resolvedFollowing !== optimisticNext) {
      // Roll back optimistic change if API call fails.
      syncViewedProfileFollowState(resolvedFollowing);
      return;
    }
  }, [follow, profile?.user_id, syncViewedProfileFollowState]);

  if (loading || discoveryActions.premiumGate.loading) {
    return (
      <View style={styles.screenBackground}>
        <LinearGradient
          colors={[DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={styles.centerWrap}>
          <ActivityIndicator size="large" color="#F45F7A" />
        </View>
      </View>
    );
  }

  if (loadError || !profile) {
    return (
      <View style={styles.screenBackground}>
        <LinearGradient
          colors={[DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={styles.centerWrap}>
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Profile unavailable</Text>
            <Text style={styles.errorText}>
              {loadError || "This profile could not be opened."}
            </Text>
            <Pressable style={styles.errorButton} onPress={handleSafeBack}>
              <Text style={styles.errorButtonText}>Go back</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screenBackground}>
      <LinearGradient
        colors={[DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFillObject}
      />
      <AnimatedFlatList
        ref={listRef}
        style={styles.container}
        data={feedItems}
        keyExtractor={(item, index) => {
          if ("kind" in item) {
            return item.kind === "tabs"
              ? `tabs-${activeTimelineTab}`
              : `${item.kind}-${activeTimelineTab}`;
          }

          return String(item.id);
        }}
        renderItem={({ item }) => {
          if ("kind" in item) {
            if (item.kind === "tabs") {
              return renderTimelineTab({ item });
            }

            if (item.kind === "loading") {
              return (
                <View style={styles.timelineLoadingWrap}>
                  <ActivityIndicator size="small" color={AppPalette.brand.primary} />
                </View>
              );
            }

            return (
              <View style={styles.timelineEmptyWrap}>
                <View style={styles.timelineEmptyCard}>
                  <LinearGradient
                    colors={["#A78BFA", "#8B5CF6"]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.timelineEmptyIconContainer}
                  >
                    <MaterialIcons
                      name={
                        activeTimelineTab === "replies"
                          ? "chat-bubble-outline"
                          : activeTimelineTab === "media"
                            ? "image"
                            : "dashboard"
                      }
                      size={48}
                      color="#FFFFFF"
                    />
                  </LinearGradient>
                  <Text style={styles.timelineEmptyTitle}>
                    {activeTimelineTab === "replies"
                      ? "No replies yet"
                      : activeTimelineTab === "media"
                        ? "No media yet"
                        : "No posts yet"}
                  </Text>
                  <Text style={styles.timelineEmptyText}>
                    {activeTimelineTab === "replies"
                      ? "Replies from this profile will appear here."
                      : activeTimelineTab === "media"
                        ? "Shared photos and videos will appear here."
                        : "When they post, the timeline will fill in here."}
                  </Text>
                </View>
              </View>
            );
          }

          return renderTimelinePost({ item });
        }}
        stickyHeaderIndices={[1]}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: isDiscoveryVariant ? Math.max(insets.top + 12, 24) : 0,
          paddingBottom: Math.max(insets.bottom + 60, 72),
          paddingHorizontal: 0,
          backgroundColor: "transparent",
        }}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
        })}
        scrollEventThrottle={16}
        refreshControl={refreshControl}
        ListHeaderComponent={
          <View style={{ backgroundColor: "transparent" }}>
            {isDiscoveryVariant ? (
              <>
                <View style={styles.discoverySectionHeader}>
                  <Text style={styles.discoverySectionEyebrow}>Discovery</Text>
                  <Text style={styles.discoverySectionTitle}>Nearby Students</Text>
                </View>

                <View style={[styles.imageWrap, { height: coverHeight }]}>
                  {photos[activePhotoIndex] ? (
                    <Pressable
                      style={styles.imagePressable}
                      onPress={() => openImageViewer(photos[activePhotoIndex])}
                      accessibilityRole="button"
                      accessibilityLabel="Open profile photo"
                    >
                      <ProgressiveImage
                        sourceUri={photos[activePhotoIndex]}
                        thumbnailUri={buildProgressiveThumbnailUri(photos[activePhotoIndex], 96)}
                        style={styles.image}
                        contentFit="cover"
                        recycleKey={`profile-photo:${userId}:${activePhotoIndex}`}
                      />
                    </Pressable>
                  ) : (
                    <View style={styles.imageFallback}>
                      <MaterialIcons name="person" size={54} color="#AAA" />
                    </View>
                  )}

                  {photos.length > 1 ? (
                    <>
                      <Pressable
                        style={styles.imageTapLeft}
                        onPress={() =>
                          setActivePhotoIndex((current) => (current - 1 + photos.length) % photos.length)
                        }
                      />
                      <Pressable
                        style={styles.imageTapRight}
                        onPress={() =>
                          setActivePhotoIndex((current) => (current + 1) % photos.length)
                        }
                      />
                      <View style={styles.imageDotsRow}>
                        {photos.map((photo, index) => (
                          <View
                            key={`${photo}-${index}`}
                            style={[
                              styles.imageDot,
                              index === activePhotoIndex && styles.imageDotActive,
                            ]}
                          />
                        ))}
                      </View>
                    </>
                  ) : null}

                  <Pressable
                    style={styles.backBtn}
                    onPress={handleSafeBack}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Go back"
                  >
                    <MaterialIcons name="arrow-back" size={20} color="#FFF" />
                  </Pressable>

                  <LinearGradient
                    colors={["transparent", "rgba(0,0,0,0.25)"]}
                    style={styles.imageShade}
                  />

                  {discoveryFeedback ? (
                    <View style={styles.feedbackIconWrap}>
                      <MaterialIcons
                        name={discoveryFeedback === "like" ? "favorite" : "close"}
                        size={48}
                        color="#FFFFFF"
                      />
                    </View>
                  ) : null}
                </View>

                <View style={styles.discoveryMetaSection}>
                  <ProfileMetaSection
                    fullName={profile.full_name}
                    age={profile.age}
                    isVerified={profile.is_verified}
                    isPremium={profile.is_premium}
                    campus={profile.campus}
                    yearOfStudy={profile.year_of_study ?? undefined}
                    major={profile.major ?? undefined}
                    lastActiveStatus={profile.last_active_status ?? undefined}
                    bio={profile.bio ?? undefined}
                    follow={{
                      isFollowing: follow.isFollowing,
                      busy: follow.isBusy,
                      onPress: handleFollowToggle,
                    }}
                    layout="discovery"
                  >
                    <ProfileActionRow
                      onPass={handlePass}
                      onLike={handleLike}
                      onMessage={handleMessage}
                      passBusy={busyState.pass}
                      likeBusy={busyState.like}
                      messageBusy={busyState.message}
                    />
                  </ProfileMetaSection>
                </View>
              </>
            ) : (
                <View style={styles.socialColumn}>
                <View
                  style={[
                    styles.socialCoverWrap,
                    {
                      height: socialHeroHeight,
                      marginTop: -insets.top,
                    },
                  ]}
                >
                    <Pressable
                      style={styles.socialCoverMediaPressable}
                      onPress={() => openImageViewer(heroImageUri)}
                      accessibilityRole="button"
                      accessibilityLabel="Open background photo"
                    >
                      <Animated.View style={[
                        styles.socialCoverMediaShell,
                        { transform: [{ scale: coverScale }] }
                      ]}>
                        {heroImageUri ? (
                          <ProgressiveImage
                            sourceUri={heroImageUri}
                            thumbnailUri={buildProgressiveThumbnailUri(heroImageUri, 160)}
                            style={styles.socialCoverImage}
                            contentFit="cover"
                            recycleKey={`profile-hero:${userId}`}
                          />
                        ) : (
                          <LinearGradient
                            colors={["rgba(201,156,255,0.3)", "rgba(246,166,212,0.22)", "rgba(255,255,255,0.82)"]}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={styles.socialCoverFallback}
                          />
                        )}
                        <LinearGradient
                          colors={["rgba(13,10,23,0.44)", "rgba(13,10,23,0.03)", "rgba(13,10,23,0.68)"]}
                          locations={[0, 0.48, 1]}
                          start={{ x: 0.5, y: 0 }}
                          end={{ x: 0.5, y: 1 }}
                          style={styles.socialCoverShade}
                        />
                      </Animated.View>
                    </Pressable>
                  <Animated.View style={[styles.socialCoverAvatarWrap, { transform: [{ translateY: avatarTranslateY }, { scale: avatarScale }] }]}>
                    <Pressable
                      style={styles.socialCoverAvatarPressable}
                      onPress={() => openImageViewer(avatarUri)}
                      accessibilityRole="button"
                      accessibilityLabel="Open profile photo"
                    >
                      <LinearGradient
                        colors={["#C99CFF", "#F6A6D4", "#FFF7FB"]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={styles.socialCoverAvatarOuter}
                      >
                        <View style={styles.socialCoverAvatarInner}>
                          {avatarUri ? (
                            <ProgressiveImage
                              sourceUri={avatarUri}
                              thumbnailUri={buildProgressiveThumbnailUri(avatarUri, 96)}
                              style={styles.socialCoverAvatarImage}
                              contentFit="cover"
                              recycleKey={`profile-avatar:${userId}`}
                            />
                          ) : (
                            <View style={styles.socialCoverAvatarFallback}>
                              <MaterialIcons name="person" size={34} color="#9C79AF" />
                            </View>
                          )}
                        </View>
                      </LinearGradient>
                    </Pressable>
                  </Animated.View>
                </View>

                <View style={styles.socialBodySurface}>
                  <View style={styles.socialHeaderCard}>
                    <SocialProfileHeader
                      fullName={profile.full_name}
                      displayHandle={formatHandle(profile.display_handle, profile.username)}
                      age={profile.age}
                      isVerified={profile.is_verified}
                      isPremium={profile.is_premium}
                      campus={profile.campus}
                      yearOfStudy={profile.year_of_study ?? undefined}
                      major={profile.major ?? undefined}
                      lastActiveStatus={profile.last_active_status ?? undefined}
                      bio={profile.bio}
                      follow={
                        isOwnProfileView
                          ? undefined
                          : {
                              isFollowing: follow.isFollowing,
                              busy: follow.isBusy,
                              onPress: handleFollowToggle,
                            }
                      }
                      messageBusy={isOwnProfileView ? undefined : busyState.message}
                      onMessage={isOwnProfileView ? undefined : handleMessage}
                      showAvatar={false}
                      showActivityStatus={false}
                    />
                  </View>

                  <View style={styles.socialStatsCard}>
                    <View style={styles.statsRow}>
                      {publicStats.map((stat, index) => (
                        <React.Fragment key={stat.key}>
                          {index > 0 ? <View style={styles.statDivider} /> : null}
                          <Pressable
                            style={styles.statItem}
                            onPress={() => openFollowList(stat.key as "followers" | "following")}
                            accessibilityRole="button"
                            accessible
                            accessibilityLabel={formatCount(stat.value, stat.label, stat.label)}
                          >
                            <Text style={styles.statValue}>{stat.value}</Text>
                            <View style={styles.statMetaRow}>
                              <MaterialIcons name={stat.icon} size={13} color="#8C4FB1" />
                              <Text style={styles.statLabel}>{stat.label}</Text>
                            </View>
                          </Pressable>
                        </React.Fragment>
                      ))}
                    </View>
                  </View>

                  <MutualConnections
                    mutuals={profile.mutuals || []}
                    mutualCount={profile.mutual_count || 0}
                    targetUserId={profile.user_id}
                  />
                </View>
              </View>
            )}
          </View>
        }
        ListFooterComponent={
          timeline.loadingMore ? (
            <View style={styles.timelineFooterWrap}>
              <ActivityIndicator size="small" color={AppPalette.brand.primary} />
            </View>
          ) : null
        }
        onEndReached={() => {
          timeline.loadMore();
        }}
        onEndReachedThreshold={0.6}
        removeClippedSubviews
        initialNumToRender={4}
        maxToRenderPerBatch={6}
        updateCellsBatchingPeriod={32}
        windowSize={7}
      />

      <Animated.View
        pointerEvents="none"
        style={[
          styles.stickyTopBar,
          {
            opacity: stickyBarOpacity,
            transform: [{ translateY: headerTranslateY }],
          },
        ]}
      >
        <BlurView intensity={92} style={StyleSheet.absoluteFillObject} />
        <View style={styles.stickyTopBarInner}>
          <Text style={styles.stickyTopBarTitle} numberOfLines={1}>
            {profile?.full_name}
          </Text>
        </View>
      </Animated.View>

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

      <ChatImageViewer
        images={imageViewerUri ? [{ uri: imageViewerUri }] : []}
        imageIndex={0}
        visible={imageViewerVisible}
        onRequestClose={closeImageViewer}
        presentationStyle="fullScreen"
        animationType="fade"
        backgroundColor="#050505"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screenBackground: {
    flex: 1,
    backgroundColor: "transparent",
  },
  container: {
    flex: 1,
    backgroundColor: "transparent",
  },
  centerWrap: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16,
  },
  imageWrap: {
    borderRadius: 0,
    overflow: "hidden",
    backgroundColor: "#EEE",
    marginTop: 0,
    marginBottom: 0,
    position: "relative",
  },
  imagePressable: {
    flex: 1,
  },
  image: {
    width: "100%",
    height: "100%",
  },
  imageFallback: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(244,237,249,0.9)",
  },
  imageShade: {
    ...StyleSheet.absoluteFillObject,
  },
  imageTapLeft: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: "33%",
  },
  imageTapRight: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
    width: "33%",
  },
  imageDotsRow: {
    position: "absolute",
    top: 12,
    alignSelf: "center",
    flexDirection: "row",
    gap: 5,
  },
  imageDot: {
    width: 15,
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.5)",
  },
  imageDotActive: {
    backgroundColor: "#FFFFFF",
  },
  backBtn: {
    position: "absolute",
    top: 14,
    left: 14,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.25)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
    elevation: 2,
  },
  feedbackIconWrap: {
    position: "absolute",
    alignSelf: "center",
    top: "40%",
    borderRadius: 999,
    padding: 8,
    backgroundColor: "rgba(244,95,122,0.42)",
  },
  discoveryMetaSection: {
    backgroundColor: "#FFFFFF",
  },
  discoverySectionHeader: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    gap: 2,
  },
  discoverySectionEyebrow: {
    color: "#8B5CF6",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.7,
    textTransform: "uppercase",
  },
  discoverySectionTitle: {
    color: "#1E293B",
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  discoveryPostsWrap: {
    marginTop: 0,
  },
  socialColumn: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
    backgroundColor: "transparent",
  },
  socialBodySurface: {
    marginTop: -1,
    paddingTop: 2,
    paddingBottom: 8,
    backgroundColor: AppPalette.background.tintPurple,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.9)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(109, 93, 246, 0.1)",
  },
  socialCoverWrap: {
    marginHorizontal: 0,
    position: "relative",
    marginBottom: 0,
    backgroundColor: "transparent",
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    overflow: "visible",
    zIndex: 2,
  },
  socialCoverMediaShell: {
    ...StyleSheet.absoluteFillObject,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    overflow: "hidden",
    backgroundColor: "rgba(247,239,252,0.88)",
  },
  socialCoverMediaPressable: {
    flex: 1,
  },
  socialCoverImage: {
    width: "100%",
    height: "100%",
  },
  socialCoverFallback: {
    ...StyleSheet.absoluteFillObject,
  },
  socialCoverShade: {
    ...StyleSheet.absoluteFillObject,
  },
  socialCoverAvatarWrap: {
    position: "absolute",
    left: 16,
    bottom: -28,
    alignItems: "flex-start",
    zIndex: 6,
    elevation: 8,
  },
  socialCoverAvatarPressable: {
    flex: 1,
  },
  socialCoverAvatarOuter: {
    width: 88,
    height: 88,
    borderRadius: 44,
    padding: 4,
    shadowColor: "#6D5DF6",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 8,
  },
  socialCoverAvatarInner: {
    flex: 1,
    borderRadius: 999,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.92)",
    backgroundColor: "rgba(255,255,255,0.88)",
  },
  socialCoverAvatarImage: {
    width: "100%",
    height: "100%",
  },
  socialCoverAvatarFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(248,239,252,0.98)",
  },
  socialHeaderCard: {
    backgroundColor: "transparent",
    zIndex: 1,
    paddingTop: 36,
    paddingBottom: 4,
    marginTop: 0,
    marginHorizontal: 16,
  },
  socialStatsCard: {
    marginTop: 4,
    marginHorizontal: 0,
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderTopWidth: 0,
    borderBottomWidth: 0,
    backgroundColor: "transparent",
  },
  statsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    paddingHorizontal: 0,
    gap: 14,
  },
  statDivider: {
    width: 1,
    height: 18,
    marginHorizontal: 0,
    backgroundColor: "rgba(218,201,236,0.5)",
  },
  statItem: {
    flex: 0,
    maxWidth: 180,
    minWidth: 0,
    alignItems: "flex-start",
    justifyContent: "flex-start",
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  statValue: {
    color: "#2F1E39",
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0,
  },
  statMetaRow: {
    marginTop: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  statLabel: {
    color: "#8B7A98",
    fontSize: 10,
    fontWeight: "700",
    textAlign: "left",
  },
  socialPostsCard: {
    marginTop: 4,
    backgroundColor: "#FFFFFF",
    overflow: "visible",
  },
  timelineTabsWrap: {
    backgroundColor: AppPalette.background.tintBlue,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "rgba(109, 93, 246, 0.1)",
    flexDirection: "row",
    justifyContent: "space-around",
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  timelineTabsRail: {
    flexDirection: "row",
    justifyContent: "space-around",
    width: "100%",
  },
  timelineTabButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 24,
    paddingBottom: 2,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  timelineTabButtonActive: {
    borderBottomColor: AppPalette.brand.primary,
  },
  timelineTabButtonPressed: {
    opacity: 0.88,
  },
  timelineTabText: {
    color: AppPalette.text.secondary,
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: 0,
  },
  timelineTabTextActive: {
    color: AppPalette.brand.primaryDark,
    fontWeight: "800",
  },
  stickyTopBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(255,255,255,0.96)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(231,217,243,0.72)",
    zIndex: 20,
    elevation: 6,
  },
  stickyTopBarInner: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  stickyTopBarTitle: {
    color: "#2F1E39",
    fontSize: 16,
    fontWeight: "800",
  },
  stickyTopBarSubtitle: {
    color: "#8A7898",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 1,
  },
  timelineLoadingWrap: {
    paddingVertical: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  timelineEmptyWrap: {
    paddingHorizontal: 24,
    paddingTop: 40,
    paddingBottom: 60,
    alignItems: "center",
    justifyContent: "center",
    gap: 0,
  },
  timelineEmptyCard: {
    backgroundColor: "rgba(255, 255, 255, 0.7)",
    borderRadius: 20,
    paddingVertical: 32,
    paddingHorizontal: 24,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.9)",
    gap: 12,
    maxWidth: "100%",
  },
  timelineEmptyIconContainer: {
    width: 88,
    height: 88,
    borderRadius: 44,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 8,
  },
  timelineEmptyTitle: {
    color: "#251A2B",
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
  },
  timelineEmptyText: {
    color: "#6B5F78",
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    maxWidth: 320,
    fontWeight: "500",
  },
  timelineFooterWrap: {
    paddingVertical: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  errorCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 15,
    paddingHorizontal: 20,
    paddingVertical: 22,
    alignItems: "center",
    gap: 10,
    backgroundColor: AppPalette.background.surfaceSolid,
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  errorTitle: {
    color: "#3C2C4A",
    fontSize: 20,
    fontWeight: "800",
  },
  errorText: {
    color: "#776580",
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
  },
  errorButton: {
    marginTop: 4,
    minWidth: 120,
    minHeight: 44,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F45F7A",
    paddingHorizontal: 18,
  },
  errorButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
});
