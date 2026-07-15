import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  ActivityIndicator,
  RefreshControl,
  Animated,
} from "react-native";
import { router } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
// Removed BlurView usage in notifications to eliminate glass cards
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { AppAvatar } from "@/components/ui/app-avatar";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { AppPalette , THEME_BG } from "@/constants/palette";
import { preloadProfileTimelinePosts } from "@/src/api/posts";
import {
  AppNotification,
} from "@/src/api/notifications";
import { useNotificationBadgeStore } from "@/src/notifications/notification-badge-store";
import {
  useClearAllNotificationsMutation,
  useDeleteNotificationMutation,
  useMarkNotificationsReadMutation,
} from "@/src/notifications/use-notifications-query";
import { useAuthStore } from "@/src/api/store/authStore";
import { ConfirmDeleteModal } from "@/components/delete/confirm-delete-modal";
import { DestructiveActionSheet } from "@/components/delete/destructive-action-sheet";
import { ProfileViewPremiumModal } from "@/components/notifications/profile-view-premium-modal";
import { goBackOrFallback } from "@/src/navigation/go-back";

const COLORS = {
  primary: AppPalette.brand.primary,
  surface: AppPalette.background.surfaceSolid,
  text: AppPalette.text.primary,
  lightText: AppPalette.text.secondary,
  border: AppPalette.neutral.borderSubtle,
  unreadBg: AppPalette.background.surfaceSoft,
  readBg: AppPalette.background.surfaceSolid,
  matchColor: AppPalette.brand.primaryDark,
  likeColor: AppPalette.brand.primary,
  visitColor: AppPalette.brand.accentPurple,
};

const PROFILE_VIEW_PAYWALL_TITLE = "You've got attention 😌";
const PROFILE_VIEW_PAYWALL_SUBTITLE =
  "Someone viewed your profile. Upgrade to reveal them and start the conversation.";
const PROFILE_VIEW_PAYWALL_SUPPORT_LINES = [
  "Someone checked you out 👀",
  "Your profile is getting views 🔥",
  "A potential match is waiting…",
  "You're getting noticed ✨",
  "Don't miss your next match 👀",
];

const LAYERED_CARD_RADIUS = 15;

function hashSeed(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function getProfileVisitTeaser(item: AppNotification) {
  const payload = item.notification_payload || {};
  const firstName =
    typeof payload.viewerFirstName === "string" && payload.viewerFirstName.trim()
      ? payload.viewerFirstName.trim()
      : item.actor_name || "Someone";
  const campus =
    typeof payload.viewerCampus === "string" && payload.viewerCampus.trim()
      ? payload.viewerCampus.trim()
      : item.actor_campus || null;
  const line =
    typeof payload.teaserLine === "string" && payload.teaserLine.trim()
      ? payload.teaserLine.trim()
      : "viewed your profile";

  return {
    firstName,
    campus,
    line,
  };
}

function isLockedProfileVisit(item: AppNotification): boolean {
  return (
    item.notification_type === "profile_visit" &&
    !item.notification_payload?.isPremiumViewable
  );
}

function pickProfileViewPaywallCopy(seed?: string | null) {
  if (!seed) {
    return {
      title: PROFILE_VIEW_PAYWALL_TITLE,
      subtitle: PROFILE_VIEW_PAYWALL_SUBTITLE,
      supportLine: PROFILE_VIEW_PAYWALL_SUPPORT_LINES[0],
    };
  }

  return {
    title: PROFILE_VIEW_PAYWALL_TITLE,
    subtitle: PROFILE_VIEW_PAYWALL_SUBTITLE,
    supportLine:
      PROFILE_VIEW_PAYWALL_SUPPORT_LINES[
        hashSeed(seed) % PROFILE_VIEW_PAYWALL_SUPPORT_LINES.length
      ],
  };
}

function formatNotifTime(isoDate: string): string {
  const ms = Date.now() - new Date(isoDate).getTime();
  const min = 60_000;
  const hour = 60 * min;
  const day = 24 * hour;
  if (ms < min) return "just now";
  if (ms < hour) return `${Math.floor(ms / min)}m ago`;
  if (ms < day) return `${Math.floor(ms / hour)}h ago`;
  if (ms < 7 * day) return `${Math.floor(ms / day)}d ago`;
  return new Date(isoDate).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function toNotificationTimestamp(item: AppNotification): number {
  const parsed = Date.parse(item.created_at || "");
  return Number.isFinite(parsed) ? parsed : 0;
}

function sortNotificationsNewestFirst(
  notifications: AppNotification[]
): AppNotification[] {
  return [...notifications].sort((left, right) => {
    const timeDiff = toNotificationTimestamp(right) - toNotificationTimestamp(left);
    if (timeDiff !== 0) return timeDiff;
    return String(right.id).localeCompare(String(left.id));
  });
}

type NotificationMessageParts = {
  lead: string | null;
  body: string;
};

function notifMessageParts(n: AppNotification): NotificationMessageParts {
  const name = n.actor_name?.trim() || "Someone";
  const payload = n.notification_payload || {};
  const aggregatedLikeCount = Number(payload.aggregatedLikeCount || 0);
  const isPremiumViewable = !!payload.isPremiumViewable;
  const campusHint = payload.likerCampus || n.actor_campus || "";
  const reactionEmoji =
    typeof payload.emoji === "string" && payload.emoji.trim() ? payload.emoji.trim() : "";
  const preview =
    typeof payload.preview === "string" && payload.preview.trim()
      ? payload.preview.trim()
      : "";

  if (n.notification_type === "profile_visit") {
    const visitTeaser = getProfileVisitTeaser(n);
    if (visitTeaser.campus) {
      return {
        lead: visitTeaser.firstName,
        body: `from ${visitTeaser.campus} ${visitTeaser.line} 👀`,
      };
    }
    return {
      lead: visitTeaser.firstName,
      body: `${visitTeaser.line} 👀`,
    };
  }

  const notificationType = n.notification_type as AppNotification["notification_type"];

  switch (notificationType) {
    case "new_match":
      return { lead: name, body: "matched with you 💘" };
    case "message":
      return {
        lead: name,
        body: preview ? preview : "sent you a message",
      };
    case "message_reaction":
      return {
        lead: name,
        body: reactionEmoji
          ? preview
            ? `reacted ${reactionEmoji} to: ${preview}`
            : `reacted ${reactionEmoji} to your message`
          : preview
            ? `reacted to your message: ${preview}`
            : "reacted to your message",
      };
    case "message_request":
      return {
        lead: name,
        body: preview
          ? `sent a request: ${preview}`
          : "sent you a message request",
      };
    case "profile_like":
      if (isPremiumViewable) {
        if (campusHint && name !== "Someone") {
          return { lead: name, body: `from ${campusHint} liked your profile` };
        }
        return { lead: name, body: "liked your profile" };
      }
      if (typeof n.metadata?.teaser === "string" && n.metadata.teaser.trim()) {
        return {
          lead: null,
          body: n.metadata.teaser.trim(),
        };
      }
      if (aggregatedLikeCount > 1) {
        return {
          lead: "Someone",
          body: `and ${aggregatedLikeCount - 1} others liked your profile. Tap to see who.`,
        };
      }
      if (campusHint) {
        return { lead: "Someone", body: `from ${campusHint} liked your profile` };
      }
      return { lead: "Someone", body: "liked your profile" };
    case "liked_you":
      return { lead: name, body: "liked your profile ❤️" };
    case "post_like":
      return { lead: name, body: "liked your post 👍" };
    case "story_liked":
      return { lead: name, body: "liked your status ✨" };
    case "started_following":
      return { lead: name, body: "started following you 👋" };
    case "post_comment":
      return { lead: name, body: preview ? `commented: ${preview}` : "commented on your post" };
    case "comment_like":
      return { lead: name, body: "liked your comment" };
    case "missed_call":
      return { lead: name, body: "missed call" };
    default:
      return {
        lead: name !== "Someone" ? name : null,
        body: name !== "Someone" ? "sent a notification" : "New notification",
      };
  }
}

type IconName =
  | "favorite"
  | "favorite-border"
  | "visibility"
  | "auto-stories"
  | "chat-bubble-outline"
  | "emoji-emotions"
  | "mark-chat-unread"
  | "person-add";

function notifIcon(item: AppNotification): IconName {
  const payload = item.notification_payload || {};
  if (item.notification_type === "profile_like") {
    return payload.isPremiumViewable ? "favorite-border" : "visibility";
  }

  switch (item.notification_type) {
    case "new_match":
      return "favorite";
    case "message":
      return "chat-bubble-outline";
    case "message_reaction":
      return "emoji-emotions";
    case "message_request":
      return "mark-chat-unread";
    case "post_like":
      return "favorite";
    case "liked_you":
      return "favorite-border";
    case "profile_visit":
      return "visibility";
    case "story_liked":
      return "auto-stories";
    case "started_following":
      return "person-add";
    default:
      return "favorite-border";
  }
}

function notifIconColor(item: AppNotification): string {
  const payload = item.notification_payload || {};
  if (item.notification_type === "profile_like") {
    return payload.isPremiumViewable ? "#8A57C2" : "#7046B0";
  }

  switch (item.notification_type) {
    case "new_match":
      return COLORS.matchColor;
    case "message":
      return "#7A4F9D";
    case "message_reaction":
      return "#8A57C2";
    case "message_request":
      return "#4760D8";
    case "post_like":
      return COLORS.likeColor;
    case "liked_you":
      return COLORS.likeColor;
    case "profile_visit":
      return COLORS.visitColor;
    case "story_liked":
      return "#D15BFB";
    case "started_following":
      return "#0BCB1F";
    default:
      return COLORS.likeColor;
  }
}

function notifMessagePartsModern(n: AppNotification): NotificationMessageParts {
  const name = n.actor_name?.trim() || "Someone";
  const payload = n.notification_payload || {};
  const preview =
    typeof payload.preview === "string" && payload.preview.trim()
      ? payload.preview.trim()
      : "";

  switch (n.notification_type) {
    case "post_comment":
      return {
        lead: name,
        body: preview ? `commented: ${preview}` : "commented on your post",
      };
    case "comment_like":
      return {
        lead: name,
        body: "liked your comment",
      };
    default:
      return notifMessageParts(n);
  }
}

function notifIconModern(
  item: AppNotification
): keyof typeof MaterialIcons.glyphMap {
  switch (item.notification_type) {
    case "post_comment":
      return "chat-bubble-outline";
    case "comment_like":
      return "thumb-up-alt";
    default:
      return notifIcon(item);
  }
}

function notifIconColorModern(item: AppNotification): string {
  switch (item.notification_type) {
    case "post_comment":
      return AppPalette.brand.accentPurple;
    case "comment_like":
      return AppPalette.brand.primary;
    default:
      return notifIconColor(item);
  }
}

function LockedProfileVisitAvatar({
  firstName,
}: {
  firstName: string;
}) {
  const initial = firstName.trim().charAt(0).toUpperCase() || "?";

  return (
    <View style={styles.teaserAvatarShell}>
      <LinearGradient
        colors={[AppPalette.brand.accentPurple, AppPalette.brand.primarySoft]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.teaserAvatarGradient}
      />
      <Text style={styles.teaserAvatarInitial}>{initial}</Text>
      <View style={styles.teaserAvatarBlur} />
    </View>
  );
}

const NotificationRow = React.memo(function NotificationRow({
  item,
  onPress,
  onOpenActions,
}: {
  item: AppNotification;
  onPress: (item: AppNotification) => void;
  onOpenActions: (item: AppNotification) => void;
}) {
  const lockedProfileVisit = isLockedProfileVisit(item);
  const profileVisitTeaser = getProfileVisitTeaser(item);
  const message = notifMessagePartsModern(item);

  return (
    <Pressable
      style={({ pressed }) => [
        styles.notifRow,
        !item.is_read && styles.notifRowUnread,
        pressed && styles.notifRowPressed,
      ]}
      onPress={() => onPress(item)}
    >
      <View style={styles.avatarWrap}>
        {lockedProfileVisit ? (
          <LockedProfileVisitAvatar firstName={profileVisitTeaser.firstName} />
        ) : item.actor_avatar || item.actor_name ? (
          <AppAvatar
            uri={item.actor_avatar}
            name={item.actor_name}
            size={50}
            imageStyle={styles.avatar}
            fallbackStyle={styles.avatarPlaceholder}
            initialsStyle={styles.avatarInitial}
            logKey={`notification:${item.id}`}
          />
        ) : (
          <View style={[styles.avatar, styles.avatarPlaceholder]}>
            <MaterialIcons
              name={notifIconModern(item)}
              size={22}
              color={notifIconColorModern(item)}
            />
          </View>
        )}
        <View
          style={[
            styles.notifTypeBadge,
            { backgroundColor: notifIconColorModern(item) },
          ]}
        >
          <MaterialIcons name={notifIconModern(item)} size={10} color="#FFFFFF" />
        </View>
      </View>

      <View style={styles.notifContent}>
        <Text style={styles.notifText} numberOfLines={2}>
          {message.lead ? (
            <Text style={styles.notifLead}>
              {message.lead}
            </Text>
          ) : null}
          <Text style={styles.notifBody}>
            {message.lead ? ` ${message.body}` : message.body}
          </Text>
        </Text>
        <View style={styles.hintRow}>
          {(item.notification_payload?.likerCampus || item.actor_campus) &&
          item.notification_type === "profile_like" ? (
            <View style={styles.campusHintPill}>
              <MaterialIcons name="school" size={11} color={AppPalette.brand.accentPurple} />
              <Text style={styles.campusHintText}>
                {item.notification_payload?.likerCampus || item.actor_campus}
              </Text>
            </View>
          ) : null}
          {lockedProfileVisit && profileVisitTeaser.campus ? (
            <View style={styles.campusHintPill}>
              <MaterialIcons name="school" size={11} color={AppPalette.brand.accentPurple} />
              <Text style={styles.campusHintText}>
                {profileVisitTeaser.campus}
              </Text>
            </View>
          ) : null}
          {lockedProfileVisit ? (
            <View style={styles.premiumHintPill}>
              <MaterialIcons
                name="workspace-premium"
                size={12}
                color={AppPalette.brand.accentPurple}
              />
              <Text style={styles.premiumHintText}>Tap to reveal</Text>
            </View>
          ) : null}
          <View style={styles.timeMetaWrap}>
            {!item.is_read ? <View style={styles.unreadDot} /> : null}
            <Text style={[styles.notifTime, !item.is_read && styles.notifTimeUnread]}>
              {formatNotifTime(item.created_at)}
            </Text>
          </View>
        </View>
      </View>

      <Pressable
        onPress={() => onOpenActions(item)}
        hitSlop={8}
        style={({ pressed }) => [styles.moreActionBtn, pressed && styles.moreActionBtnPressed]}
      >
        <MaterialIcons name="more-vert" size={18} color={COLORS.lightText} />
      </Pressable>
    </Pressable>
  );
});

export default function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const authUserId = useAuthStore((state) => state.authUserId);
  const queryClient = useQueryClient();
  const notifications = useNotificationBadgeStore((state) => state.notifications);
  const unreadCount = useNotificationBadgeStore((state) => state.unreadCount);
  const refreshNotificationUnread = useNotificationBadgeStore(
    (state) => state.refreshUnread
  );
  const setUnreadCount = useNotificationBadgeStore((state) => state.setUnreadCount);
  const setNotifications = useNotificationBadgeStore((state) => state.setNotifications);
  const [initializing, setInitializing] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showClearAllConfirm, setShowClearAllConfirm] = useState(false);
  const [actionTarget, setActionTarget] = useState<AppNotification | null>(null);
  const [profileVisitPaywallTarget, setProfileVisitPaywallTarget] =
    useState<AppNotification | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const fadeAnim = React.useRef(new Animated.Value(0)).current;
  const markAllRead = useNotificationBadgeStore((state) => state.markAllRead);
  const feedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markReadMutation = useMarkNotificationsReadMutation(authUserId);
  const deleteMutation = useDeleteNotificationMutation(authUserId);
  const clearAllMutation = useClearAllNotificationsMutation(authUserId);
  const markNotificationsReadRef = useRef(markReadMutation.mutateAsync);
  const profileVisitPaywallCopy = useMemo(
    () => pickProfileViewPaywallCopy(profileVisitPaywallTarget?.id),
    [profileVisitPaywallTarget?.id]
  );
  const profileVisitPaywallTeaser = useMemo(
    () =>
      profileVisitPaywallTarget
        ? getProfileVisitTeaser(profileVisitPaywallTarget)
        : null,
    [profileVisitPaywallTarget]
  );
  const orderedNotifications = useMemo(
    () => sortNotificationsNewestFirst(notifications),
    [notifications]
  );

  useEffect(() => {
    markNotificationsReadRef.current = markReadMutation.mutateAsync;
  }, [markReadMutation.mutateAsync]);

  const showFeedback = useCallback((message: string) => {
    if (feedbackTimeoutRef.current) {
      clearTimeout(feedbackTimeoutRef.current);
    }
    setFeedbackMessage(message);
    feedbackTimeoutRef.current = setTimeout(() => {
      setFeedbackMessage(null);
      feedbackTimeoutRef.current = null;
    }, 2200);
  }, []);

  useEffect(() => {
    let active = true;

    const run = async () => {
      if (!authUserId) {
        if (active) {
          setInitializing(false);
        }
        return;
      }

      setInitializing(true);

      try {
        fadeAnim.setValue(0);
        await refreshNotificationUnread(authUserId);
        if (!active) return;

        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 280,
          useNativeDriver: true,
        }).start();

        const latestState = useNotificationBadgeStore.getState();
        const hasUnread =
          latestState.unreadCount > 0 ||
          latestState.notifications.some((item) => !item.is_read);

        if (hasUnread) {
          await markNotificationsReadRef.current();
          if (!active) return;
          await refreshNotificationUnread(authUserId);
          if (!active) return;
        }

        setUnreadCount(0);
      } catch (error) {
        if (__DEV__) {
          console.log("[notifications-screen] initial sync failed", {
            userId: authUserId,
            error,
          });
        }
      } finally {
        if (active) {
          setInitializing(false);
        }
      }
    };

    void run();

    return () => {
      active = false;
    };
  }, [authUserId, fadeAnim, refreshNotificationUnread, setUnreadCount]);

  useEffect(() => {
    return () => {
      if (feedbackTimeoutRef.current) {
        clearTimeout(feedbackTimeoutRef.current);
        feedbackTimeoutRef.current = null;
      }
    };
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      if (authUserId) {
        await refreshNotificationUnread(authUserId);
      }

      const latestState = useNotificationBadgeStore.getState();
      const hasUnread =
        latestState.unreadCount > 0 ||
        latestState.notifications.some((item) => !item.is_read);

      if (hasUnread) {
        await markNotificationsReadRef.current();
        if (authUserId) {
          await refreshNotificationUnread(authUserId);
        }
      }
    } catch (error) {
      if (__DEV__) {
        console.log("[notifications-screen] pull-to-refresh failed", {
          userId: authUserId,
          error,
        });
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleDeleteNotification = useCallback(async (notifId: string) => {
    const target = notifications.find((n) => n.id === notifId);
    const wasUnread = target ? !target.is_read : false;
    const prevNotifications = notifications;
    const prevUnreadCount = unreadCount;

    const nextNotifications = notifications.filter((n) => n.id !== notifId);
    setNotifications(nextNotifications, authUserId);
    const nextUnread = wasUnread ? Math.max(0, unreadCount - 1) : unreadCount;
    setUnreadCount(nextUnread);

    try {
      await deleteMutation.mutateAsync(notifId);
    } catch (error) {
      setNotifications(prevNotifications, authUserId);
      setUnreadCount(prevUnreadCount);
      if (__DEV__) {
        console.log("[notifications-screen] delete failed", {
          userId: authUserId,
          notificationId: notifId,
          error,
        });
      }
      showFeedback("Couldn\'t delete notification");
      if (authUserId) {
        void queryClient.invalidateQueries({ queryKey: ["notifications", authUserId] });
      }
    }
  }, [authUserId, deleteMutation, notifications, queryClient, setNotifications, setUnreadCount, showFeedback, unreadCount]);

  const handleClearAll = useCallback(async () => {
    if (clearAllMutation.isPending) {
      return;
    }

    const snapshot = notifications;
    const unreadSnapshot = unreadCount;
    setNotifications([], authUserId);
    setUnreadCount(0);
    markAllRead();
    try {
      await clearAllMutation.mutateAsync();
      if (authUserId) {
        queryClient.setQueryData(["notifications", authUserId], {
          results: [],
          unread_count: 0,
        });
        await queryClient.invalidateQueries({ queryKey: ["notifications", authUserId] });
        await refreshNotificationUnread(authUserId);
      }
      setShowClearAllConfirm(false);
      showFeedback("Notifications cleared");
    } catch (error) {
      setNotifications(snapshot, authUserId);
      setUnreadCount(unreadSnapshot);
      if (__DEV__) {
        console.log("[notifications-screen] clear all failed", {
          userId: authUserId,
          error,
        });
      }
      showFeedback("Something went wrong. Try again.");
      if (authUserId) {
        void queryClient.invalidateQueries({ queryKey: ["notifications", authUserId] });
      }
    }
  }, [authUserId, clearAllMutation, markAllRead, notifications, queryClient, refreshNotificationUnread, setNotifications, setUnreadCount, showFeedback, unreadCount]);

  const handleNotifPress = useCallback((n: AppNotification) => {
    if (n.notification_type === "new_match") {
      const matchId =
        n.notification_payload?.matchId ||
        (typeof n.metadata?.match_id === "string" ? n.metadata.match_id : "");
      if (matchId) {
        router.push(`/chat-thread/${encodeURIComponent(String(matchId))}` as any);
        return;
      }
      router.push("/(tabs)/chat" as any);
      return;
    }

    if (n.notification_type === "message") {
      const matchId =
        n.notification_payload?.matchId ||
        (typeof n.metadata?.match_id === "string" ? n.metadata.match_id : "");
      if (matchId) {
        router.push(`/chat-thread/${encodeURIComponent(String(matchId))}` as any);
        return;
      }
      router.push("/(tabs)/chat" as any);
      return;
    }

    if (n.notification_type === "message_reaction") {
      const matchId =
        n.notification_payload?.matchId ||
        (typeof n.metadata?.match_id === "string" ? n.metadata.match_id : "");
      const messageId =
        n.notification_payload?.messageId ||
        (typeof n.metadata?.message_id === "string" ? n.metadata.message_id : "");
      if (matchId) {
        const messageQuery = messageId
          ? `?messageId=${encodeURIComponent(String(messageId))}`
          : "";
        router.push(`/chat-thread/${encodeURIComponent(String(matchId))}${messageQuery}` as any);
        return;
      }
      router.push("/(tabs)/chat" as any);
      return;
    }

    if (n.notification_type === "message_request") {
      router.push("/chat/requests" as any);
      return;
    }

    if (
      n.notification_type === "post_like" ||
      n.notification_type === "post_comment" ||
      n.notification_type === "comment_like"
    ) {
      const payload = n.notification_payload || {};
      const postId =
        payload.postId ||
        (typeof n.metadata?.post_id === "string" ? n.metadata.post_id : "");
      const commentId =
        payload.commentId ||
        (typeof n.metadata?.comment_id === "string" ? n.metadata.comment_id : "");

      router.push({
        pathname: "/(tabs)/home",
        params: {
          focusPostId: postId || undefined,
          focusCommentId: commentId || undefined,
          openComments:
            n.notification_type === "post_comment" ||
            n.notification_type === "comment_like"
              ? "1"
              : undefined,
        },
      } as any);
      return;
    }

    if (n.notification_type === "profile_like" || n.notification_type === "liked_you") {
      const payload = n.notification_payload || {};
      if (payload.isPremiumViewable) {
        router.push("/likes" as any);
        return;
      }
      router.push("/premium" as any);
      return;
    }

    if (n.notification_type === "story_liked") {
      const payload = n.notification_payload || {};
      const statusId =
        payload.statusId ||
        n.status_id ||
        (typeof n.metadata?.story_id === "string" ? (n.metadata.story_id as string) : "");
      const statusOwnerId =
        payload.statusOwnerId ||
        n.status_owner_id ||
        (typeof n.metadata?.status_owner_id === "string"
          ? (n.metadata.status_owner_id as string)
          : n.actor_id || "");

      if (statusId) {
        router.push({
          pathname: "/stories/[storyId]",
          params: {
            storyId: statusId,
            statusOwnerId,
          },
        } as any);
        return;
      }
    }

    if (n.notification_type === "profile_visit") {
      const payload = n.notification_payload || {};
      const viewerUserId =
        payload.viewerUserId ||
        (typeof n.actor_id === "string" && n.actor_id.trim() ? n.actor_id : "");

      if (payload.isPremiumViewable && viewerUserId) {
        void preloadProfileTimelinePosts(viewerUserId, 1, 8, "posts");
        router.push({
          pathname: "/profile/[userId]",
          params: { userId: viewerUserId },
        } as any);
        return;
      }

      setProfileVisitPaywallTarget(n);
      return;
    }

    if (n.actor_id) {
      void preloadProfileTimelinePosts(String(n.actor_id), 1, 8, "posts");
      router.push({
        pathname: "/profile/[userId]",
        params: { userId: n.actor_id },
      } as any);
    }
  }, []);

  const onOpenRowActions = useCallback((item: AppNotification) => {
    if (item.id === "profile_like_aggregate") {
      showFeedback("This summary notification cannot be deleted individually");
      return;
    }
    setActionTarget(item);
  }, [showFeedback]);

  const renderItem = useCallback(({ item }: { item: AppNotification }) => (
    <NotificationRow
      item={item}
      onPress={handleNotifPress}
      onOpenActions={onOpenRowActions}
    />
  ), [handleNotifPress, onOpenRowActions]);

    const extraData = useMemo(() => ({
      unreadCount,
    }), [unreadCount]);

  const listEmptyComponent = useMemo(
    () => (
      <View style={styles.empty}>
        <View style={styles.emptyCard}>
          <View style={styles.emptyIconBubble}>
            <MaterialIcons
              name="notifications-none"
              size={34}
              color={COLORS.lightText}
            />
          </View>
          <Text style={styles.emptyTitle}>No notifications yet</Text>
          <Text style={styles.emptyText}>
            When people like, match, message, or check out your profile, they will show up here.
          </Text>
        </View>
      </View>
    ),
    []
  );

  return (
    <AuroraBackground variant="romantic">
      <View style={styles.container}>
        {/* Header */}
        <View style={[styles.header, { marginTop: Math.max(insets.top + 8, 12) }]}>
          <Pressable
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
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
            <MaterialIcons name="arrow-back" size={20} color={COLORS.text} />
          </Pressable>
          <Text style={styles.headerTitle}>Notifications</Text>
          {orderedNotifications.length > 0 ? (
            <Pressable
              style={({ pressed }) => [
                styles.clearAllBtn,
                clearAllMutation.isPending && styles.clearAllBtnDisabled,
                pressed && styles.pressed,
              ]}
              onPress={() => setShowClearAllConfirm(true)}
              disabled={clearAllMutation.isPending}
              accessibilityRole="button"
              accessibilityLabel="Clear all notifications"
            >
              <Text style={styles.clearAllText}>
                {clearAllMutation.isPending ? "Clearing..." : "Clear all"}
              </Text>
            </Pressable>
          ) : unreadCount > 0 ? (
            <View style={styles.unreadBadge}>
              <Text style={styles.unreadBadgeText}>{unreadCount > 99 ? "99+" : unreadCount}</Text>
            </View>
          ) : (
            <View style={styles.backButton} />
          )}
        </View>

        {initializing && orderedNotifications.length === 0 ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={COLORS.primary} />
          </View>
        ) : (
          <Animated.View style={[styles.listWrap, { opacity: fadeAnim }]}>
            <FlatList
              data={orderedNotifications}
              keyExtractor={(item) => item.id}
              renderItem={renderItem}
               extraData={extraData}
              contentContainerStyle={styles.listContent}
              initialNumToRender={10}
              maxToRenderPerBatch={12}
              windowSize={7}
              removeClippedSubviews
              showsVerticalScrollIndicator={false}
               scrollEventThrottle={16}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={COLORS.primary}
                />
              }
              ListEmptyComponent={listEmptyComponent}
            />
          </Animated.View>
        )}

        {feedbackMessage ? (
          <View pointerEvents="none" style={styles.feedbackWrap}>
            <View style={styles.feedbackCard}>
              <Text style={styles.feedbackText}>{feedbackMessage}</Text>
            </View>
          </View>
        ) : null}

        <ConfirmDeleteModal
          visible={showClearAllConfirm}
          title="Clear all notifications?"
          message="This will remove all notifications from this list."
          confirmLabel="Clear All"
          cancelLabel="Cancel"
          isLoading={clearAllMutation.isPending}
          onConfirm={() => {
            void handleClearAll();
          }}
          onCancel={() => {
            if (!clearAllMutation.isPending) {
              setShowClearAllConfirm(false);
            }
          }}
        />

        <ProfileViewPremiumModal
          visible={profileVisitPaywallTarget !== null}
          title={profileVisitPaywallCopy.title}
          subtitle={profileVisitPaywallCopy.subtitle}
          supportLine={profileVisitPaywallCopy.supportLine}
          viewerFirstName={profileVisitPaywallTeaser?.firstName}
          viewerCampus={profileVisitPaywallTeaser?.campus}
          teaserLine={profileVisitPaywallTeaser?.line}
          onClose={() => setProfileVisitPaywallTarget(null)}
          onUpgrade={() => {
            setProfileVisitPaywallTarget(null);
            router.push("/premium" as any);
          }}
        />

        <DestructiveActionSheet
          visible={actionTarget !== null}
          title="Notification"
          options={[
            {
              label: "Delete notification",
              icon: "delete-outline",
              role: "destructive",
              onPress: () => {
                const target = actionTarget;
                setActionTarget(null);
                if (target) {
                  void handleDeleteNotification(target.id);
                }
              },
            },
            {
              label: "Cancel",
              icon: "close",
              role: "cancel",
              onPress: () => setActionTarget(null),
            },
          ]}
          onDismiss={() => setActionTarget(null)}
        />
      </View>
    </AuroraBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME_BG,
  },
  header: {
    marginHorizontal: 14,
    borderRadius: LAYERED_CARD_RADIUS,
    // Render header directly on background (no glass card)
    borderWidth: 0,
    borderColor: "transparent",
    backgroundColor: "transparent",
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    // no shadow for flat look
  },
  backButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
    zIndex: 2,
    elevation: 2,
  },
  headerTitle: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: "700",
  },
  unreadBadge: {
    minWidth: 28,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 7,
  },
  unreadBadgeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  clearAllBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: AppPalette.background.surfaceSolid,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.06)",
  },
  clearAllBtnDisabled: {
    opacity: 0.72,
  },
  pressed: {
    opacity: 0.74,
  },
  clearAllText: {
    color: "#9A3A83",
    fontSize: 13,
    fontWeight: "700",
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  listWrap: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 32,
    backgroundColor: THEME_BG,
  },
  notifRow: {
    paddingHorizontal: 12,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    borderRadius: LAYERED_CARD_RADIUS,
    // flatten notification rows so text sits on background
    borderWidth: 0,
    borderColor: "transparent",
    backgroundColor: "transparent",
    marginBottom: 6,
  },
  notifRowUnread: {
    // keep subtle emphasis for unread but remain flat
    backgroundColor: "transparent",
  },
  notifRowPressed: {
    opacity: 0.92,
  },
  avatarWrap: {
    position: "relative",
    marginTop: 2,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  avatarPlaceholder: {
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: {
    color: "#5A2A63",
    fontSize: 15,
    fontWeight: "800",
  },
  teaserAvatarShell: {
    width: 46,
    height: 46,
    borderRadius: 23,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0,
    borderColor: "transparent",
  },
  teaserAvatarGradient: {
    ...StyleSheet.absoluteFillObject,
  },
  teaserAvatarInitial: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "800",
  },
  teaserAvatarBlur: {
    ...StyleSheet.absoluteFillObject,
  },
  notifTypeBadge: {
    position: "absolute",
    bottom: -1,
    right: -1,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0,
    borderColor: "transparent",
  },
  notifContent: {
    flex: 1,
    gap: 6,
    paddingTop: 1,
  },
  hintRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  timeMetaWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  moreActionBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  moreActionBtnPressed: {
    backgroundColor: "rgba(123,79,192,0.08)",
  },
  notifText: {
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 20,
  },
  notifLead: {
    color: COLORS.text,
    fontWeight: "700",
  },
  notifBody: {
    color: COLORS.text,
    fontWeight: "400",
  },
  notifTime: {
    color: COLORS.lightText,
    fontSize: 12,
  },
  notifTimeUnread: {
    color: "#8A57C2",
    fontWeight: "600",
  },
  unreadDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#8B5CF6",
  },
  campusHintPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    backgroundColor: "rgba(240,232,248,0.72)",
    borderWidth: 1,
    borderColor: "rgba(168,127,206,0.22)",
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  campusHintText: {
    color: "#6A4191",
    fontSize: 11,
    fontWeight: "600",
  },
  premiumHintPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    backgroundColor: "rgba(251,244,255,0.82)",
    borderWidth: 1,
    borderColor: "rgba(196,155,226,0.28)",
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  premiumHintText: {
    color: "#8C54AF",
    fontSize: 11,
    fontWeight: "600",
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 56,
    paddingHorizontal: 20,
  },
  emptyCard: {
    width: "100%",
    borderRadius: LAYERED_CARD_RADIUS,
    borderWidth: 0,
    borderColor: "transparent",
    backgroundColor: "transparent",
    paddingHorizontal: 12,
    paddingVertical: 18,
    alignItems: "center",
    gap: 8,
  },
  emptyIconBubble: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
    borderWidth: 0,
    borderColor: "transparent",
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
    lineHeight: 20,
  },
  feedbackWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 18,
    alignItems: "center",
  },
  feedbackCard: {
    borderRadius: LAYERED_CARD_RADIUS,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: "transparent",
    borderWidth: 0,
    borderColor: "transparent",
  },
  feedbackText: {
    color: "#5D4274",
    fontSize: 13,
    fontWeight: "600",
  },
});
