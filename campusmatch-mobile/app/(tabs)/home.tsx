import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  Animated,
  View,
  Text,
  StyleSheet,
  FlatList,
  ScrollView,
  Pressable,
  ActivityIndicator,
  TextInput,
  RefreshControl,
  Share,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Keyboard,
  Modal,
  KeyboardAvoidingView,
  Platform,
  InteractionManager,
  useWindowDimensions,
  Alert,
  ToastAndroid,
  TouchableWithoutFeedback,
  type ViewToken,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";
import { MaterialIcons } from "@expo/vector-icons";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  getHomeFeed,
  getMyPosts,
  getPost,
  likePost,
  savePost,
  likeComment,
  commentOnPost,
  editComment,
  deleteComment,
  deletePost,
  mutePostAuthor,
  seeFewerPostsLikeThis,
  updatePost,
  Post,
  Comment,
  preloadProfileTimelinePosts,
} from "../../src/api/posts";
import { getDiscoveryFeed, DiscoveryProfileResult , unfollowUser } from "../../src/api/discovery";
import { getMe } from "../../src/api/auth";
import { getProfile } from "../../src/api/profile";
import { AppAvatar } from "@/components/ui/app-avatar";
import { ComposerTextField } from "@/components/ui/composer-text-field";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { AppPalette, DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT, SCREEN_TINT_FEED } from "@/constants/palette";
import { PremiumUpsellPopup } from "../../components/premium/premium-upsell-popup";
import { FollowButton } from "@/components/profile-view/follow-button";
import { usePremiumUpsellManager } from "@/src/upsell/use-premium-upsell-manager";
import { useNotificationBadgeStore } from "@/src/notifications/notification-badge-store";
import { useFollowStateStore } from "@/src/social/follow-state-store";
import { useFollowState } from "@/src/social/use-follow-state";
import { useAuthStore } from "@/src/api/store/authStore";
import { useTabReselect } from "@/src/navigation/use-tab-reselect";
import { useDiscoveryProfileActionsStore } from "@/src/discovery/discovery-profile-actions-store";
import {
  DestructiveActionSheet,
  type ActionSheetOption,
} from "@/components/delete/destructive-action-sheet";
import { ConfirmDeleteModal } from "@/components/delete/confirm-delete-modal";
import { useKeyboardOffset } from "@/src/keyboard/use-keyboard-offset";
import {
  REPORT_REASON_OPTIONS,
  type ReportReason,
  reportPost,
} from "@/src/api/moderation";
import {
  dedupeDiscoveryProfiles,
  filterDiscoveryProfilesByRecentDecisions,
  mixDiscoveryProfilesByCampus,
  prepareDiscoveryProfiles,
} from "@/src/discovery/discovery-feed-helpers";
import { getDiscoveryReasonBadge } from "@/src/discovery/discovery-reason-badge";
import { CreatePostCard } from "@/components/home/create-post-card";
import { HomeFeedPost } from "@/components/home/home-feed-post";
import { PostMediaViewer } from "@/components/home/post-media-viewer";
import { HeaderActions } from "@/components/header-actions";
import { usePostEngagementStore, mergePostWithEngagement } from "@/src/posts/post-engagement-store";
import { applySavedPostState, useSavedPostStore } from "@/src/posts/saved-post-store";
import { showSubtleErrorToast } from "@/src/ui/subtle-toast";

const COLORS = {
  primary: AppPalette.brand.primary,
  primarySoft: AppPalette.background.tintIndigo,
  background: "transparent",
  surface: AppPalette.background.surfaceSoft,
  text: AppPalette.text.primary,
  lightText: AppPalette.text.secondary,
  border: AppPalette.neutral.borderSubtle,
  like: "#E11D48",
  blueSoft: "rgba(236, 244, 255, 0.84)",
  blueText: "#3158B8",
};

interface PostWithUI extends Post {
  isLiked?: boolean;
  is_following?: boolean;
}

type FeedComment = Comment;

const LAYERED_CARD_RADIUS = 15;
const LAYERED_CARD_SHADOW = {
  shadowColor: "#000",
  shadowOpacity: 0.04,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 3 },
  elevation: 2,
} as const;

function getCommentReplyHandle(comment: Pick<FeedComment, "author_name">) {
  const normalized = (comment.author_name || "student")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/\.{2,}/g, ".")
    .replace(/^\.|\.$/g, "");

  return normalized ? `@${normalized}` : "@student";
}

function buildReplyCommentText(replyTarget: FeedComment | null, body: string) {
  const trimmedBody = body.trim();
  if (!replyTarget) {
    return trimmedBody;
  }

  return `↩ ${getCommentReplyHandle(replyTarget)}\n${trimmedBody}`;
}

function parseReplyCommentText(text?: string | null) {
  const raw = (text || "").trim();
  if (!raw.startsWith("↩ ")) {
    return {
      replyTarget: null as string | null,
      body: raw,
    };
  }

  const splitIndex = raw.indexOf("\n");
  if (splitIndex <= 0) {
    return {
      replyTarget: raw.slice(2).trim() || null,
      body: raw,
    };
  }

  const replyTarget = raw.slice(2, splitIndex).trim();
  const body = raw.slice(splitIndex + 1).trim();

  return {
    replyTarget: replyTarget || null,
    body: body || raw,
  };
}

type HomeFeedItem =
  | { kind: "post"; post: PostWithUI }
  | { kind: "suggestions"; module: SuggestionModule };

type FeedFilter = "for_you" | "campus" | "trending";

type SuggestionModule = {
  key: string;
  title: string;
  subtitle: string;
  profiles: SuggestedProfile[];
};

type SuggestedProfile = {
  id: string;
  user_id: string;
  full_name: string;
  bio?: string | null;
  age?: number | null;
  major?: string | null;
  year_of_study?: string | null;
  campus?: string | null;
  primary_photo?: string | null;
  last_active_status?: string | null;
  follows_me?: boolean;
  is_following?: boolean;
  is_verified?: boolean;
  is_premium?: boolean;
  is_same_campus?: boolean;
  is_related_campus?: boolean;
  is_same_major?: boolean;
  is_same_year?: boolean;
  recommendation_score?: number;
  recommendation_reason?:
    | "mutual_interest"
    | "same_campus"
    | "premium_active"
    | "verified_profile"
    | "active_recently"
    | string;
};

const SUGGESTION_CARD_WIDTH = 246;
const SUGGESTION_CARD_GAP = 12;
const SUGGESTION_SNAP_INTERVAL = SUGGESTION_CARD_WIDTH + SUGGESTION_CARD_GAP;
const SUGGESTION_PREVIEW_LIMIT = 6;
const TAB_FOCUS_REFRESH_MIN_INTERVAL_MS = 60000;
const DEFAULT_POST_PHOTO_ASPECT_RATIO = 1.02;
const DEFAULT_POST_VIDEO_ASPECT_RATIO = 0.84;

type SuggestionReasonContent = {
  label: string;
  reasonBadge: string;
  reasonIcon: keyof typeof MaterialIcons.glyphMap;
  headline: string;
  body: string;
  cta: string;
  insight: string;
};

function getStableVariant(options: string[], seed: string) {
  if (options.length === 0) return "";

  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  }

  return options[hash % options.length];
}

function formatEngagementCount(count: number) {
  if (count <= 0) {
    return null;
  }

  if (count >= 1000) {
    const compact = count / 1000;
    return compact >= 10 ? `${Math.round(compact)}k` : `${compact.toFixed(1)}k`;
  }

  return String(count);
}

function dedupeSuggestedProfiles(items: SuggestedProfile[]) {
  return dedupeDiscoveryProfiles(items);
}

function mixProfilesByCampus(items: SuggestedProfile[]) {
  return mixDiscoveryProfilesByCampus(items);
}

function getTrendingPostScore(post: PostWithUI, now = Date.now()) {
  const createdAt = new Date(post.created_at).getTime();
  const ageHours = Number.isFinite(createdAt)
    ? Math.max(0, (now - createdAt) / (1000 * 60 * 60))
    : 0;
  const engagementScore =
    post.likes_count * 1.8 +
    post.comments_count * 3.2 +
    (post.is_liked ? 1.5 : 0) +
    ((post.reaction_counts || []).reduce((sum, entry) => sum + entry.count, 0) > 0 ? 1.2 : 0);
  const freshnessPenalty = Math.min(18, ageHours * 0.18);

  return engagementScore - freshnessPenalty;
}

function getSuggestionReasonContent(profile: SuggestedProfile): SuggestionReasonContent {
  const seed = `${profile.user_id}:${profile.recommendation_reason || "default"}`;
  const primaryReason = getDiscoveryReasonBadge(profile);

  switch (primaryReason?.key) {
    case "same_campus":
      return {
        label: getStableVariant(["You'll vibe", "Smart pick for you"], seed),
        reasonBadge: primaryReason?.label || "Same campus 🎓",
        reasonIcon: primaryReason?.icon || "school",
        headline: `Around ${profile.campus || "your campus"}`,
        body: "You already share spaces, routines, and the easiest chance of a natural hello.",
        cta: "See why 👀",
        insight: profile.major || profile.campus || "Campus energy",
      };
    case "social_relevance":
      return {
        label: getStableVariant(
          ["Feels like your type", "Strong match signal", "You'll vibe"],
          seed
        ),
        reasonBadge: primaryReason?.label || "You may know them 👀",
        reasonIcon: primaryReason?.icon || "visibility",
        headline: "Warm social overlap",
        body: "There is already a real signal that this person sits close to your orbit.",
        cta: "Explore vibe ✨",
        insight: profile.campus || profile.major || "Shared interests",
      };
    case "same_major":
      return {
        label: getStableVariant(["Smart pick for you", "You'll vibe"], seed),
        reasonBadge: primaryReason?.label || "Same major 📚",
        reasonIcon: primaryReason?.icon || "menu-book",
        headline: profile.major ? `${profile.major} energy` : "Shared course energy",
        body: "Similar classes and routines make this feel way less random.",
        cta: "See why 👀",
        insight: profile.major || "Shared course",
      };
    case "same_year":
      return {
        label: getStableVariant(["You'll vibe", "High match energy"], seed),
        reasonBadge: primaryReason?.label || "Same year ✨",
        reasonIcon: primaryReason?.icon || "auto-awesome",
        headline: "Same chapter",
        body: "You are moving through campus at a similar stage, which makes the timing feel natural.",
        cta: "Explore vibe ✨",
        insight: profile.year_of_study || "Same year",
      };
    case "verified_profile":
      return {
        label: getStableVariant(["Strong match signal", "Smart pick for you"], seed),
        reasonBadge: primaryReason?.label || "Verified profile ✅",
        reasonIcon: primaryReason?.icon || "verified",
        headline: "Trusted campus identity",
        body: "A verified presence makes the first move feel more grounded, real, and worth the tap.",
        cta: "Explore vibe âœ¨",
        insight: "Trusted energy",
      };
    case "active_recently":
    default:
      return {
        label: getStableVariant(
          ["High match energy", "You'll vibe", "Smart pick for you"],
          seed
        ),
        reasonBadge: primaryReason?.label || "Active lately ⚡",
        reasonIcon: primaryReason?.icon || "bolt",
        headline: "Fresh on the radar",
        body: "They have been active lately, so the timing for a tap feels a lot better than random.",
        cta: "See why 👀",
        insight: profile.campus || "Shared vibe",
      };
  }
}

function getSuggestionModuleSubtitle(profile?: SuggestedProfile | null) {
  switch (getDiscoveryReasonBadge(profile)?.key) {
    case "same_campus":
      return "People who share your campus rhythm and daily spaces.";
    case "social_relevance":
      return "Profiles with the warmest chance of a mutual spark.";
    case "same_major":
      return "People whose classes and study flow already overlap with yours.";
    case "same_year":
      return "Students moving through campus life at a similar stage.";
    case "verified_profile":
      return "Verified faces that feel more trusted and real.";
    case "active_recently":
    default:
      return "Fresh faces with a strong chance of matching your current vibe.";
  }
}

const SuggestedProfileCard = React.memo(function SuggestedProfileCard({ item }: { item: SuggestedProfile }) {
  const follow = useFollowState(item.user_id, !!item.is_following);
  const reason = useMemo(() => getSuggestionReasonContent(item), [item]);
  const profileMeta = item.major || item.campus || "Campus social";

  return (
    <View style={styles.suggestionCard}>
      <View style={styles.suggestionBackdrop} pointerEvents="none">
        <LinearGradient
          colors={["rgba(255,255,255,0.94)", "rgba(255,245,252,0.88)", "rgba(245,240,255,0.82)"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.suggestionSurface}
        />
        <View style={styles.suggestionGlowTop} />
        <LinearGradient
          colors={["transparent", "rgba(0,0,0,0.05)"]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.suggestionDepthFade}
        />
      </View>

      <View style={styles.suggestionContent}>
        <View style={styles.suggestionHeaderRow}>
          <View style={styles.suggestionReasonPill}>
            <MaterialIcons name="auto-awesome" size={12} color={COLORS.primary} />
            <Text style={styles.suggestionReasonPillText}>{reason.label}</Text>
          </View>
          <FollowButton
            isFollowing={follow.isFollowing}
            busy={follow.isBusy}
            onPress={() => {
              if (follow.isFollowing) {
                return;
              }
              void follow.toggle();
            }}
            style={styles.suggestionFollowPill}
          />
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.suggestionTop,
            pressed && styles.suggestionTopPressed,
          ]}
          onPress={() => {
            void preloadProfileTimelinePosts(item.user_id, 1, 8, "posts");
            router.push({
              pathname: "/profile/[userId]",
              params: { userId: item.user_id, source: "home" },
            });
          }}
        >
          <View style={styles.suggestionPressContent}>
            <View style={styles.suggestionMainContent}>
              <LinearGradient
                colors={["rgba(168,85,247,0.4)", "rgba(244,95,122,0.28)", "rgba(255,255,255,0.92)"]}
                start={{ x: 0.05, y: 0 }}
                end={{ x: 0.95, y: 1 }}
                style={styles.suggestionAvatarHalo}
              >
                <View style={styles.suggestionAvatarHaloInner}>
                  <AppAvatar
                    uri={item.primary_photo}
                    name={item.full_name}
                    size={68}
                    imageStyle={styles.suggestionAvatar}
                    fallbackStyle={[styles.suggestionAvatar, styles.avatarPlaceholder]}
                    initialsStyle={styles.suggestionInitials}
                    logKey={`home-suggestion:${item.user_id}`}
                  />
                </View>
              </LinearGradient>

              <View style={styles.suggestionIdentityBlock}>
                <View style={styles.suggestionNameRow}>
                  <Text style={styles.suggestionName} numberOfLines={1}>
                    {item.full_name}
                  </Text>
                  {(item.is_verified || item.is_premium) ? (
                    <View style={styles.suggestionBadgeRow}>
                      {item.is_verified && <VerifiedBadge variant="campus" size={13} />}
                      {item.is_premium && <VerifiedBadge variant="premium" size={13} />}
                    </View>
                  ) : null}
                </View>
                <Text style={styles.suggestionMeta} numberOfLines={1}>
                  {profileMeta}
                </Text>

                <View style={styles.suggestionWhyBadge}>
                  <MaterialIcons name={reason.reasonIcon} size={12} color="#8B4FC2" />
                  <Text style={styles.suggestionWhyBadgeText} numberOfLines={1}>
                    {reason.reasonBadge}
                  </Text>
                </View>

                <Text style={styles.suggestionHeadline} numberOfLines={1}>
                  {reason.headline}
                </Text>
                <Text
                  style={styles.suggestionBody}
                  numberOfLines={2}
                  ellipsizeMode="tail"
                >
                  {reason.body}
                </Text>
              </View>
            </View>

            <View style={styles.suggestionFooterWrap}>
              <View style={styles.suggestionFooterRow}>
                <View style={styles.suggestionInsightChip}>
                  <MaterialIcons name="favorite-border" size={12} color="#A35FBC" />
                  <Text style={styles.suggestionInsightChipText} numberOfLines={1}>
                    {reason.insight}
                  </Text>
                </View>
                <LinearGradient
                  colors={[AppPalette.brand.primaryDark, AppPalette.brand.accentPurple, AppPalette.brand.primary]}
                  start={{ x: 0, y: 0.2 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.suggestionViewButton}
                >
                  <Text style={styles.suggestionViewButtonText}>{reason.cta}</Text>
                  <MaterialIcons name="chevron-right" size={16} color="#FFFFFF" />
                </LinearGradient>
              </View>
            </View>
          </View>
        </Pressable>
      </View>
    </View>
  );
});

const CampusProfileCard = React.memo(function CampusProfileCard({ item }: { item: SuggestedProfile }) {
  const follow = useFollowState(item.user_id, !!item.is_following);
  const primaryReasonBadge = useMemo(() => getDiscoveryReasonBadge(item), [item]);
  const metaLine = [item.campus, item.age ? `${item.age}` : null, item.year_of_study, item.major]
    .filter(Boolean)
    .join(" · ");
  const bioLine =
    item.bio?.trim() ||
    item.last_active_status?.trim() ||
    "Fresh campus energy and a profile worth opening.";

  return (
    <Pressable
      style={({ pressed }) => [
        styles.campusProfileCard,
        pressed && styles.campusProfileCardPressed,
      ]}
      onPress={() => {
        void preloadProfileTimelinePosts(item.user_id, 1, 8, "posts");
        router.push({
          pathname: "/profile/[userId]",
          params: { userId: item.user_id, source: "home_campus" },
        });
      }}
    >
      <LinearGradient
        colors={["rgba(255,255,255,0.92)", "rgba(255,247,252,0.87)", "rgba(244,240,255,0.84)"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.campusProfileSurface}
      />
      <View style={styles.campusProfileTopRow}>
        <View style={styles.campusProfileIdentity}>
          <LinearGradient
            colors={["rgba(139,92,246,0.28)", "rgba(244,95,122,0.2)", "rgba(255,255,255,0.95)"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.campusProfileAvatarHalo}
          >
            <AppAvatar
              uri={item.primary_photo}
              name={item.full_name}
              size={58}
              imageStyle={styles.campusProfileAvatar}
              fallbackStyle={[styles.campusProfileAvatar, styles.avatarPlaceholder]}
              initialsStyle={styles.campusProfileInitials}
              logKey={`home-campus:${item.user_id}`}
            />
          </LinearGradient>

          <View style={styles.campusProfileTextWrap}>
            <View style={styles.campusProfileNameRow}>
              <Text style={styles.campusProfileName} numberOfLines={1}>
                {item.full_name}
              </Text>
              {item.is_verified ? <VerifiedBadge variant="campus" size={13} /> : null}
              {item.is_premium ? <VerifiedBadge variant="premium" size={13} /> : null}
            </View>
            <Text style={styles.campusProfileMeta} numberOfLines={1}>
              {metaLine || "Campus social"}
            </Text>
          </View>
        </View>

        <FollowButton
          isFollowing={follow.isFollowing}
          busy={follow.isBusy}
          onPress={() => {
            if (follow.isFollowing) {
              return;
            }
            void follow.toggle();
          }}
          style={styles.campusProfileFollow}
        />
      </View>

      <View style={styles.campusProfileBadgeRow}>
        <View style={styles.campusProfileCampusPill}>
          <MaterialIcons name="location-on" size={12} color="#8B5CF6" />
          <Text style={styles.campusProfileCampusPillText}>
            {item.campus || "Campus Mix"}
          </Text>
        </View>
        {primaryReasonBadge ? (
          <View style={styles.campusProfileModePill}>
            <MaterialIcons
              name={primaryReasonBadge.icon}
              size={12}
              color={AppPalette.brand.primary}
            />
            <Text style={styles.campusProfileModePillText} numberOfLines={1}>
              {primaryReasonBadge.label}
            </Text>
          </View>
        ) : null}
      </View>

      <Text style={styles.campusProfileBio} numberOfLines={2} ellipsizeMode="tail">
        {bioLine}
      </Text>

      <View style={styles.campusProfileFooter}>
        <Text style={styles.campusProfileFooterHint}>Open profile to see the full vibe</Text>
        <LinearGradient
          colors={[AppPalette.brand.primaryDark, AppPalette.brand.accentPurple, AppPalette.brand.primary]}
          start={{ x: 0, y: 0.2 }}
          end={{ x: 1, y: 1 }}
          style={styles.campusProfileCta}
        >
          <Text style={styles.campusProfileCtaText}>View profile</Text>
          <MaterialIcons name="chevron-right" size={16} color="#FFFFFF" />
        </LinearGradient>
      </View>
    </Pressable>
  );
});

const CommentActionRow = React.memo(function CommentActionRow({
  likeCount,
  isLiked,
  isDisliked,
  likeBusy,
  onLike,
  onDislike,
  onReply,
}: {
  likeCount?: number;
  isLiked?: boolean;
  isDisliked?: boolean;
  likeBusy?: boolean;
  onLike: () => void;
  onDislike: () => void;
  onReply: () => void;
}) {
  const likeCountLabel =
    typeof likeCount === "number" && likeCount > 0
      ? formatEngagementCount(likeCount)
      : null;

  return (
    <View style={styles.commentActionsRow}>
      <Pressable
        style={({ pressed }) => [
          styles.commentActionButton,
          pressed && styles.commentActionButtonPressed,
        ]}
        onPress={onLike}
        hitSlop={6}
        disabled={!!likeBusy}
      >
        {likeBusy ? (
          <ActivityIndicator size="small" color="#8C57A8" />
        ) : (
          <MaterialIcons
            name={isLiked ? "thumb-up-alt" : "thumb-up-off-alt"}
            size={16}
            color={isLiked ? "#8C57A8" : "#8B7A98"}
          />
        )}
        {likeCountLabel ? (
          <Text
            style={[
              styles.commentActionText,
              isLiked && styles.commentActionTextActive,
            ]}
          >
            {likeCountLabel}
          </Text>
        ) : null}
      </Pressable>

      <Pressable
        style={({ pressed }) => [
          styles.commentActionButton,
          pressed && styles.commentActionButtonPressed,
        ]}
        onPress={onDislike}
        hitSlop={6}
        disabled={!!likeBusy}
      >
        <MaterialIcons
          name={isDisliked ? "thumb-down-alt" : "thumb-down-off-alt"}
          size={16}
          color={isDisliked ? "#8C57A8" : "#8B7A98"}
        />
      </Pressable>

      <Pressable
        style={({ pressed }) => [
          styles.commentReplyButton,
          pressed && styles.commentActionButtonPressed,
        ]}
        onPress={onReply}
        hitSlop={6}
      >
        <Text style={styles.commentReplyButtonText}>Reply</Text>
      </Pressable>
    </View>
  );
});

type HomeFeedMode = "home" | "my_posts";

type HomeFeedScreenProps = {
  mode?: HomeFeedMode;
};

type FeedCacheSnapshot = {
  posts: PostWithUI[];
  page: number;
  hasMore: boolean;
  updatedAt: number;
};

const FEED_CACHE_TTL_MS = 120000;
const PREFETCH_SCROLL_RATIO = 0.7;
const FEED_FLATLIST_WINDOW_SIZE = 8;
const FEED_FLATLIST_INITIAL_NUM_TO_RENDER = 6;
const FEED_FLATLIST_MAX_TO_RENDER_PER_BATCH = 8;

const feedSnapshotCache: Record<HomeFeedMode, FeedCacheSnapshot> = {
  home: { posts: [], page: 1, hasMore: true, updatedAt: 0 },
  my_posts: { posts: [], page: 1, hasMore: true, updatedAt: 0 },
};

export function HomeFeedScreen({ mode = "home" }: HomeFeedScreenProps) {
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const {
    focusPostId,
    focusCommentId,
    openComments: openCommentsParam,
    openMedia: openMediaParam,
  } = useLocalSearchParams<{
    focusPostId?: string;
    focusCommentId?: string;
    openComments?: string;
    openMedia?: string;
  }>();
  const feedMediaWidth = Math.max(screenWidth - 32, 240);
  const isMyPostsMode = mode === "my_posts";
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const authUserId = useAuthStore((state) => state.authUserId);
  const [posts, setPosts] = useState<PostWithUI[]>([]);
  const [campusProfiles, setCampusProfiles] = useState<SuggestedProfile[]>([]);
  const [campusProfilesLoading, setCampusProfilesLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [activeCommentsPostId, setActiveCommentsPostId] = useState<string | null>(null);
  const [commentSheetText, setCommentSheetText] = useState("");
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [replyingToComment, setReplyingToComment] = useState<FeedComment | null>(null);
  const [commentLikeBusyById, setCommentLikeBusyById] = useState<Record<string, boolean>>({});
  const [commentDislikesById, setCommentDislikesById] = useState<Record<string, boolean>>({});
  const [commentOptionsTarget, setCommentOptionsTarget] = useState<{
    postId: string;
    comment: FeedComment;
  } | null>(null);
  const [commentEditTarget, setCommentEditTarget] = useState<{
    postId: string;
    comment: FeedComment;
  } | null>(null);
  const [commentEditText, setCommentEditText] = useState("");
  const [commentEditSubmitting, setCommentEditSubmitting] = useState(false);
  const [heartFlashPostId, setHeartFlashPostId] = useState<string | null>(null);
  const [postMediaAspectRatios] = useState<Record<string, number>>({});
  const [postMediaPageById, setPostMediaPageById] = useState<Record<string, number>>({});
  const [activeFeedVideoPostId, setActiveFeedVideoPostId] = useState<string | null>(null);
  const [mediaViewerTarget, setMediaViewerTarget] = useState<{
    post: PostWithUI;
    index: number;
  } | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestedProfile[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [showInlineSuggestionModule, setShowInlineSuggestionModule] = useState(false);
  const [isPremium, setIsPremium] = useState(false);
  const [isVerified, setIsVerified] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [currentUserAvatar, setCurrentUserAvatar] = useState<string | null>(null);
  const [postOptionsTarget, setPostOptionsTarget] = useState<PostWithUI | null>(null);
  const [reportPostTarget, setReportPostTarget] = useState<PostWithUI | null>(null);
  const [reportConfirmTarget, setReportConfirmTarget] = useState<PostWithUI | null>(null);
  const [unfollowConfirmTarget, setUnfollowConfirmTarget] = useState<PostWithUI | null>(null);
  const [showPostReportReasonMenu, setShowPostReportReasonMenu] = useState(false);
  const [postDeleteConfirmTarget, setPostDeleteConfirmTarget] = useState<PostWithUI | null>(null);
  const [postEditTarget, setPostEditTarget] = useState<PostWithUI | null>(null);
  const [postEditCaption, setPostEditCaption] = useState("");
  const [postEditSubmitting, setPostEditSubmitting] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [selectedFilter, setSelectedFilter] = useState<FeedFilter>("for_you");
  const [, startFilterTransition] = useTransition();
  const deferredSelectedFilter = useDeferredValue(selectedFilter);
  const {
    keyboardVisible: commentsKeyboardVisible,
    keyboardOffset: commentsKeyboardOffset,
    animatedKeyboardOffset: commentsKeyboardOffsetAnim,
  } = useKeyboardOffset({
    bottomInset: insets.bottom,
    enabled: activeCommentsPostId !== null || mediaViewerTarget !== null,
    extraOffset: Platform.OS === "android" ? 14 : 0,
    subtractBottomInset: Platform.OS === "ios",
  });
  const refreshNotificationUnread = useNotificationBadgeStore((state) => state.refreshUnread);
  const hasFollowPending = useFollowStateStore((state) =>
    Object.values(state.busyByUser).some(Boolean)
  );
  const seedFollowStates = useFollowStateStore((state) => state.seedFollowStates);
  const engagementByPostId = usePostEngagementStore((state) => state.engagementByPostId);
  const setPostEngagement = usePostEngagementStore((state) => state.setPostEngagement);
  const setPostLikeBusy = usePostEngagementStore((state) => state.setPostLikeBusy);
  const getRecentProfileDecisions = useDiscoveryProfileActionsStore(
    (state) => state.getRecentDecisions
  );
  const upsellManager = usePremiumUpsellManager({
    screenName: "home",
    isPremium,
    isVerified,
    userId: authUserId,
  });

  const setUpsellContext = upsellManager.setContext;
  const lastScrollSignalAtRef = useRef(0);
  const lastScrollOffsetYRef = useRef(0);
  const lastTapByPostRef = useRef<Record<string, number>>({});
  const lastFocusRefreshAtRef = useRef(0);
  const lastHandledNotificationTargetRef = useRef<string>("");
  const feedRequestGenerationRef = useRef(0);
  const suggestionsRequestGenerationRef = useRef(0);
  const campusProfilesRequestGenerationRef = useRef(0);
  const feedListRef = useRef<FlatList<any> | null>(null);
  const commentInputRef = useRef<TextInput | null>(null);
  const postsRef = useRef<PostWithUI[]>([]);
  const saveBusyPostIdsRef = useRef<Set<string>>(new Set());
  const savedPostIds = useSavedPostStore((state) => state.savedPostIds);
  const setPostSaved = useSavedPostStore((state) => state.setPostSaved);
  const prefetchingPageRef = useRef<number | null>(null);
  const lastPrefetchTriggerPageRef = useRef<number>(0);
  const hasHydratedFromCacheRef = useRef(false);
  const activeCommentsPost = useMemo(
    () => posts.find((post) => String(post.id) === String(activeCommentsPostId)) || null,
    [activeCommentsPostId, posts]
  );

  useEffect(() => {
    postsRef.current = posts;
  }, [posts]);

  useEffect(() => {
    if (Object.keys(savedPostIds).length === 0) return;
    setPosts((current) =>
      current.map((post) => applySavedPostState(post, savedPostIds))
    );
  }, [savedPostIds]);

  useEffect(() => {
    if (openMediaParam !== "1" || !focusPostId) return;
    const target = posts.find((post) => String(post.id) === String(focusPostId));
    if (!target) {
      void getPost(String(focusPostId))
        .then((post) => {
          const loadedPost = post as PostWithUI;
          setPosts((current) =>
            current.some((item) => String(item.id) === String(loadedPost.id))
              ? current
              : [loadedPost, ...current]
          );
        })
        .catch(() => undefined);
      return;
    }
    setActiveFeedVideoPostId(null);
    setMediaViewerTarget({
      post: applySavedPostState(target, savedPostIds),
      index: postMediaPageById[String(target.id)] || 0,
    });
    router.setParams({
      openMedia: undefined,
      focusPostId: undefined,
    });
  }, [focusPostId, openMediaParam, postMediaPageById, posts, savedPostIds]);

  const cacheKey: HomeFeedMode = isMyPostsMode ? "my_posts" : "home";

  useEffect(() => {
    const cached = feedSnapshotCache[cacheKey];
    if (!cached || cached.posts.length === 0) {
      hasHydratedFromCacheRef.current = true;
      return;
    }

    const isFresh = Date.now() - cached.updatedAt <= FEED_CACHE_TTL_MS;
    if (!isFresh) {
      hasHydratedFromCacheRef.current = true;
      return;
    }

    setPosts(cached.posts);
    setPage(cached.page);
    setHasMore(cached.hasMore);
    setLoading(false);
    hasHydratedFromCacheRef.current = true;
  }, [cacheKey]);

  useEffect(() => {
    feedSnapshotCache[cacheKey] = {
      posts,
      page,
      hasMore,
      updatedAt: Date.now(),
    };
  }, [cacheKey, hasMore, page, posts]);

  const currentUserDisplayName = useMemo(() => {
    const ownPost = posts.find((post) => String(post.author_id) === String(currentUserId));
    const firstName = ownPost?.author_name?.split(" ")?.[0];
    return firstName || "there";
  }, [currentUserId, posts]);

  const hasTrendingPosts = useMemo(
    () =>
      posts.some(
        (post) =>
          Number(post.likes_count || 0) + Number(post.comments_count || 0) >= 10
      ),
    [posts]
  );

  const mergeUniquePosts = useCallback((current: PostWithUI[], incoming: PostWithUI[]) => {
    const seen = new Set(current.map((post) => post.id));
    const fresh = incoming.filter((post) => !seen.has(post.id));
    return [...current, ...fresh];
  }, []);

  const upsertPost = useCallback((incomingPost: PostWithUI) => {
    setPosts((current) => {
      const existingIndex = current.findIndex(
        (post) => String(post.id) === String(incomingPost.id)
      );

      if (existingIndex === -1) {
        return [incomingPost, ...current];
      }

      const next = [...current];
      next[existingIndex] = {
        ...next[existingIndex],
        ...incomingPost,
      };
      return next;
    });
  }, []);

  const fetchFeed = useCallback(
    async (
      targetPage = 1,
      mode: "replace" | "append" = "replace",
      options?: { force?: boolean; silent?: boolean }
    ) => {
      const requestGeneration =
        mode === "replace"
          ? ++feedRequestGenerationRef.current
          : feedRequestGenerationRef.current;

      try {
        if (mode === "replace") {
          const hasExistingFeed = postsRef.current.length > 0;
          const shouldShowLoading = !options?.silent || !hasExistingFeed;
          if (shouldShowLoading) {
            setLoading(true);
          }
          setError("");
        } else {
          setLoadingMore(true);
        }

        const response = isMyPostsMode
          ? await getMyPosts(targetPage, { force: options?.force })
          : await getHomeFeed(targetPage, { force: options?.force });

        if (requestGeneration !== feedRequestGenerationRef.current) {
          return;
        }

        const nextPosts = response.results || [];

        setPosts((current) =>
          mode === "append" ? mergeUniquePosts(current, nextPosts) : nextPosts
        );
        setHasMore(!!response.next && nextPosts.length > 0);
        setPage(targetPage);
      } catch (err: any) {
        const backendDetail =
          typeof err?.response?.data?.detail === "string"
            ? err.response.data.detail
            : typeof err?.response?.data?.error === "string"
              ? err.response.data.error
              : null;
        const statusCode = err?.response?.status;
        console.log(
          "HOME FEED ERROR:",
          {
            status: statusCode,
            data: err?.response?.data,
            message: err?.message,
          }
        );
        setError(
          backendDetail ||
            (statusCode ? `Failed to load feed (HTTP ${statusCode})` : "Failed to load feed")
        );
      } finally {
        if (mode === "replace") {
          setLoading(false);
        } else {
          setLoadingMore(false);
        }
      }
    },
    [isMyPostsMode, mergeUniquePosts]
  );

  const fetchMeStatus = useCallback(async () => {
    try {
      const [me, profile] = await Promise.all([getMe(), getProfile()]);
      setIsPremium(!!me.is_premium);
      setIsVerified(!!me.is_verified);
      if (me.id) setCurrentUserId(String(me.id));
      setCurrentUserAvatar(profile.avatar_image_url?.trim() || profile.photos?.[0]?.image_url?.trim() || null);
    } catch (err: any) {
      if (__DEV__) console.log("ME STATUS ERROR:", err?.response?.data || err.message);
    }
  }, []);

  const fetchSuggestions = useCallback(
    async (options?: { force?: boolean }) => {
      const requestGeneration = ++suggestionsRequestGenerationRef.current;

      try {
        setSuggestionsLoading(true);
        const response = await getDiscoveryFeed(
          { page_size: 24, context: "home_inline" },
          { force: options?.force }
        );
        const nextSuggestions = dedupeSuggestedProfiles(
          prepareDiscoveryProfiles((response.results || []) as SuggestedProfile[], {
            recentDecisions: getRecentProfileDecisions(),
          })
        );

        if (requestGeneration !== suggestionsRequestGenerationRef.current) {
          return;
        }

        setSuggestions(nextSuggestions);
        seedFollowStates(
          Object.fromEntries(
            nextSuggestions.map((profile) => [profile.user_id, !!profile.is_following])
          )
        );
      } catch (err: any) {
        console.log("SUGGESTIONS ERROR:", err?.response?.data || err.message);
      } finally {
        setSuggestionsLoading(false);
      }
    },
    [getRecentProfileDecisions, seedFollowStates]
  );

  const fetchCampusProfiles = useCallback(
    async (options?: { force?: boolean }) => {
      const requestGeneration = ++campusProfilesRequestGenerationRef.current;

      try {
        setCampusProfilesLoading(true);
        const response = await getDiscoveryFeed(
          {
            page_size: 18,
            context: "home_campus_mix",
          },
          { force: options?.force }
        );
        const mixedProfiles = mixProfilesByCampus(
          filterDiscoveryProfilesByRecentDecisions(
            (response.results || []) as DiscoveryProfileResult[],
            getRecentProfileDecisions()
          )
        ).slice(0, 18);

        if (requestGeneration !== campusProfilesRequestGenerationRef.current) {
          return;
        }

        setCampusProfiles(mixedProfiles);
        seedFollowStates(
          Object.fromEntries(
            mixedProfiles.map((profile) => [profile.user_id, !!profile.is_following])
          )
        );
      } catch (err: any) {
        console.log("CAMPUS PROFILES ERROR:", err?.response?.data || err.message);
      } finally {
        setCampusProfilesLoading(false);
      }
    },
    [getRecentProfileDecisions, seedFollowStates]
  );

  useEffect(() => {
    if (!hasHydrated || !accessToken) return;

    const cached = feedSnapshotCache[cacheKey];
    const hasFreshCache =
      cached.posts.length > 0 && Date.now() - cached.updatedAt <= FEED_CACHE_TTL_MS;

    if (hasHydratedFromCacheRef.current && hasFreshCache) {
      return;
    }

    lastFocusRefreshAtRef.current = Date.now();
    void fetchFeed(1, "replace");
    void fetchMeStatus();
  }, [
    accessToken,
    cacheKey,
    fetchFeed,
    fetchMeStatus,
    hasHydrated,
    isMyPostsMode,
  ]);

  useEffect(() => {
    if (!hasHydrated || !accessToken || isMyPostsMode) {
      return;
    }

    const task = InteractionManager.runAfterInteractions(() => {
      void fetchSuggestions();
      void fetchCampusProfiles();
    });

    return () => {
      task.cancel();
    };
  }, [accessToken, fetchCampusProfiles, fetchSuggestions, hasHydrated, isMyPostsMode]);
  useFocusEffect(
    React.useCallback(() => {
      if (!hasHydrated || !accessToken) return undefined;
      if (authUserId) {
        void refreshNotificationUnread(authUserId);
      }

      if (isMyPostsMode) {
        const cached = feedSnapshotCache.my_posts;
        const shouldRefresh = Date.now() - cached.updatedAt > FEED_CACHE_TTL_MS;
        if (!shouldRefresh) {
          return undefined;
        }

        const refreshTask = InteractionManager.runAfterInteractions(() => {
          void Promise.all([fetchFeed(1, "replace", { silent: true }), fetchMeStatus()]);
        });

        return () => {
          refreshTask.cancel();
        };
      }

      const now = Date.now();
      if (now - lastFocusRefreshAtRef.current > TAB_FOCUS_REFRESH_MIN_INTERVAL_MS) {
        lastFocusRefreshAtRef.current = now;
        const refreshTask = InteractionManager.runAfterInteractions(() => {
          void Promise.all([fetchFeed(1, "replace", { silent: true }), fetchMeStatus()]);
          void fetchSuggestions();
          void fetchCampusProfiles();
        });
        return () => {
          refreshTask.cancel();
        };
      }
      return undefined;
    }, [
      accessToken,
      authUserId,
      fetchCampusProfiles,
      fetchFeed,
      fetchMeStatus,
      fetchSuggestions,
      hasHydrated,
      isMyPostsMode,
      refreshNotificationUnread,
    ])
  );

  useEffect(() => {
    const showSub = Keyboard.addListener("keyboardDidShow", () => setIsKeyboardOpen(true));
    const hideSub = Keyboard.addListener("keyboardDidHide", () => setIsKeyboardOpen(false));

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    setUpsellContext({
      isLoading:
        loading ||
        loadingMore ||
        refreshing ||
        (!isMyPostsMode && (suggestionsLoading || campusProfilesLoading)),
      isBusy: hasFollowPending,
      isModalOpen: false,
      isKeyboardOpen,
      isTransitioning: false,
      isCriticalFlow: !!activeCommentsPostId || commentSubmitting,
    });
  }, [
    activeCommentsPostId,
    commentSubmitting,
    campusProfilesLoading,
    hasFollowPending,
    isKeyboardOpen,
    loading,
    loadingMore,
    refreshing,
    setUpsellContext,
    suggestionsLoading,
    isMyPostsMode,
  ]);

  const onRefresh = useCallback(async () => {
    upsellManager.registerInteraction("refresh");
    setRefreshing(true);
    if (isMyPostsMode) {
      await Promise.all([fetchFeed(1, "replace", { force: true }), fetchMeStatus()]);
    } else {
      await Promise.all([fetchFeed(1, "replace", { force: true }), fetchMeStatus()]);
      void fetchSuggestions({ force: true });
      void fetchCampusProfiles({ force: true });
    }
    setRefreshing(false);
  }, [
    fetchCampusProfiles,
    fetchFeed,
    fetchMeStatus,
    fetchSuggestions,
    isMyPostsMode,
    upsellManager,
  ]);

  const handleLoadMore = async () => {
    if (loading || loadingMore || refreshing || !hasMore) return;
    const nextPage = page + 1;
    if (
      prefetchingPageRef.current === nextPage ||
      lastPrefetchTriggerPageRef.current >= nextPage
    ) {
      return;
    }
    upsellManager.registerInteraction("load_more");
    await fetchFeed(nextPage, "append");
  };

  const maybePrefetchNextPage = useCallback(
    async (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const prefetchDisabled = isMyPostsMode || deferredSelectedFilter === "campus";
      if (prefetchDisabled || loading || loadingMore || refreshing || !hasMore) {
        return;
      }

      const {
        contentOffset,
        contentSize,
        layoutMeasurement,
      } = event.nativeEvent;

      const scrollableHeight = Math.max(1, contentSize.height - layoutMeasurement.height);
      const progressRatio = contentOffset.y / scrollableHeight;
      if (progressRatio < PREFETCH_SCROLL_RATIO) {
        return;
      }

      const nextPage = page + 1;
      if (lastPrefetchTriggerPageRef.current >= nextPage || prefetchingPageRef.current === nextPage) {
        return;
      }

      lastPrefetchTriggerPageRef.current = nextPage;
      prefetchingPageRef.current = nextPage;
      try {
        await fetchFeed(nextPage, "append");
      } finally {
        prefetchingPageRef.current = null;
      }
    },
    [
      deferredSelectedFilter,
      fetchFeed,
      hasMore,
      isMyPostsMode,
      loading,
      loadingMore,
      page,
      refreshing,
    ]
  );

  const handleLikePost = useCallback(async (postId: string) => {
    const postIdKey = String(postId);
    if (usePostEngagementStore.getState().busyByPostId[postIdKey]) {
      return;
    }

    const currentPost = postsRef.current.find(
      (post) => String(post.id) === postIdKey
    );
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
    setPosts((current) =>
      current.map((post) =>
        String(post.id) === postIdKey ? { ...post, ...optimisticState } : post
      )
    );

    try {
      upsellManager.registerInteraction("like_post");
      const response = await likePost(postIdKey);
      const serverState = {
        likes_count: Number(response.likes_count || 0),
        is_liked: !!response.is_liked,
        my_reaction: response.my_reaction ?? null,
        reaction_counts: response.reaction_counts || [],
      };

      setPostEngagement(postIdKey, serverState);
      setPosts((current) =>
        current.map((post) =>
          String(post.id) === postIdKey ? { ...post, ...serverState } : post
        )
      );
    } catch (err: any) {
      setPostEngagement(postIdKey, previousState);
      setPosts((current) =>
        current.map((post) =>
          String(post.id) === postIdKey ? { ...post, ...previousState } : post
        )
      );
      showSubtleErrorToast("Couldn't update like. Try again.");
      console.log("LIKE ERROR:", err?.response?.data || err.message);
    } finally {
      setPostLikeBusy(postIdKey, false);
    }
  }, [setPostEngagement, setPostLikeBusy, upsellManager]);

  const openCommentsSheet = useCallback(
    (postId: string, replyTarget?: FeedComment | null) => {
      if (!replyTarget) {
        setCommentSheetText("");
      }
      setReplyingToComment(replyTarget || null);
      setActiveCommentsPostId(String(postId));
    },
    []
  );

  useEffect(() => {
    if (!activeCommentsPostId) {
      return;
    }

    let cancelled = false;
    const focusTask = InteractionManager.runAfterInteractions(() => {
      const timeoutId = setTimeout(() => {
        if (!cancelled) {
          commentInputRef.current?.focus();
        }
      }, 80);

      if (cancelled) {
        clearTimeout(timeoutId);
      }
    });

    return () => {
      cancelled = true;
      focusTask.cancel();
    };
  }, [activeCommentsPostId, replyingToComment]);

  const closeCommentsSheet = useCallback(() => {
    Keyboard.dismiss();
    setActiveCommentsPostId(null);
    setCommentSheetText("");
    setReplyingToComment(null);
  }, []);

  useEffect(() => {
    const targetPostId = typeof focusPostId === "string" ? focusPostId : "";
    if (!targetPostId) {
      lastHandledNotificationTargetRef.current = "";
      return;
    }

    const targetKey = [
      targetPostId,
      typeof focusCommentId === "string" ? focusCommentId : "",
      openCommentsParam === "1" ? "1" : "",
    ].join(":");

    if (lastHandledNotificationTargetRef.current === targetKey) {
      return;
    }

    let cancelled = false;

    const openNotificationTarget = async () => {
      setSelectedFilter("for_you");
      let targetPost =
        posts.find((post) => String(post.id) === String(targetPostId)) || null;

      if (!targetPost) {
        try {
          const fetchedPost = (await getPost(targetPostId)) as PostWithUI;
          if (cancelled) {
            return;
          }
          upsertPost(fetchedPost);
          targetPost = fetchedPost;
        } catch (err: any) {
          if (__DEV__) {
            console.log("[home] notification post target failed", {
              targetPostId,
              err,
            });
          }
          return;
        }
      }

      if (cancelled || !targetPost) {
        return;
      }

      feedListRef.current?.scrollToOffset({ offset: 0, animated: true });

      if (openCommentsParam === "1" || !!focusCommentId) {
        openCommentsSheet(String(targetPost.id));
      }

      lastHandledNotificationTargetRef.current = targetKey;
      router.setParams({
        focusPostId: undefined,
        focusCommentId: undefined,
        openComments: undefined,
      });
    };

    void openNotificationTarget();

    return () => {
      cancelled = true;
    };
  }, [
    focusCommentId,
    focusPostId,
    openCommentsParam,
    openCommentsSheet,
    posts,
    upsertPost,
  ]);

  const updateCommentInPosts = useCallback(
    (
      postId: string,
      commentId: string,
      updater: (comment: FeedComment) => FeedComment
    ) => {
      setPosts((current) =>
        current.map((post) => {
          if (String(post.id) !== String(postId)) {
            return post;
          }

          let didChange = false;
          const nextComments = post.comments.map((comment) => {
            if (String(comment.id) !== String(commentId)) {
              return comment;
            }

            didChange = true;
            return updater(comment);
          });

          return didChange ? { ...post, comments: nextComments } : post;
        })
      );
    },
    []
  );

  const removeCommentFromPosts = useCallback((postId: string, commentId: string) => {
    setPosts((current) =>
      current.map((post) => {
        if (String(post.id) !== String(postId)) {
          return post;
        }

        const nextComments = post.comments.filter(
          (comment) => String(comment.id) !== String(commentId)
        );

        if (nextComments.length === post.comments.length) {
          return post;
        }

        return {
          ...post,
          comments: nextComments,
          comments_count: Math.max(0, Number(post.comments_count || 0) - 1),
        };
      })
    );
  }, []);

  const openCommentEditModal = useCallback((postId: string, comment: FeedComment) => {
    setCommentEditTarget({ postId, comment });
    const parsed = parseReplyCommentText(comment.text);
    setCommentEditText(parsed.body || comment.text || "");
  }, []);

  const showCommentActionToast = useCallback((message: string) => {
    if (Platform.OS === "android") {
      ToastAndroid.show(message, ToastAndroid.SHORT);
      return;
    }

    Alert.alert("Success", message);
  }, []);

  const closeCommentEditModal = useCallback(() => {
    if (commentEditSubmitting) return;
    setCommentEditTarget(null);
    setCommentEditText("");
  }, [commentEditSubmitting]);

  const handleDeleteComment = useCallback(async () => {
    const target = commentOptionsTarget;
    if (!target) return;

    setCommentOptionsTarget(null);
    const { postId, comment } = target;
    removeCommentFromPosts(postId, comment.id);

    if (replyingToComment && String(replyingToComment.id) === String(comment.id)) {
      setReplyingToComment(null);
    }

    try {
      await deleteComment(postId, comment.id);
      showCommentActionToast("Comment deleted");
    } catch (err: any) {
      console.log("DELETE COMMENT ERROR:", err?.response?.data || err.message);
      void fetchFeed(1, "replace");
      Alert.alert("Delete failed", "Could not delete this comment right now.");
    }
  }, [commentOptionsTarget, fetchFeed, removeCommentFromPosts, replyingToComment, showCommentActionToast]);

  const handleEditCommentSubmit = useCallback(async () => {
    const target = commentEditTarget;
    if (!target || commentEditSubmitting) {
      return;
    }

    const nextBody = commentEditText.trim();
    if (!nextBody) {
      Alert.alert("Missing comment", "Comment text cannot be empty.");
      return;
    }

    const previousCommentText = target.comment.text;
    const parsed = parseReplyCommentText(previousCommentText);
    const nextText = parsed.replyTarget
      ? `↩ ${parsed.replyTarget}\n${nextBody}`
      : nextBody;

    setCommentEditSubmitting(true);
    updateCommentInPosts(target.postId, target.comment.id, (comment) => ({
      ...comment,
      text: nextText,
    }));

    try {
      const response = await editComment(target.postId, target.comment.id, nextText);
      const updatedComment = response.comment;
      updateCommentInPosts(target.postId, target.comment.id, (comment) => ({
        ...comment,
        ...updatedComment,
        text: updatedComment.text ?? comment.text,
      }));
      showCommentActionToast("Comment updated");
      closeCommentEditModal();
    } catch (err: any) {
      updateCommentInPosts(target.postId, target.comment.id, (comment) => ({
        ...comment,
        text: previousCommentText,
      }));
      console.log("EDIT COMMENT ERROR:", err?.response?.data || err.message);
      Alert.alert("Edit failed", "Could not update this comment right now.");
    } finally {
      setCommentEditSubmitting(false);
    }
  }, [
    closeCommentEditModal,
    commentEditSubmitting,
    commentEditTarget,
    commentEditText,
    showCommentActionToast,
    updateCommentInPosts,
  ]);

  const commentOptionsMenuOptions = useMemo<ActionSheetOption[]>(() => {
    const target = commentOptionsTarget;
    if (!target) {
      return [
        {
          label: "Cancel",
          role: "cancel" as const,
          onPress: () => setCommentOptionsTarget(null),
        },
      ];
    }

    return [
      {
        label: "Edit comment",
        icon: "edit",
        onPress: () => {
          const selected = commentOptionsTarget;
          setCommentOptionsTarget(null);
          if (selected) {
            openCommentEditModal(selected.postId, selected.comment);
          }
        },
      },
      {
        label: "Delete comment",
        role: "destructive" as const,
        icon: "delete-outline",
        onPress: () => {
          void handleDeleteComment();
        },
      },
      {
        label: "Cancel",
        role: "cancel" as const,
        onPress: () => setCommentOptionsTarget(null),
      },
    ];
  }, [commentOptionsTarget, handleDeleteComment, openCommentEditModal]);

  const handleCommentLike = useCallback(
    async (postId: string, commentId: string) => {
      if (commentLikeBusyById[commentId]) {
        return null;
      }

      setCommentLikeBusyById((current) => ({ ...current, [commentId]: true }));
      try {
        const response = await likeComment(postId, commentId);
        const nextComment = response.comment;

        updateCommentInPosts(postId, commentId, (comment) => ({
          ...comment,
          ...nextComment,
          likes_count: nextComment.likes_count ?? 0,
          is_liked: !!nextComment.is_liked,
        }));

        if (response.comment?.is_liked) {
          setCommentDislikesById((current) => {
            if (!current[commentId]) {
              return current;
            }
            return {
              ...current,
              [commentId]: false,
            };
          });
        }

        return !!response.comment?.is_liked;
      } catch (err: any) {
        console.log("COMMENT LIKE ERROR:", err?.response?.data || err.message);
        return null;
      } finally {
        setCommentLikeBusyById((current) => ({ ...current, [commentId]: false }));
      }
    },
    [commentLikeBusyById, updateCommentInPosts]
  );

  const handleCommentDislikeToggle = useCallback(
    async (postId: string, comment: FeedComment) => {
      const commentId = comment.id;
      if (commentLikeBusyById[commentId]) {
        return;
      }

      const nextDisliked = !commentDislikesById[commentId];
      if (!nextDisliked) {
        setCommentDislikesById((current) => ({
          ...current,
          [commentId]: false,
        }));
        return;
      }

      if (comment.is_liked) {
        const nextIsLiked = await handleCommentLike(postId, commentId);
        if (nextIsLiked !== false) {
          return;
        }
      }

      setCommentDislikesById((current) => ({
        ...current,
        [commentId]: true,
      }));
    },
    [commentDislikesById, commentLikeBusyById, handleCommentLike]
  );

  const handleCommentReply = useCallback((postId: string, comment: FeedComment) => {
    setReplyingToComment(comment);
    setActiveCommentsPostId(String(postId));
  }, []);

  const clearCommentReply = useCallback(() => {
    setReplyingToComment(null);
  }, []);

  const handleActiveTabReselect = useCallback(() => {
    Keyboard.dismiss();
    if (!commentSubmitting) {
      closeCommentsSheet();
    }
    setPostOptionsTarget(null);
    setPostDeleteConfirmTarget(null);
    feedListRef.current?.scrollToOffset({ offset: 0, animated: true });
    upsellManager.dismissUpsell("tab_reselect");
  }, [closeCommentsSheet, commentSubmitting, upsellManager]);

  useTabReselect("home", handleActiveTabReselect);

  const handleCommentSubmit = useCallback(async () => {
    if (activeCommentsPostId === null || !commentSheetText.trim() || commentSubmitting) {
      return;
    }

    try {
      setCommentSubmitting(true);
      const submittedText = commentSheetText.trim();
      const payloadText = buildReplyCommentText(replyingToComment, submittedText);
      const createdComment = await commentOnPost(String(activeCommentsPostId), payloadText);

      const normalizedComment: FeedComment = {
        id: String(createdComment.id),
        author_id: String(createdComment.author_id),
        author_name: String(createdComment.author_name || "Student"),
        author_photo: createdComment.author_photo || null,
        author_is_verified: !!createdComment.author_is_verified,
        author_is_premium: !!createdComment.author_is_premium,
        text: String(createdComment.text || payloadText),
        created_at: String(createdComment.created_at || new Date().toISOString()),
        likes_count: Number(createdComment.likes_count || 0),
        is_liked: !!createdComment.is_liked,
      };

      setPosts((current) =>
        current.map((post) => {
          if (String(post.id) !== String(activeCommentsPostId)) {
            return post;
          }

          return {
            ...post,
            comments_count: post.comments_count + 1,
            comments: [...post.comments, normalizedComment],
          };
        })
      );

      setCommentSheetText("");
      setReplyingToComment(null);
    } catch (err: any) {
      console.log("COMMENT ERROR:", err?.response?.data || err.message);
    } finally {
      setCommentSubmitting(false);
    }
  }, [activeCommentsPostId, commentSheetText, commentSubmitting, replyingToComment]);

  const handleSharePost = useCallback(async (item: Post) => {
    try {
      upsellManager.registerInteraction("share_post");
      const firstPhoto = item.photos?.[0]?.image_url;
      const shareUrl = item.video_url || firstPhoto;
      const message = shareUrl
        ? `${item.author_name} on CampusMatch\n\n${item.caption || "Check this out"}\n${shareUrl}`
        : `${item.author_name} on CampusMatch\n\n${item.caption || "Check this out"}`;

      await Share.share({
        message,
        url: shareUrl,
      });
    } catch (err: any) {
      console.log("SHARE ERROR:", err?.message || err);
    }
  }, [upsellManager]);

  const handleSavePost = useCallback(async (postId: string) => {
    const key = String(postId);
    if (saveBusyPostIdsRef.current.has(key)) return;
    saveBusyPostIdsRef.current.add(key);
    const current = postsRef.current.find((item) => String(item.id) === key);
    if (!current) {
      saveBusyPostIdsRef.current.delete(key);
      return;
    }
    const nextSaved = !current.is_saved;
    setPostSaved(key, nextSaved);
    setPosts((items) =>
      items.map((item) =>
        String(item.id) === key ? { ...item, is_saved: nextSaved } : item
      )
    );
    try {
      const response = await savePost(key);
      setPostSaved(key, response.is_saved);
      setPosts((items) =>
        items.map((item) =>
          String(item.id) === key ? { ...item, is_saved: response.is_saved } : item
        )
      );
    } catch (err: any) {
      setPostSaved(key, !nextSaved);
      setPosts((items) =>
        items.map((item) =>
          String(item.id) === key ? { ...item, is_saved: !nextSaved } : item
        )
      );
      showSubtleErrorToast("Couldn't update saved posts. Try again.");
      console.log("SAVE ERROR:", err?.response?.data || err?.message || err);
    } finally {
      saveBusyPostIdsRef.current.delete(key);
    }
  }, [setPostSaved]);

  const handleDeletePost = useCallback(async (post: PostWithUI) => {
    setPosts((prev) => prev.filter((p) => p.id !== post.id));
    try {
      await deletePost(post.id);
      if (isMyPostsMode) {
        void fetchFeed(1, "replace");
      }
    } catch (err: any) {
      setPosts((prev) => {
        const alreadyPresent = prev.some((p) => p.id === post.id);
        if (alreadyPresent) return prev;
        return [post, ...prev];
      });
      console.log("DELETE POST ERROR:", err?.response?.data || err.message);
    }
  }, [fetchFeed, isMyPostsMode]);

  const showActionToast = useCallback((message: string) => {
    if (Platform.OS === "android") {
      ToastAndroid.show(message, ToastAndroid.SHORT);
      return;
    }

    Alert.alert("Success", message);
  }, []);

  const openPostEditModal = useCallback((post: PostWithUI) => {
    setPostEditTarget(post);
    setPostEditCaption(post.caption || "");
  }, []);

  const closePostEditModal = useCallback(() => {
    if (postEditSubmitting) return;
    setPostEditTarget(null);
    setPostEditCaption("");
  }, [postEditSubmitting]);

  const handleEditPostSubmit = useCallback(async () => {
    if (!postEditTarget || postEditSubmitting) {
      return;
    }

    const nextCaption = postEditCaption.trim();
    const previousCaption = postEditTarget.caption || "";

    if (nextCaption === previousCaption.trim()) {
      closePostEditModal();
      return;
    }

    setPostEditSubmitting(true);
    setPosts((current) =>
      current.map((item) =>
        String(item.id) === String(postEditTarget.id) ? { ...item, caption: nextCaption } : item
      )
    );

    try {
      await updatePost(postEditTarget.id, { caption: nextCaption });
      showActionToast("Post updated");
      closePostEditModal();
      void fetchFeed(1, "replace");
    } catch (err: any) {
      setPosts((current) =>
        current.map((item) =>
          String(item.id) === String(postEditTarget.id)
            ? { ...item, caption: previousCaption }
            : item
        )
      );
      console.log("EDIT POST ERROR:", err?.response?.data || err.message);
      Alert.alert("Edit failed", "Could not update this post right now.");
    } finally {
      setPostEditSubmitting(false);
    }
  }, [
    closePostEditModal,
    fetchFeed,
    postEditCaption,
    postEditSubmitting,
    postEditTarget,
    showActionToast,
  ]);

  const handleUnfollowPostAuthor = useCallback(async (post: PostWithUI) => {
    let previousPosts: PostWithUI[] = [];

    setPosts((current) => {
      previousPosts = current;
      return current.filter((item) => item.author_id !== post.author_id);
    });

    try {
      await unfollowUser(post.author_id);
      showActionToast("User unfollowed");
      void fetchFeed(1, "replace");
    } catch (err: any) {
      setPosts(previousPosts);
      console.log("UNFOLLOW POST AUTHOR ERROR:", err?.response?.data || err.message);
    }
  }, [fetchFeed, showActionToast]);

  const handleMutePostAuthor = useCallback(async (post: PostWithUI) => {
    let previousPosts: PostWithUI[] = [];

    setPosts((current) => {
      previousPosts = current;
      return current.filter((item) => item.author_id !== post.author_id);
    });

    try {
      await mutePostAuthor(post.id);
      showActionToast("Post hidden");
      void fetchFeed(1, "replace");
    } catch (err: any) {
      setPosts(previousPosts);
      console.log("MUTE POST AUTHOR ERROR:", err?.response?.data || err.message);
    }
  }, [fetchFeed, showActionToast]);

  const handleSeeFewerLikeThis = useCallback(async (post: PostWithUI) => {
    let previousPosts: PostWithUI[] = [];

    setPosts((current) => {
      previousPosts = current;
      return current.filter((item) => String(item.id) !== String(post.id));
    });

    try {
      await seeFewerPostsLikeThis(post.id);
      showActionToast("Post hidden");
      void fetchFeed(1, "replace");
    } catch (err: any) {
      setPosts(previousPosts);
      console.log("SEE FEWER ERROR:", err?.response?.data || err.message);
    }
  }, [fetchFeed, showActionToast]);

  const openPostReportReasonMenu = useCallback((post: PostWithUI) => {
    setReportPostTarget(post);
    setShowPostReportReasonMenu(true);
  }, []);

  const closePostReportReasonMenu = useCallback(() => {
    setShowPostReportReasonMenu(false);
    setReportPostTarget(null);
  }, []);

  const submitPostReportReason = useCallback(
    async (reason: ReportReason) => {
      if (!reportPostTarget) return;

      try {
        await reportPost(reportPostTarget.id, { reason, details: "" });
        showActionToast("Reported successfully");
      } catch (err: any) {
        console.log("REPORT POST ERROR:", err?.response?.data || err.message);
      } finally {
        closePostReportReasonMenu();
      }
    },
    [closePostReportReasonMenu, reportPostTarget, showActionToast]
  );

  const reportReasonOptions = useMemo<ActionSheetOption[]>(
    () => [
      ...REPORT_REASON_OPTIONS.map((option) => ({
        label: option.label,
        icon: option.icon,
        onPress: () => {
          void submitPostReportReason(option.value);
        },
      })),
      {
        label: "Cancel",
        role: "cancel" as const,
        onPress: () => closePostReportReasonMenu(),
      },
    ],
    [closePostReportReasonMenu, submitPostReportReason]
  );

  const canEditPostInUi = useCallback((post: PostWithUI) => {
    const createdAtMs = new Date(post.created_at).getTime();
    if (!Number.isFinite(createdAtMs)) {
      return false;
    }
    const fifteenMinutesMs = 15 * 60 * 1000;
    return Date.now() - createdAtMs <= fifteenMinutesMs;
  }, []);

  const postOptionsMenuOptions = useMemo<ActionSheetOption[]>(() => {
    const target = postOptionsTarget;
    if (!target) {
      return [
        {
          label: "Cancel",
          role: "cancel" as const,
          onPress: () => setPostOptionsTarget(null),
        },
      ];
    }

    if (String(target.author_id) === String(currentUserId)) {
      const ownerOptions: ActionSheetOption[] = [];

      if (canEditPostInUi(target)) {
        ownerOptions.push({
          label: "Edit post",
          icon: "edit",
          onPress: () => {
            const selected = postOptionsTarget;
            setPostOptionsTarget(null);
            if (selected) {
              openPostEditModal(selected);
            }
          },
        });
      }

      ownerOptions.push(
        {
          label: "Delete post",
          role: "destructive" as const,
          icon: "delete-outline",
          onPress: () => {
            const selected = postOptionsTarget;
            setPostOptionsTarget(null);
            if (selected) setPostDeleteConfirmTarget(selected);
          },
        },
        {
          label: "Cancel",
          role: "cancel" as const,
          onPress: () => setPostOptionsTarget(null),
        }
      );

      return ownerOptions;
    }

    const options: ActionSheetOption[] = [];

    if (target.is_following) {
      options.push({
        label: "Unfollow user",
        icon: "person-remove",
        onPress: () => {
          const selected = postOptionsTarget;
          setPostOptionsTarget(null);
          if (selected) {
            setUnfollowConfirmTarget(selected);
          }
        },
      });
    }

    options.push(
      {
        label: "Mute posts from user",
        icon: "notifications-off",
        onPress: () => {
          const selected = postOptionsTarget;
          setPostOptionsTarget(null);
          if (selected) {
            void handleMutePostAuthor(selected);
          }
        },
      },
      {
        label: "Hide this post & similar content",
        icon: "visibility-off",
        onPress: () => {
          const selected = postOptionsTarget;
          setPostOptionsTarget(null);
          if (selected) {
            void handleSeeFewerLikeThis(selected);
          }
        },
      },
      {
        label: "Report post",
        icon: "flag",
        onPress: () => {
          const selected = postOptionsTarget;
          setPostOptionsTarget(null);
          if (selected) {
            setReportConfirmTarget(selected);
          }
        },
      },
      {
        label: "Cancel",
        role: "cancel" as const,
        onPress: () => setPostOptionsTarget(null),
      }
    );

    return options;
  }, [
    canEditPostInUi,
    currentUserId,
    handleMutePostAuthor,
    handleSeeFewerLikeThis,
    openPostEditModal,
    postOptionsTarget,
  ]);

  const handlePostImageTap = useCallback(async (item: PostWithUI) => {
    const now = Date.now();
    const prev = lastTapByPostRef.current[item.id] || 0;
    lastTapByPostRef.current[item.id] = now;

    setActiveFeedVideoPostId(null);
    setMediaViewerTarget({
      post: item,
      index: item.video_url ? 0 : postMediaPageById[item.id] || 0,
    });

    if (now - prev < 300 && !item.is_liked) {
      await handleLikePost(item.id);
      setHeartFlashPostId(item.id);
      setTimeout(() => setHeartFlashPostId((current) => (current === item.id ? null : current)), 650);
    }
  }, [handleLikePost, postMediaPageById]);

  const handleFeedViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const visibleVideo = viewableItems.find(
        ({ item }) => {
          const candidate = item as
            | {
                kind?: string;
                post?: Extract<HomeFeedItem, { kind: "post" }>["post"];
              }
            | undefined;
          return candidate?.kind === "post" && Boolean(candidate.post?.video_url);
        }
      );
      const visibleCandidate = visibleVideo?.item;
      const visibleItem =
        visibleCandidate && "post" in visibleCandidate
          ? (visibleCandidate as HomeFeedItem)
          : undefined;
      if (visibleItem?.kind === "post") {
        setActiveFeedVideoPostId(String(visibleItem.post.id));
      } else {
        setActiveFeedVideoPostId(null);
      }
    }
  ).current;

  const feedViewabilityConfig = useRef({
    itemVisiblePercentThreshold: 65,
    minimumViewTime: 250,
  }).current;

  const suggestionPreviewProfiles = useMemo(
    () => suggestions.slice(0, SUGGESTION_PREVIEW_LIMIT),
    [suggestions]
  );

  useEffect(() => {
    if (isMyPostsMode || deferredSelectedFilter !== "for_you" || suggestionPreviewProfiles.length === 0) {
      setShowInlineSuggestionModule(false);
      return;
    }

    const task = InteractionManager.runAfterInteractions(() => {
      setShowInlineSuggestionModule(true);
    });

    return () => {
      task.cancel();
    };
  }, [deferredSelectedFilter, isMyPostsMode, suggestionPreviewProfiles.length]);

  const inlineSuggestionModule = useMemo<SuggestionModule | null>(() => {
    if (!showInlineSuggestionModule || suggestionPreviewProfiles.length === 0) {
      return null;
    }

    return {
      key: "suggestions-inline",
      title: "Suggested for you",
      subtitle: getSuggestionModuleSubtitle(suggestionPreviewProfiles[0]),
      profiles: suggestionPreviewProfiles,
    };
  }, [showInlineSuggestionModule, suggestionPreviewProfiles]);

  const postsWithOptimisticEngagement = useMemo(
    () =>
      posts.map((post) =>
        mergePostWithEngagement(post, engagementByPostId[String(post.id)])
      ),
    [engagementByPostId, posts]
  );

  const filteredPosts = useMemo(() => {
    const ranked = [...postsWithOptimisticEngagement];

    if (deferredSelectedFilter === "trending") {
      const now = Date.now();
      ranked.sort((a, b) => {
        const scoreA = getTrendingPostScore(a, now);
        const scoreB = getTrendingPostScore(b, now);
        if (scoreA !== scoreB) return scoreB - scoreA;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
      return ranked;
    }

    return ranked;
  }, [deferredSelectedFilter, postsWithOptimisticEngagement]);

  const feedItems = useMemo<HomeFeedItem[]>(() => {
    const items: HomeFeedItem[] = filteredPosts.map((post) => ({ kind: "post", post }));

    if (!isMyPostsMode && inlineSuggestionModule) {
      const insertAt = items.length === 0 ? 0 : Math.min(3, items.length);
      items.splice(insertAt, 0, { kind: "suggestions", module: inlineSuggestionModule });
    }

    return items;
  }, [filteredPosts, inlineSuggestionModule, isMyPostsMode]);

  const isCampusProfilesMode = !isMyPostsMode && deferredSelectedFilter === "campus";
  const listData = useMemo<(HomeFeedItem | SuggestedProfile)[]>(
    () => (isCampusProfilesMode ? campusProfiles : feedItems),
    [campusProfiles, feedItems, isCampusProfilesMode]
  );

  const handleFeedScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const now = Date.now();
    if (now - lastScrollSignalAtRef.current < 450) {
      void maybePrefetchNextPage(event);
      return;
    }
    const nextY = event.nativeEvent.contentOffset.y;
    if (Math.abs(nextY - lastScrollOffsetYRef.current) < 24) {
      void maybePrefetchNextPage(event);
      return;
    }
    lastScrollSignalAtRef.current = now;
    lastScrollOffsetYRef.current = nextY;
    upsellManager.registerScroll(nextY);
    void maybePrefetchNextPage(event);
  }, [maybePrefetchNextPage, upsellManager]);

  const feedRefreshControl = useMemo(
    () => <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />,
    [onRefresh, refreshing]
  );

  const openProfile = useCallback((userId: string, source: string) => {
    if (currentUserId && String(currentUserId) === String(userId)) {
      router.push("/Profile" as any);
      return;
    }
    void preloadProfileTimelinePosts(userId, 1, 8, "posts");
    router.push({
      pathname: "/profile/[userId]",
      params: { userId, source },
    });
  }, [currentUserId]);

  const formatRelativeTime = useCallback((isoDate: string) => {
    const createdMs = new Date(isoDate).getTime();
    const diffMs = Date.now() - createdMs;
    const minute = 60 * 1000;
    const hour = 60 * minute;
    const day = 24 * hour;

    if (diffMs < hour) {
      return `${Math.max(1, Math.floor(diffMs / minute))}m`;
    }
    if (diffMs < day) {
      return `${Math.floor(diffMs / hour)}h`;
    }
    if (diffMs < day * 7) {
      return `${Math.floor(diffMs / day)}d`;
    }
    return new Date(isoDate).toLocaleDateString();
  }, []);

  const formatPostTime = useCallback((isoDate: string) => {
    const createdMs = new Date(isoDate).getTime();
    const diffMs = Date.now() - createdMs;
    const minute = 60 * 1000;
    const hour = 60 * minute;
    const day = 24 * hour;

    if (diffMs < hour) {
      const mins = Math.max(1, Math.floor(diffMs / minute));
      return `${mins}m ago`;
    }

    if (diffMs < day) {
      const hours = Math.floor(diffMs / hour);
      return `${hours}h ago`;
    }

    if (diffMs < day * 7) {
      const days = Math.floor(diffMs / day);
      return `${days}d ago`;
    }

    return new Date(isoDate).toLocaleDateString();
  }, []);

  const handlePostMediaPageChange = useCallback(
    (postId: string, event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const layoutWidth = event.nativeEvent.layoutMeasurement.width || feedMediaWidth;
      const nextIndex = Math.max(
        0,
        Math.round(event.nativeEvent.contentOffset.x / Math.max(layoutWidth, 1))
      );

      setPostMediaPageById((current) =>
        current[postId] === nextIndex ? current : { ...current, [postId]: nextIndex }
      );
    },
    [feedMediaWidth]
  );

  const renderPost = useCallback(
    ({ item }: { item: PostWithUI }) => (
      <HomeFeedPost
        post={item}
        mediaWidth={feedMediaWidth}
        mediaAspectRatio={postMediaAspectRatios[item.id]}
        activeVideo={activeFeedVideoPostId === String(item.id)}
        activeMediaIndex={postMediaPageById[item.id] || 0}
        heartFlashVisible={heartFlashPostId === item.id}
        commentDislikesById={commentDislikesById}
        commentLikeBusyById={commentLikeBusyById}
        onLikePost={handleLikePost}
        onOpenComments={openCommentsSheet}
        onSharePost={handleSharePost}
        onSavePost={handleSavePost}
        onOpenProfile={openProfile}
        onOpenPostOptions={setPostOptionsTarget}
        onPostImageTap={handlePostImageTap}
        onMediaPageChange={handlePostMediaPageChange}
        onCommentLike={handleCommentLike}
        onCommentDislike={handleCommentDislikeToggle}
        onCommentReply={openCommentsSheet}
      />
    ),
    [
      commentDislikesById,
      commentLikeBusyById,
      feedMediaWidth,
      handleCommentDislikeToggle,
      handleCommentLike,
      handleLikePost,
      handlePostImageTap,
      handlePostMediaPageChange,
      handleSharePost,
      handleSavePost,
      heartFlashPostId,
      openCommentsSheet,
      openProfile,
      postMediaAspectRatios,
      postMediaPageById,
      activeFeedVideoPostId,
    ]
  );

  const openCreatePost = useCallback(() => {
    router.navigate("/post/create" as any);
  }, []);

  const renderComposerHeader = useMemo(
    () => (
      <View style={styles.topSectionStack}>
        <View style={styles.composerWrap}>
          <CreatePostCard
            userInitial={currentUserDisplayName.charAt(0).toUpperCase()}
            profileImageUri={currentUserAvatar}
            hasTrendingPosts={hasTrendingPosts}
            onPressComposer={openCreatePost}
            onPressPost={openCreatePost}
          />
        </View>

        {selectedFilter === "campus" && !isMyPostsMode ? (
          <View style={styles.campusMixIntroCard}>
            <View style={styles.campusMixIntroTextWrap}>
              <Text style={styles.campusMixIntroEyebrow}>Campus mix</Text>
              <Text style={styles.campusMixIntroTitle}>Meet people from different campuses</Text>
              <Text style={styles.campusMixIntroBody}>
                Scroll a broader people feed here while Suggested for you stays a tighter match preview.
              </Text>
            </View>
            {campusProfilesLoading ? (
              <ActivityIndicator size="small" color="#8B5CF6" />
            ) : (
              <View style={styles.campusMixCountPill}>
                <MaterialIcons name="diversity-3" size={14} color="#8B5CF6" />
                <Text style={styles.campusMixCountPillText}>
                  {campusProfiles.length} profiles
                </Text>
              </View>
            )}
          </View>
        ) : null}
      </View>
    ),
    [
      campusProfiles.length,
      campusProfilesLoading,
      currentUserAvatar,
      currentUserDisplayName,
      hasTrendingPosts,
      isMyPostsMode,
      openCreatePost,
      selectedFilter,
    ]
  );

  const renderSuggestionItem = useCallback(
    ({ item }: { item: SuggestedProfile }) => <SuggestedProfileCard item={item} />,
    []
  );

  const renderCampusProfileItem = useCallback(
    ({ item }: { item: SuggestedProfile }) => <CampusProfileCard item={item} />,
    []
  );

  const handleSeeAllSuggestions = useCallback(() => {
    router.push("/suggested" as any);
  }, []);

  const isInitialFeedLoading = loading && posts.length === 0;

  const renderInlineSuggestions = useCallback((module: SuggestionModule) => (
    <View style={styles.inlineSuggestionsWrap}>
      <View style={styles.inlineSuggestionsHeader}>
        <View style={styles.inlineSuggestionsTitleWrap}>
          <Text style={styles.inlineSuggestionsTitle}>{module.title}</Text>
          <Text style={styles.inlineSuggestionsSubtitle}>{module.subtitle}</Text>
        </View>
        <Pressable onPress={handleSeeAllSuggestions}>
          <Text style={styles.inlineSuggestionsSeeAll}>See all</Text>
        </Pressable>
      </View>

      {suggestionsLoading ? (
        <View style={styles.suggestionsLoadingWrap}>
          <ActivityIndicator size="small" color={COLORS.primary} />
        </View>
      ) : module.profiles.length > 0 ? (
        <FlatList
          horizontal
          data={module.profiles}
          keyExtractor={(profile) => `suggestion-${profile.user_id}`}
          renderItem={renderSuggestionItem}
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToAlignment="start"
          snapToInterval={SUGGESTION_SNAP_INTERVAL}
          disableIntervalMomentum
          nestedScrollEnabled
          initialNumToRender={6}
          maxToRenderPerBatch={8}
          windowSize={4}
          scrollEventThrottle={16}
          contentContainerStyle={styles.suggestionsRail}
          ItemSeparatorComponent={() => <View style={styles.suggestionCardSpacer} />}
        />
      ) : (
        <View style={styles.suggestionsEmptyWrap}>
          <View style={styles.suggestionsEmptyIcon}>
            <MaterialIcons name="auto-awesome" size={18} color={COLORS.primary} />
          </View>
          <Text style={styles.suggestionsEmptyTitle}>Fresh picks landing soon</Text>
          <Text style={styles.suggestionsEmptyText}>
            We are tuning your next campus matches. Check back in a bit.
          </Text>
        </View>
      )}
    </View>
  ), [handleSeeAllSuggestions, renderSuggestionItem, suggestionsLoading]);

  const renderFeedItem = useCallback(
    ({ item }: { item: HomeFeedItem }) => {
      if (item.kind === "suggestions") {
        return renderInlineSuggestions(item.module);
      }

      return renderPost({ item: item.post });
    },
    [renderInlineSuggestions, renderPost]
  );

  const renderListItem = useCallback(
    ({ item }: { item: HomeFeedItem | SuggestedProfile }) => {
      if (isCampusProfilesMode) {
        return renderCampusProfileItem({ item: item as SuggestedProfile });
      }

      return renderFeedItem({ item: item as HomeFeedItem });
    },
    [isCampusProfilesMode, renderCampusProfileItem, renderFeedItem]
  );

  const keyExtractor = useCallback((item: HomeFeedItem) => {
    if (item.kind === "post") return `post-${item.post.id}`;
    return `module-${item.module.key}`;
  }, []);

  const listKeyExtractor = useCallback(
    (item: HomeFeedItem | SuggestedProfile) => {
      if (isCampusProfilesMode) {
        return `campus-profile-${(item as SuggestedProfile).user_id}`;
      }

      return keyExtractor(item as HomeFeedItem);
    },
    [isCampusProfilesMode, keyExtractor]
  );

  const renderCampusEmptyState = useMemo(
    () => (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyTitle}>No mixed-campus profiles yet</Text>
        <Text style={styles.emptyText}>
          Pull to refresh and we will bring in a fresh mix of people from other campuses.
        </Text>
        <Pressable
          style={styles.emptyCta}
          onPress={() => {
            startFilterTransition(() => {
              setSelectedFilter("for_you");
            });
            feedListRef.current?.scrollToOffset({ offset: 0, animated: true });
          }}
        >
          <MaterialIcons name="home-filled" size={16} color="#FFFFFF" />
          <Text style={styles.emptyCtaText}>Back to For You</Text>
        </Pressable>
      </View>
    ),
    []
  );

  const renderMyPostsEmptyState = useMemo(
    () => (
      <View style={styles.myPostsEmptyContainer}>
        <View style={styles.myPostsEmptyContent}>
          {/* Icon with gradient background */}
          <LinearGradient
            colors={["#A78BFA", "#8B5CF6"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.myPostsEmptyIconContainer}
          >
            <MaterialIcons name="image" size={52} color="#FFFFFF" />
          </LinearGradient>

          {/* Title */}
          <Text style={styles.myPostsEmptyTitle}>No posts yet</Text>

          {/* Subtitle */}
          <Text style={styles.myPostsEmptySubtitle}>
            Start sharing your campus moments
          </Text>

          {/* Button with gradient */}
          <Pressable
            style={styles.myPostsEmptyCtaWrapper}
            onPress={() => router.push("/post/create" as any)}
          >
            <LinearGradient
              colors={["#8B5CF6", "#A78BFA"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.myPostsEmptyButtonGradient}
            >
              <MaterialIcons name="add-circle-outline" size={18} color="#FFFFFF" />
              <Text style={styles.myPostsEmptyCtaText}>Create your first post</Text>
            </LinearGradient>
          </Pressable>
        </View>
      </View>
    ),
    []
  );

  if (error) {
    return (
      <View style={styles.screenRoot}>
        <LinearGradient
          colors={[DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={[styles.errorContainer, { zIndex: 1 }]}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable
            style={styles.retryButton}
            onPress={() => fetchFeed(1, "replace", { force: true })}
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
        visible={false}
        variant={upsellManager.activeVariant}
        featuredPlan={upsellManager.featuredPlan}
        onPrimaryAction={() => {
          upsellManager.onPrimaryCta();
          router.push("/premium");
        }}
        onSecondaryAction={() => upsellManager.dismissUpsell("maybe_later")}
        onRequestClose={() => upsellManager.dismissUpsell("backdrop_close")}
      />
      <View style={styles.screenWrapper}>
        <LinearGradient
          colors={[SCREEN_TINT_FEED, "rgba(246, 243, 255, 0.88)", DYNAMIC_MESH_BOTTOM_RIGHT, "rgba(240, 255, 244, 0)"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.topBar}
        >
          <View style={[styles.topBarBrandWrap, { paddingTop: insets.top + 10 }]}>
            <Text style={styles.topBarEyebrow}>CAMPUSMATCH</Text>
          </View>
          <View style={styles.topBarTitleRow}>
            <Text style={styles.topBarTitle}>{isMyPostsMode ? "My Posts" : "Home"}</Text>
            <HeaderActions size={38} notificationTint="#5B6EF5" />
          </View>

          {isMyPostsMode ? null : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.feedTabsRow}
            >
              {[
                { key: "for_you", label: "For You" },
                { key: "campus", label: "Campus" },
                { key: "trending", label: "Trending" },
              ].map((tab) => {
                const isActive = selectedFilter === tab.key;
                return (
                  <Pressable
                    key={tab.key}
                    style={styles.feedTabButton}
                    onPress={() => {
                      startFilterTransition(() => {
                        setSelectedFilter(tab.key as FeedFilter);
                      });
                    }}
                  >
                    <Text style={[styles.feedTabText, isActive && styles.feedTabTextActive]}>
                      {tab.label}
                    </Text>
                    {isActive ? <View style={styles.feedTabIndicator} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </LinearGradient>
        <FlatList
          ref={feedListRef}
          style={styles.feedList}
          data={listData}
          renderItem={renderListItem}
          keyExtractor={listKeyExtractor}
          onViewableItemsChanged={handleFeedViewableItemsChanged}
          viewabilityConfig={feedViewabilityConfig}
          initialNumToRender={FEED_FLATLIST_INITIAL_NUM_TO_RENDER}
          maxToRenderPerBatch={FEED_FLATLIST_MAX_TO_RENDER_PER_BATCH}
          windowSize={FEED_FLATLIST_WINDOW_SIZE}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews={true}
          getItemLayout={
            isCampusProfilesMode
              ? undefined
              : undefined
          }
          decelerationRate="fast"
          onScroll={handleFeedScroll}
          scrollEventThrottle={32}
          onEndReached={isCampusProfilesMode ? undefined : handleLoadMore}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={isMyPostsMode ? null : renderComposerHeader}
          refreshControl={feedRefreshControl}
          ListEmptyComponent={
            isInitialFeedLoading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={COLORS.primary} />
              </View>
            ) : isMyPostsMode ? (
              renderMyPostsEmptyState
            ) : isCampusProfilesMode ? (
              renderCampusEmptyState
            ) : (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyTitle}>
                  {isMyPostsMode ? "No posts yet" : "Your feed is quiet"}
                </Text>
                <Text style={styles.emptyText}>
                  {isMyPostsMode
                    ? "Share your first campus moment to see it here."
                    : "Follow more people to fill your home feed with posts."}
                </Text>
                <Pressable
                  style={styles.emptyCta}
                  onPress={() =>
                    isMyPostsMode
                      ? router.push("/post/create" as any)
                      : router.push("/(tabs)/explore" as any)
                  }
                >
                  <MaterialIcons
                    name={isMyPostsMode ? "add-circle-outline" : "person-search"}
                    size={16}
                    color="#FFFFFF"
                  />
                  <Text style={styles.emptyCtaText}>
                    {isMyPostsMode ? "Create a post" : "Discover creators"}
                  </Text>
                </Pressable>
              </View>
            )
          }
          ListFooterComponent={
            isCampusProfilesMode ? (
              campusProfilesLoading && campusProfiles.length > 0 ? (
                <View style={styles.footerLoader}>
                  <ActivityIndicator size="small" color="#8B5CF6" />
                </View>
              ) : null
            ) : loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={COLORS.primary} />
              </View>
            ) : null
          }
        />
      </View>

      <Modal
        visible={activeCommentsPostId !== null}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={closeCommentsSheet}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <KeyboardAvoidingView
          behavior={Platform.select({ ios: "padding", android: undefined, default: undefined })}
          style={styles.commentsModalRoot}
        >
          <Animated.View
            style={[
              styles.commentsSheet,
              {
                marginBottom: commentsKeyboardVisible
                  ? commentsKeyboardOffsetAnim
                  : 0,
              },
            ]}
          >
            <View style={styles.commentsHandleArea}>
              <View style={styles.commentsHandle} />
            </View>

            {activeCommentsPost ? (
              <View style={styles.commentsSheetBody}>
                <View style={styles.commentsHeader}>
                  <View style={styles.commentsHeaderTopRow}>
                    <Text style={styles.commentsTitle}>Comments</Text>
                    <Pressable onPress={closeCommentsSheet} hitSlop={8} accessibilityLabel="Close comments">
                      <MaterialIcons name="close" size={20} color={COLORS.lightText} />
                    </Pressable>
                  </View>
                  <Text style={styles.commentsContext} numberOfLines={1}>
                    {activeCommentsPost.author_name}: {activeCommentsPost.caption || "Post"}
                  </Text>
                </View>

                <FlatList
                  data={activeCommentsPost.comments}
                  keyExtractor={(comment) => comment.id}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
                  contentContainerStyle={[
                    styles.commentsListContent,
                    {
                      paddingBottom:
                        commentsKeyboardOffset +
                        Math.max(88, insets.bottom + 72),
                    },
                  ]}
                  renderItem={({ item: comment }) => {
                    const parsedComment = parseReplyCommentText(comment.text);
                    const isOwnComment =
                      String(comment.author_id) === String(currentUserId);

                    return (
                      <View style={styles.commentRowSheet}>
                        <Pressable
                          onPress={() => openProfile(String(comment.author_id), "post_comment_sheet")}
                          style={styles.commentAvatarPressable}
                        >
                          <AppAvatar
                            uri={comment.author_photo || null}
                            name={comment.author_name}
                            size={28}
                            containerStyle={styles.commentAvatarBase}
                            imageStyle={styles.commentAvatar}
                            fallbackStyle={styles.commentAvatarFallback}
                            initialsStyle={styles.commentAvatarText}
                            logKey={`post-comment-sheet:${comment.id}`}
                          />
                        </Pressable>

                        <View style={styles.commentBodySheet}>
                          <View style={styles.commentTopMetaRow}>
                            <Pressable
                              style={styles.commentContentPressable}
                              onPress={() => openProfile(String(comment.author_id), "post_comment_sheet")}
                            >
                              {parsedComment.replyTarget ? (
                                <Text style={styles.commentReplyContextText} numberOfLines={1}>
                                  Replying to {parsedComment.replyTarget}
                                </Text>
                              ) : null}
                              <View style={styles.commentAuthorRow}>
                                <Text style={styles.commentAuthor}>{comment.author_name}</Text>
                                {comment.author_is_verified ||
                                (String(comment.author_id) === String(activeCommentsPost.author_id) &&
                                  !!activeCommentsPost.author_is_verified) ? (
                                  <VerifiedBadge variant="campus" size={12} />
                                ) : null}
                                {comment.author_is_premium ||
                                (String(comment.author_id) === String(activeCommentsPost.author_id) &&
                                  !!activeCommentsPost.author_is_premium) ? (
                                  <VerifiedBadge variant="premium" size={12} />
                                ) : null}
                              </View>
                              <Text
                                style={styles.commentInlineText}
                                numberOfLines={4}
                                ellipsizeMode="tail"
                              >
                                <Text style={styles.commentText}>{parsedComment.body || comment.text}</Text>
                              </Text>
                            </Pressable>

                            {isOwnComment ? (
                              <Pressable
                                style={({ pressed }) => [
                                  styles.commentMenuButton,
                                  pressed && styles.commentMenuButtonPressed,
                                ]}
                                onPress={() =>
                                  setCommentOptionsTarget({
                                    postId: String(activeCommentsPost.id),
                                    comment,
                                  })
                                }
                                hitSlop={8}
                                accessibilityRole="button"
                                accessibilityLabel="Comment options"
                              >
                                <MaterialIcons
                                  name="more-vert"
                                  size={16}
                                  color={COLORS.lightText}
                                />
                              </Pressable>
                            ) : null}
                          </View>
                          <Text style={styles.commentTime}>{formatRelativeTime(comment.created_at)}</Text>
                          <CommentActionRow
                          likeCount={comment.likes_count ?? 0}
                          isLiked={!!comment.is_liked}
                          isDisliked={!!commentDislikesById[comment.id]}
                          likeBusy={!!commentLikeBusyById[comment.id]}
                          onLike={() => handleCommentLike(activeCommentsPost.id, comment.id)}
                          onDislike={() => handleCommentDislikeToggle(activeCommentsPost.id, comment)}
                          onReply={() => handleCommentReply(activeCommentsPost.id, comment)}
                        />
                        </View>
                      </View>
                    );
                  }}
                  ListEmptyComponent={
                    <Text style={styles.commentsEmptyText}>No comments yet. Start the conversation.</Text>
                  }
                />

                {replyingToComment ? (
                  <View style={styles.commentReplyBanner}>
                    <View style={styles.commentReplyAccent} />
                    <View style={styles.commentReplyTextWrap}>
                      <Text style={styles.commentReplyTitle}>
                        Replying to {getCommentReplyHandle(replyingToComment)}
                      </Text>
                      <Text style={styles.commentReplySnippet} numberOfLines={1}>
                        {parseReplyCommentText(replyingToComment.text).body}
                      </Text>
                    </View>
                    <Pressable onPress={clearCommentReply} hitSlop={8}>
                      <MaterialIcons name="close" size={18} color={COLORS.lightText} />
                    </Pressable>
                  </View>
                ) : null}

                <View
                  style={[
                    styles.commentsInputWrap,
                    {
                      paddingBottom:
                        Math.max(10, insets.bottom + 6) +
                        (Platform.OS === "android" && commentsKeyboardOffset > 0 ? 10 : 0),
                    },
                  ]}
                >
                  <ComposerTextField
                    ref={commentInputRef}
                    containerStyle={styles.commentsInputField}
                    inputStyle={styles.commentsInput}
                    placeholder={
                      replyingToComment
                        ? `Reply to ${getCommentReplyHandle(replyingToComment)}...`
                        : "Add a comment..."
                    }
                    value={commentSheetText}
                    onChangeText={setCommentSheetText}
                    placeholderTextColor={COLORS.lightText}
                    autoCorrect={false}
                    showSoftInputOnFocus
                    selectionColor="#8B5CF6"
                    autoFocus
                    returnKeyType="send"
                    onSubmitEditing={handleCommentSubmit}
                  />
                  <Pressable
                    style={({ pressed }) => [
                      styles.commentsSendBtn,
                      pressed && styles.actionButtonPressed,
                      commentSubmitting && styles.commentsSendBtnDisabled,
                    ]}
                    onPress={handleCommentSubmit}
                    disabled={commentSubmitting}
                  >
                    <Ionicons name="paper-plane" size={18} color="#FFFFFF" />
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={styles.commentsSheetFallback}>
                <ActivityIndicator size="small" color={COLORS.primary} />
                <Text style={styles.commentsEmptyText}>Loading comments...</Text>
                <Pressable onPress={closeCommentsSheet}>
                  <Text style={styles.viewMoreComments}>Close</Text>
                </Pressable>
              </View>
            )}
          </Animated.View>
        </KeyboardAvoidingView>
        </TouchableWithoutFeedback>
      </Modal>

      <DestructiveActionSheet
        visible={postOptionsTarget !== null}
        title="Post options"
        options={postOptionsMenuOptions}
        onDismiss={() => setPostOptionsTarget(null)}
      />

      <DestructiveActionSheet
        visible={commentOptionsTarget !== null}
        title="Comment options"
        options={commentOptionsMenuOptions}
        onDismiss={() => setCommentOptionsTarget(null)}
      />

      <DestructiveActionSheet
        visible={showPostReportReasonMenu}
        title="Report post"
        headerContent={
          <View style={styles.postReportReasonHeader}>
            <Text style={styles.postReportReasonTitle}>Choose a reason</Text>
            <Text style={styles.postReportReasonSubtitle}>
              This sends a moderation report for review. Duplicate reasons are safely deduped.
            </Text>
          </View>
        }
        options={reportReasonOptions}
        onDismiss={closePostReportReasonMenu}
      />

      <ConfirmDeleteModal
        visible={postDeleteConfirmTarget !== null}
        title="Delete post?"
        message="This will permanently remove your post and all its likes and comments. This cannot be undone."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={() => {
          const target = postDeleteConfirmTarget;
          setPostDeleteConfirmTarget(null);
          if (target) handleDeletePost(target);
        }}
        onCancel={() => setPostDeleteConfirmTarget(null)}
      />

      <ConfirmDeleteModal
        visible={unfollowConfirmTarget !== null}
        title="Unfollow this user?"
        message="You will stop seeing updates from this user in your following feed."
        confirmLabel="Unfollow"
        cancelLabel="Cancel"
        tone="warning"
        onConfirm={() => {
          const target = unfollowConfirmTarget;
          setUnfollowConfirmTarget(null);
          if (target) {
            void handleUnfollowPostAuthor(target);
          }
        }}
        onCancel={() => setUnfollowConfirmTarget(null)}
      />

      <ConfirmDeleteModal
        visible={reportConfirmTarget !== null}
        title="Report this post?"
        message="Choose a reason in the next step so our moderation team can review it."
        confirmLabel="Continue"
        cancelLabel="Cancel"
        tone="warning"
        onConfirm={() => {
          const target = reportConfirmTarget;
          setReportConfirmTarget(null);
          if (target) {
            openPostReportReasonMenu(target);
          }
        }}
        onCancel={() => setReportConfirmTarget(null)}
      />

      <Modal
        visible={postEditTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={closePostEditModal}
      >
        <View style={styles.postEditModalBackdrop}>
          <View style={styles.postEditModalCard}>
            <Text style={styles.postEditModalTitle}>Edit post</Text>
            <TextInput
              value={postEditCaption}
              onChangeText={setPostEditCaption}
              style={styles.postEditModalInput}
              multiline
              maxLength={500}
              placeholder="Update your caption"
              placeholderTextColor="rgba(37,26,43,0.55)"
              editable={!postEditSubmitting}
            />
            <View style={styles.postEditModalActions}>
              <Pressable
                style={({ pressed }) => [
                  styles.postEditModalButton,
                  styles.postEditModalCancelButton,
                  pressed && styles.actionButtonPressed,
                ]}
                onPress={closePostEditModal}
                disabled={postEditSubmitting}
              >
                <Text style={styles.postEditModalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.postEditModalButton,
                  styles.postEditModalSaveButton,
                  pressed && styles.actionButtonPressed,
                  postEditSubmitting && styles.postEditModalSaveDisabled,
                ]}
                onPress={handleEditPostSubmit}
                disabled={postEditSubmitting}
              >
                {postEditSubmitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.postEditModalSaveText}>Save</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={commentEditTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={closeCommentEditModal}
      >
        <View style={styles.postEditModalBackdrop}>
          <View style={styles.postEditModalCard}>
            <Text style={styles.postEditModalTitle}>Edit comment</Text>
            <TextInput
              value={commentEditText}
              onChangeText={setCommentEditText}
              style={styles.postEditModalInput}
              multiline
              maxLength={400}
              placeholder="Update your comment"
              placeholderTextColor="rgba(37,26,43,0.55)"
              editable={!commentEditSubmitting}
            />
            <View style={styles.postEditModalActions}>
              <Pressable
                style={({ pressed }) => [
                  styles.postEditModalButton,
                  styles.postEditModalCancelButton,
                  pressed && styles.actionButtonPressed,
                ]}
                onPress={closeCommentEditModal}
                disabled={commentEditSubmitting}
              >
                <Text style={styles.postEditModalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.postEditModalButton,
                  styles.postEditModalSaveButton,
                  pressed && styles.actionButtonPressed,
                  commentEditSubmitting && styles.postEditModalSaveDisabled,
                ]}
                onPress={handleEditCommentSubmit}
                disabled={commentEditSubmitting}
              >
                {commentEditSubmitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.postEditModalSaveText}>Save</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {mediaViewerTarget ? (
        <PostMediaViewer
          post={applySavedPostState(
            posts.find(
              (post) => String(post.id) === String(mediaViewerTarget.post.id)
            ) || mediaViewerTarget.post,
            savedPostIds
          )}
          initialIndex={mediaViewerTarget.index}
          onClose={() => {
            const target = mediaViewerTarget.post;
            setMediaViewerTarget(null);
            setActiveFeedVideoPostId(target.video_url ? String(target.id) : null);
          }}
          onLike={() => void handleLikePost(String(mediaViewerTarget.post.id))}
          onOpenComments={() => {
            setReplyingToComment(null);
          }}
          onShare={() => void handleSharePost(mediaViewerTarget.post)}
          onOpenProfile={() => {
            const authorId = String(mediaViewerTarget.post.author_id);
            setMediaViewerTarget(null);
            openProfile(authorId, "media_viewer");
          }}
          onOpenMoreActions={() => setPostOptionsTarget(mediaViewerTarget.post)}
          onSave={() => void handleSavePost(String(mediaViewerTarget.post.id))}
          commentText={commentSheetText}
          onCommentTextChange={setCommentSheetText}
          onCommentSubmit={() => void handleCommentSubmit()}
          commentSubmitting={commentSubmitting}
          replyingToComment={replyingToComment}
          onClearReply={clearCommentReply}
          onCommentLike={(commentId) =>
            void handleCommentLike(String(mediaViewerTarget.post.id), commentId)
          }
          onCommentDislike={(comment) =>
            void handleCommentDislikeToggle(String(mediaViewerTarget.post.id), comment)
          }
          onCommentReply={(comment) =>
            setReplyingToComment(comment)
          }
          commentLikeBusyById={commentLikeBusyById}
          commentDislikesById={commentDislikesById}
          currentUserName={currentUserDisplayName}
          currentUserAvatar={currentUserAvatar}
          commentInputRef={commentInputRef}
          keyboardOffset={commentsKeyboardOffset}
        />
      ) : null}
    </View>
  );
}

export default function HomeScreen() {
  return <HomeFeedScreen mode="home" />;
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: "transparent",
    position: "relative",
  },
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  screenWrapper: {
    flex: 1,
    backgroundColor: "transparent",
  },
  postEditModalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    paddingHorizontal: 22,
  },
  postEditModalCard: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.66)",
    backgroundColor: "rgba(255,255,255,0.96)",
    padding: 18,
    gap: 12,
  },
  postEditModalTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.text,
  },
  postEditModalInput: {
    minHeight: 110,
    borderWidth: 1,
    borderColor: "rgba(37,26,43,0.14)",
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.88)",
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: COLORS.text,
    fontSize: 15,
    textAlignVertical: "top",
  },
  postEditModalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
  },
  postEditModalButton: {
    minWidth: 88,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  postEditModalCancelButton: {
    borderWidth: 1,
    borderColor: "rgba(37,26,43,0.16)",
    backgroundColor: "rgba(255,255,255,0.85)",
  },
  postEditModalSaveButton: {
    backgroundColor: COLORS.primary,
  },
  postEditModalSaveDisabled: {
    opacity: 0.75,
  },
  postEditModalCancelText: {
    color: COLORS.text,
    fontWeight: "700",
    fontSize: 14,
  },
  postEditModalSaveText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 14,
  },
  topBar: {
    marginBottom: 2,
    paddingHorizontal: 16,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(109, 93, 246, 0.08)",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  feedList: {
    backgroundColor: "transparent",
  },
  topBarBrandWrap: {
    justifyContent: "flex-end",
  },
  topBarEyebrow: {
    color: "#8B5CF6",
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 2,
  },
  topBarTitleRow: {
    marginTop: 6,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  topBarTitle: {
    color: COLORS.text,
    fontSize: 32,
    fontWeight: "800",
    lineHeight: 38,
  },
  feedTabsRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 24,
    paddingTop: 8,
    paddingBottom: 4,
    paddingRight: 16,
    backgroundColor: "rgba(109, 93, 246, 0.04)",
  },
  feedTabButton: {
    alignSelf: "flex-start",
    paddingVertical: 2,
  },
  feedTabText: {
    color: "#6B7280",
    fontSize: 16,
    fontWeight: "600",
  },
  feedTabTextActive: {
    color: "#111827",
  },
  feedTabIndicator: {
    marginTop: 8,
    height: 3,
    borderRadius: 2,
    backgroundColor: "#8B5CF6",
    width: "100%",
  },
  bellButton: {
    width: 45,
    height: 45,
    borderRadius: 22.5,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D1D5DB",
    position: "relative",
    zIndex: 12,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  bellButtonActive: {
    backgroundColor: "#EEF0FF",
    borderColor: "#DEE4FF",
  },
  topBarButtonPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.97 }],
  },
  bellBadge: {
    position: "absolute",
    top: 1,
    right: 1,
    minWidth: 17,
    height: 17,
    borderRadius: 8.5,
    backgroundColor: "#EF4444",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
  },
  bellBadgeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "700",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  errorContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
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
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 56,
    paddingHorizontal: 20,
    gap: 8,
  },
  emptyTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "700",
  },
  emptyText: {
    color: COLORS.lightText,
    fontSize: 14,
    textAlign: "center",
  },
  emptyCta: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  emptyCtaText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  myPostsEmptyContainer: {
    flex: 1,
    justifyContent: "flex-start",
    alignItems: "center",
    paddingTop: 80,
    paddingHorizontal: 24,
  },
  myPostsEmptyContent: {
    backgroundColor: "rgba(255, 255, 255, 0.7)",
    borderRadius: 20,
    paddingVertical: 40,
    paddingHorizontal: 28,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.9)",
    gap: 16,
    maxWidth: "100%",
  },
  myPostsEmptyIconContainer: {
    width: 100,
    height: 100,
    borderRadius: 50,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 8,
  },
  myPostsEmptyTitle: {
    fontSize: 24,
    fontWeight: "800",
    color: "#251A2B",
    textAlign: "center",
  },
  myPostsEmptySubtitle: {
    fontSize: 15,
    fontWeight: "500",
    color: "#6B5F78",
    textAlign: "center",
    lineHeight: 22,
  },
  myPostsEmptyCtaWrapper: {
    width: "100%",
    marginTop: 8,
  },
  myPostsEmptyButtonGradient: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderRadius: 14,
    paddingHorizontal: 24,
    paddingVertical: 14,
  },
  myPostsEmptyCtaText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },
  footerLoader: {
    paddingVertical: 16,
  },
  topSectionStack: {
    gap: 0,
    paddingBottom: 8,
  },
  composerWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
  },
  composerShell: {
    borderRadius: 30,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.9)",
    overflow: "hidden",
    shadowColor: "rgba(124,94,219,0.16)",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 18,
    elevation: 3,
  },
  composerCard: {
    gap: 12,
    backgroundColor: "rgba(255,255,255,0.16)",
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  composerCardPressed: {
    opacity: 0.94,
    transform: [{ scale: 0.978 }],
  },
  composerTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  composerAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.94)",
  },
  composerTextBlock: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  composerPlaceholder: {
    color: "#2C2036",
    fontSize: 15.5,
    fontWeight: "800",
    lineHeight: 20,
    letterSpacing: 0.1,
  },
  composerHelper: {
    color: "rgba(107,95,120,0.72)",
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500",
  },
  composerActionRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 2,
    justifyContent: "flex-start",
  },
  composerPrimaryChip: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
    backgroundColor: "#E6EAFF",
    borderWidth: 1,
    borderColor: "#DDE3FF",
    shadowColor: "#4F46E5",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 2,
  },
  composerPrimaryChipText: {
    color: "#4F46E5",
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.1,
  },
  statusSectionWrap: {
    marginHorizontal: 12,
    marginBottom: 10,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    backgroundColor: "rgba(255,255,255,0.52)",
    paddingVertical: 10,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 12,
    marginBottom: 6,
  },
  sectionWrap: {
    marginHorizontal: 12,
    marginTop: 4,
    marginBottom: 10,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "800",
  },
  sectionSubtitle: {
    color: COLORS.lightText,
    fontSize: 12,
    marginTop: 2,
  },
  sectionAction: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: "700",
  },
  statusSectionSubtitle: {
    color: COLORS.lightText,
    fontSize: 11,
    marginTop: 1,
  },
  statusLoadingWrap: {
    paddingVertical: 10,
  },
  statusRail: {
    paddingHorizontal: 10,
    gap: 10,
  },
  statusCard: {
    width: 74,
    alignItems: "center",
  },
  statusRing: {
    width: 58,
    height: 58,
    borderRadius: 29,
    padding: 2,
    marginBottom: 6,
  },
  statusRingNew: {
    backgroundColor: "rgba(244,95,122,0.95)",
  },
  statusRingSeen: {
    backgroundColor: "rgba(197,177,210,0.9)",
  },
  statusAvatar: {
    width: "100%",
    height: "100%",
    borderRadius: 999,
  },
  statusLabel: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: "600",
    textAlign: "center",
  },
  inlineSuggestionsWrap: {
    marginHorizontal: 12,
    marginBottom: 16,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    backgroundColor: "rgba(255,255,255,0.14)",
    overflow: "visible",
    shadowColor: "#C88AD2",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 2,
  },
  inlineSuggestionsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
  },
  inlineSuggestionsTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  inlineSuggestionsTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "800",
  },
  inlineSuggestionsSubtitle: {
    marginTop: 4,
    color: COLORS.lightText,
    fontSize: 12,
    lineHeight: 18,
  },
  inlineSuggestionsSeeAll: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: "800",
    paddingTop: 2,
  },
  suggestionsHeader: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  suggestionsTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "700",
  },
  suggestionsSeeAll: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: "700",
  },
  suggestionsLoadingWrap: {
    paddingVertical: 16,
  },
  suggestionsRail: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 16,
    paddingRight: 18,
  },
  suggestionCardSpacer: {
    width: SUGGESTION_CARD_GAP,
  },
  suggestionCard: {
    width: SUGGESTION_CARD_WIDTH,
    height: 326,
    borderWidth: 1,
    borderColor: "rgba(109, 93, 246, 0.11)",
    borderRadius: LAYERED_CARD_RADIUS,
    paddingHorizontal: 15,
    paddingTop: 11,
    paddingBottom: 12,
    backgroundColor: AppPalette.background.tintBlue,
    ...LAYERED_CARD_SHADOW,
    position: "relative",
    overflow: "hidden",
  },
  suggestionBackdrop: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 0,
  },
  suggestionSurface: {
    ...StyleSheet.absoluteFillObject,
  },
  suggestionContent: {
    flex: 1,
    zIndex: 1,
  },
  suggestionGlowTop: {
    position: "absolute",
    top: -28,
    right: -16,
    width: 112,
    height: 112,
    borderRadius: 999,
    backgroundColor: "rgba(255,188,225,0.1)",
  },
  suggestionDepthFade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 72,
  },
  suggestionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 8,
  },
  suggestionReasonPill: {
    minHeight: 26,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(214,197,244,0.55)",
    backgroundColor: "rgba(255,255,255,0.78)",
    paddingHorizontal: 9,
    paddingVertical: 5,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  suggestionReasonPillText: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: "800",
  },
  suggestionFollowPill: {
    minWidth: 78,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  suggestionTop: {
    flex: 1,
  },
  suggestionTopPressed: {
    transform: [{ scale: 0.985 }],
  },
  suggestionPressContent: {
    flex: 1,
    justifyContent: "space-between",
  },
  suggestionMainContent: {
    alignItems: "center",
    paddingBottom: 8,
  },
  suggestionAvatarHalo: {
    alignSelf: "center",
    width: 72,
    height: 72,
    borderRadius: 36,
    shadowColor: "#D086BB",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 3,
  },
  suggestionAvatarHaloInner: {
    flex: 1,
    margin: 4,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.92)",
  },
  suggestionAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: COLORS.primarySoft,
  },
  suggestionInitials: {
    color: "#FFFFFF",
    fontSize: 24,
    fontWeight: "800",
  },
  suggestionIdentityBlock: {
    marginTop: 8,
    alignItems: "center",
    minHeight: 84,
    justifyContent: "flex-start",
    width: "100%",
    paddingHorizontal: 2,
  },
  suggestionNameRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
    columnGap: 5,
    rowGap: 5,
    width: "100%",
  },
  suggestionName: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "800",
    maxWidth: "100%",
    textAlign: "center",
  },
  suggestionBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  suggestionMeta: {
    color: COLORS.lightText,
    fontSize: 12,
    marginTop: 3,
    width: "100%",
    textAlign: "center",
  },
  suggestionWhyBadge: {
    marginTop: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(214,197,244,0.88)",
    backgroundColor: "rgba(255,255,255,0.72)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  suggestionWhyBadgeText: {
    color: "#7D4AA4",
    fontSize: 11,
    fontWeight: "800",
  },
  suggestionHeadline: {
    marginTop: 7,
    color: "#4B3457",
    fontSize: 13,
    fontWeight: "800",
    textAlign: "center",
    width: "100%",
  },
  suggestionBody: {
    marginTop: 4,
    color: COLORS.lightText,
    fontSize: 12,
    lineHeight: 16,
    textAlign: "center",
    minHeight: 32,
    width: "100%",
    paddingHorizontal: 2,
    paddingBottom: 0,
  },
  suggestionFooterWrap: {
    marginTop: 8,
    paddingTop: 8,
    paddingBottom: 0,
    borderTopWidth: 1,
    borderTopColor: "rgba(224,212,240,0.66)",
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  suggestionFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    minHeight: 38,
  },
  suggestionInsightChip: {
    flex: 1,
    minWidth: 0,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(212,194,235,0.62)",
    backgroundColor: "rgba(255,255,255,0.64)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  suggestionInsightChipText: {
    color: "#845E97",
    fontSize: 11,
    fontWeight: "700",
    flexShrink: 1,
  },
  suggestionViewButton: {
    minWidth: 108,
    minHeight: 38,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    shadowColor: "#E86AA4",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 3,
  },
  suggestionViewButtonText: {
    color: "#FFFFFF",
    fontSize: 10.5,
    fontWeight: "800",
  },
  suggestionsEmptyWrap: {
    paddingHorizontal: 14,
    paddingBottom: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  suggestionsEmptyIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.82)",
    borderWidth: 1,
    borderColor: "rgba(247,197,226,0.84)",
    marginBottom: 10,
  },
  suggestionsEmptyTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "800",
    textAlign: "center",
  },
  suggestionsEmptyText: {
    marginTop: 4,
    color: COLORS.lightText,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  campusMixIntroCard: {
    marginHorizontal: 14,
    marginTop: 2,
    borderRadius: LAYERED_CARD_RADIUS,
    borderWidth: 1,
    borderColor: "rgba(109, 93, 246, 0.1)",
    backgroundColor: AppPalette.background.tintBlue,
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    ...LAYERED_CARD_SHADOW,
  },
  campusMixIntroTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  campusMixIntroEyebrow: {
    color: "#9367AD",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  campusMixIntroTitle: {
    marginTop: 3,
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "800",
  },
  campusMixIntroBody: {
    marginTop: 4,
    color: COLORS.lightText,
    fontSize: 12,
    lineHeight: 18,
  },
  campusMixCountPill: {
    minHeight: 34,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(216,198,244,0.88)",
    backgroundColor: "rgba(109, 93, 246, 0.1)",
    paddingHorizontal: 11,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  campusMixCountPillText: {
    color: "#8B5CF6",
    fontSize: 12,
    fontWeight: "800",
  },
  campusProfileCard: {
    marginHorizontal: 12,
    marginBottom: 12,
    borderRadius: LAYERED_CARD_RADIUS,
    borderWidth: 1,
    borderColor: "rgba(109, 93, 246, 0.1)",
    backgroundColor: AppPalette.background.tintPurple,
    padding: 14,
    overflow: "hidden",
    position: "relative",
    ...LAYERED_CARD_SHADOW,
  },
  campusProfileCardPressed: {
    transform: [{ scale: 0.992 }],
    opacity: 0.96,
  },
  campusProfileSurface: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: LAYERED_CARD_RADIUS,
  },
  campusProfileTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    zIndex: 1,
  },
  campusProfileIdentity: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  campusProfileAvatarHalo: {
    width: 66,
    height: 66,
    borderRadius: 33,
    padding: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  campusProfileAvatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: COLORS.primarySoft,
  },
  campusProfileInitials: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "800",
  },
  campusProfileTextWrap: {
    flex: 1,
    minWidth: 0,
    paddingTop: 2,
  },
  campusProfileNameRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: 5,
    rowGap: 5,
  },
  campusProfileName: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "800",
    flexShrink: 1,
  },
  campusProfileMeta: {
    marginTop: 5,
    color: COLORS.lightText,
    fontSize: 12,
    lineHeight: 18,
  },
  campusProfileFollow: {
    minWidth: 88,
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignSelf: "center",
  },
  campusProfileBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 14,
    zIndex: 1,
  },
  campusProfileCampusPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(214,197,244,0.86)",
    backgroundColor: "rgba(255,255,255,0.78)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  campusProfileCampusPillText: {
    color: "#7D4AA4",
    fontSize: 11,
    fontWeight: "800",
  },
  campusProfileModePill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(250,196,221,0.84)",
    backgroundColor: "rgba(255,248,252,0.84)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  campusProfileModePillText: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: "800",
  },
  campusProfileBio: {
    marginTop: 12,
    color: "#584968",
    fontSize: 13,
    lineHeight: 20,
    zIndex: 1,
  },
  campusProfileFooter: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    zIndex: 1,
  },
  campusProfileFooterHint: {
    flex: 1,
    minWidth: 0,
    color: COLORS.lightText,
    fontSize: 12,
    lineHeight: 18,
  },
  campusProfileCta: {
    minWidth: 116,
    minHeight: 40,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    shadowColor: "#E86AA4",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 3,
  },
  campusProfileCtaText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },
  topActions: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
  },
  topActionButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "rgba(255,255,255,0.5)",
    shadowColor: "#CF8BB5",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 1,
  },
  topActionButtonWide: {
    flex: 1,
  },
  topActionText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "600",
  },
  topActionIconWrap: {
    width: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  postContainer: {
    paddingTop: 14,
    paddingBottom: 16,
    borderBottomWidth: 0.5,
    borderBottomColor: "rgba(0,0,0,0.06)",
    backgroundColor: "transparent",
  },
  postHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
  },
  postMenuBtn: {
    padding: 4,
    marginRight: -4,
  },
  postHeader: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    paddingVertical: 0,
  },
  captionWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
  },
  postAvatarBase: {
    overflow: "hidden",
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  avatarPlaceholder: {
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
  },
  initials: {
    color: "#FFFFFF",
    fontWeight: "bold",
    fontSize: 16,
  },
  headerInfo: {
    marginLeft: 12,
    flex: 1,
  },
  authorNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  authorName: {
    fontWeight: "700",
    color: COLORS.text,
    fontSize: 14.5,
  },
  timestamp: {
    color: "#9588A4",
    fontSize: 11,
    marginTop: 2,
  },
  postImage: {
    width: "100%",
    aspectRatio: 1.08,
    backgroundColor: COLORS.primarySoft,
  },
  postCarouselImage: {
    width: undefined,
  },
  postImageWrap: {
    position: "relative",
    backgroundColor: COLORS.primarySoft,
    marginHorizontal: 16,
    marginBottom: 0,
    borderRadius: 18,
    overflow: "hidden",
  },
  imageLoaderOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
  },
  videoPreviewShade: {
    ...StyleSheet.absoluteFillObject,
  },
  videoPreviewCenterBadge: {
    position: "absolute",
    top: "50%",
    left: "50%",
    width: 54,
    height: 54,
    borderRadius: 27,
    marginLeft: -27,
    marginTop: -27,
    backgroundColor: "rgba(28,20,39,0.36)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.34)",
    alignItems: "center",
    justifyContent: "center",
  },
  videoIndicator: {
    position: "absolute",
    right: 10,
    top: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(35, 24, 32, 0.8)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  videoIndicatorText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  mediaPagerCounter: {
    position: "absolute",
    top: 10,
    left: 10,
    borderRadius: 999,
    backgroundColor: "rgba(35,24,32,0.68)",
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  mediaPagerCounterText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  mediaPagerDots: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 12,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
  },
  mediaPagerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.5)",
  },
  mediaPagerDotActive: {
    width: 18,
    backgroundColor: "#FFFFFF",
  },
  heartFlashWrap: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
  },
  postActions: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 2,
    gap: 18,
  },
  actionButton: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 30,
    minWidth: 0,
    paddingHorizontal: 0,
    borderRadius: 999,
    gap: 6,
    backgroundColor: "transparent",
  },
  actionButtonShare: {
    gap: 0,
  },
  actionButtonLikeActive: {
    backgroundColor: "transparent",
  },
  actionButtonPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.94 }],
  },
  actionIconWrap: {
    width: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  actionText: {
    color: "#3D3046",
    fontSize: 12,
    fontWeight: "700",
  },
  actionTextLiked: {
    color: COLORS.like,
  },
  captionText: {
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "500",
  },
  postMetaWrap: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 0,
    gap: 7,
  },
  commentsPreview: {
    gap: 9,
  },
  commentPreviewRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
  },
  commentPreviewAvatarWrap: {
    marginTop: 1,
  },
  commentPreviewAvatarBase: {
    backgroundColor: "rgba(255,255,255,0.94)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.78)",
    shadowColor: "rgba(79,41,125,0.12)",
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  commentPreviewAvatar: {
    borderRadius: 12,
  },
  commentPreviewAvatarFallback: {
    backgroundColor: "rgba(139,92,246,0.14)",
  },
  commentPreviewAvatarInitials: {
    color: COLORS.primary,
    fontSize: 10.5,
    fontWeight: "700",
  },
  commentPreviewBody: {
    flex: 1,
    minWidth: 0,
  },
  commentReplyContextText: {
    color: "#8C57A8",
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 3,
  },
  commentPreviewInlineText: {
    color: "#544760",
    fontSize: 12.5,
    lineHeight: 18,
  },
  commentAuthorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginBottom: 2,
  },
  commentPreviewAuthor: {
    fontWeight: "700",
    color: COLORS.text,
    fontSize: 12.5,
  },
  commentPreviewText: {
    color: "#544760",
    fontSize: 12.5,
    lineHeight: 18,
  },
  commentPreviewTime: {
    color: COLORS.lightText,
    fontSize: 10.5,
    marginTop: 3,
    flexShrink: 0,
  },
  commentActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginTop: 7,
    marginLeft: -2,
    flexWrap: "wrap",
  },
  commentActionButton: {
    minHeight: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 2,
    backgroundColor: "transparent",
  },
  commentActionButtonPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.96 }],
  },
  commentActionText: {
    color: "#8B7A98",
    fontSize: 11,
    fontWeight: "700",
  },
  commentActionTextActive: {
    color: "#8C57A8",
  },
  commentReplyButton: {
    minHeight: 24,
    justifyContent: "center",
    borderRadius: 999,
    paddingHorizontal: 2,
  },
  commentReplyButtonText: {
    color: "#8B7A98",
    fontSize: 11.5,
    fontWeight: "700",
  },
  commentAvatarPressable: {
    marginTop: 1,
  },
  commentAvatarBase: {
    backgroundColor: "rgba(255,255,255,0.96)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.76)",
    shadowColor: "rgba(79,41,125,0.12)",
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  commentAvatar: {
    borderRadius: 14,
  },
  commentAvatarFallback: {
    backgroundColor: "rgba(139,92,246,0.14)",
  },
  commentAvatarText: {
    color: COLORS.primary,
    fontWeight: "700",
    fontSize: 12.5,
  },
  commentBody: {
    flex: 1,
  },
  commentInlineText: {
    color: COLORS.text,
    fontSize: 13,
    lineHeight: 18,
  },
  commentAuthor: {
    fontWeight: "700",
    color: COLORS.text,
    fontSize: 13,
  },
  commentText: {
    color: COLORS.text,
    fontSize: 13,
    lineHeight: 18,
  },
  commentTime: {
    color: COLORS.lightText,
    fontSize: 11,
    marginTop: 3,
  },
  viewMoreComments: {
    color: COLORS.lightText,
    fontSize: 11.5,
    marginTop: 4,
  },
  commentsModalRoot: {
    flex: 1,
    backgroundColor: "rgba(11,10,18,0.28)",
    justifyContent: "flex-end",
    paddingTop: 0,
  },
  commentsSheet: {
    width: "100%",
    height: "72%",
    minHeight: 420,
    maxHeight: "92%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
    shadowColor: "#C784B2",
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 8,
  },
  commentsHandleArea: {
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 8,
  },
  commentsHandle: {
    width: 40,
    height: 4,
    borderRadius: 999,
    backgroundColor: "rgba(117,106,129,0.34)",
  },
  commentsSheetBody: {
    flex: 1,
    minHeight: 0,
  },
  commentsSheetFallback: {
    flex: 1,
    paddingVertical: 24,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  commentsHeader: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.72)",
  },
  commentsHeaderTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  commentsTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "700",
  },
  commentsContext: {
    color: COLORS.lightText,
    fontSize: 12,
    marginTop: 2,
  },
  postReportReasonHeader: {
    paddingHorizontal: 18,
    paddingBottom: 6,
  },
  postReportReasonTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 4,
  },
  postReportReasonSubtitle: {
    color: COLORS.lightText,
    fontSize: 12,
    lineHeight: 17,
    textAlign: "center",
  },
  commentsListContent: {
    flexGrow: 1,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 10,
    backgroundColor: "transparent",
  },
  commentRowSheet: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingVertical: 2,
  },
  commentBodySheet: {
    flex: 1,
    minWidth: 0,
  },
  commentTopMetaRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
  },
  commentContentPressable: {
    flex: 1,
    minWidth: 0,
  },
  commentMenuButton: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(139,92,246,0.08)",
    marginTop: 1,
  },
  commentMenuButtonPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.96 }],
  },
  commentsEmptyText: {
    color: COLORS.lightText,
    fontSize: 13,
    paddingVertical: 18,
    textAlign: "center",
  },
  commentReplyBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.74)",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 9,
    backgroundColor: "rgba(255,255,255,0.82)",
  },
  commentReplyAccent: {
    width: 3,
    alignSelf: "stretch",
    borderRadius: 999,
    backgroundColor: "rgba(140,87,168,0.78)",
  },
  commentReplyTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  commentReplyTitle: {
    color: "#6F5A7F",
    fontSize: 11,
    fontWeight: "800",
  },
  commentReplySnippet: {
    marginTop: 2,
    color: COLORS.lightText,
    fontSize: 11.5,
    lineHeight: 16,
  },
  commentsInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(234,220,245,0.92)",
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "rgba(255,255,255,0.92)",
    shadowColor: "#C48AF2",
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -4 },
    elevation: 6,
  },
  commentsInputField: {
    minHeight: 46,
    flex: 1,
  },
  commentsInput: {
    lineHeight: 20,
    color: COLORS.text,
    textAlignVertical: "center",
  },
  commentsSendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#8B5CF6",
    shadowColor: "#8B5CF6",
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  commentsSendBtnDisabled: {
    opacity: 0.55,
  },
  trendingWrap: {
    marginHorizontal: 12,
    marginBottom: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    backgroundColor: "rgba(255,255,255,0.5)",
    paddingVertical: 10,
  },
  trendingRail: {
    paddingHorizontal: 10,
    gap: 10,
  },
  trendingCard: {
    width: 132,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    backgroundColor: "rgba(255,255,255,0.65)",
    overflow: "hidden",
    paddingBottom: 8,
  },
  trendingImage: {
    width: "100%",
    height: 104,
    backgroundColor: "rgba(255,228,242,0.86)",
  },
  trendingAuthor: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "700",
    paddingHorizontal: 8,
    paddingTop: 8,
  },
  trendingMeta: {
    color: COLORS.lightText,
    fontSize: 11,
    fontWeight: "600",
    paddingHorizontal: 8,
    marginTop: 4,
  },
});
