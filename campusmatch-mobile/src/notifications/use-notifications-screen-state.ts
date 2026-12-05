import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Animated } from "react-native";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";

import { useAuthStore } from "@/src/api/store/authStore";
import { preloadProfileTimelinePosts } from "@/src/api/posts";
import type { AppNotification } from "@/src/api/notifications";
import { useNotificationBadgeStore } from "@/src/notifications/notification-badge-store";
import {
  useClearAllNotificationsMutation,
  useDeleteNotificationMutation,
  useMarkNotificationsReadMutation,
} from "@/src/notifications/use-notifications-query";
import { goBackOrFallback } from "@/src/navigation/go-back";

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

function toNotificationTimestamp(item: AppNotification): number {
  const parsed = Date.parse(item.created_at || "");
  return Number.isFinite(parsed) ? parsed : 0;
}

function sortNotificationsNewestFirst(
  notifications: AppNotification[]
): AppNotification[] {
  return [...notifications].sort((left, right) => {
    const timeDiff =
      toNotificationTimestamp(right) - toNotificationTimestamp(left);
    if (timeDiff !== 0) return timeDiff;
    return String(right.id).localeCompare(String(left.id));
  });
}

type UseNotificationsScreenStateResult = {
  notifications: AppNotification[];
  unreadCount: number;
  orderedNotifications: AppNotification[];
  initializing: boolean;
  refreshing: boolean;
  showClearAllConfirm: boolean;
  setShowClearAllConfirm: Dispatch<SetStateAction<boolean>>;
  actionTarget: AppNotification | null;
  setActionTarget: Dispatch<SetStateAction<AppNotification | null>>;
  profileVisitPaywallTarget: AppNotification | null;
  setProfileVisitPaywallTarget: Dispatch<SetStateAction<AppNotification | null>>;
  feedbackMessage: string | null;
  fadeAnim: Animated.Value;
  clearAllPending: boolean;
  profileVisitPaywallCopy: ReturnType<typeof pickProfileViewPaywallCopy>;
  profileVisitPaywallTeaser: ReturnType<typeof getProfileVisitTeaser> | null;
  handleRefresh: () => Promise<void>;
  handleDeleteNotification: (notifId: string) => Promise<void>;
  handleClearAll: () => Promise<void>;
  handleNotifPress: (n: AppNotification) => void;
  onOpenRowActions: (item: AppNotification) => void;
  onBack: () => void;
};

export function useNotificationsScreenState(): UseNotificationsScreenStateResult {
  const authUserId = useAuthStore((state) => state.authUserId);
  const queryClient = useQueryClient();
  const notifications = useNotificationBadgeStore((state) => state.notifications);
  const unreadCount = useNotificationBadgeStore((state) => state.unreadCount);
  const refreshNotificationUnread = useNotificationBadgeStore((state) => state.refreshUnread);
  const setUnreadCount = useNotificationBadgeStore((state) => state.setUnreadCount);
  const setNotifications = useNotificationBadgeStore((state) => state.setNotifications);
  const markAllRead = useNotificationBadgeStore((state) => state.markAllRead);

  const [initializing, setInitializing] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showClearAllConfirm, setShowClearAllConfirm] = useState(false);
  const [actionTarget, setActionTarget] = useState<AppNotification | null>(null);
  const [profileVisitPaywallTarget, setProfileVisitPaywallTarget] =
    useState<AppNotification | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const fadeAnim = useRef(new Animated.Value(0)).current;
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
      profileVisitPaywallTarget ? getProfileVisitTeaser(profileVisitPaywallTarget) : null,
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

  const handleRefresh = useCallback(async () => {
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
  }, [authUserId, refreshNotificationUnread]);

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

  const onBack = useCallback(() => {
    goBackOrFallback({
      signedInFallback: "/(tabs)/home",
      signedOutFallback: "/login",
    });
  }, []);

  return {
    notifications,
    unreadCount,
    orderedNotifications,
    initializing,
    refreshing,
    showClearAllConfirm,
    setShowClearAllConfirm,
    actionTarget,
    setActionTarget,
    profileVisitPaywallTarget,
    setProfileVisitPaywallTarget,
    feedbackMessage,
    fadeAnim,
    clearAllPending: clearAllMutation.isPending,
    profileVisitPaywallCopy,
    profileVisitPaywallTeaser,
    handleRefresh,
    handleDeleteNotification,
    handleClearAll,
    handleNotifPress,
    onOpenRowActions,
    onBack,
  };
}
