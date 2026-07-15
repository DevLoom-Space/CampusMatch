import { create } from "zustand";
import type { AppNotification } from "@/src/api/notifications";
import { getNotifications } from "@/src/api/notifications";
import { useAuthStore } from "@/src/api/store/authStore";

const NOTIFICATION_REFRESH_MIN_INTERVAL_MS = 10000;

let notificationRefreshInFlight:
  | {
      userId: string;
      promise: Promise<void>;
    }
  | null = null;

type NotificationBadgeState = {
  notifications: AppNotification[];
  unreadCount: number;
  lastFetchedUserId: string | null;
  lastSyncedAt: number | null;
  loading: boolean;
  setNotifications: (notifications: AppNotification[], userId?: string | null) => void;
  setUnreadCount: (count: number) => void;
  resetNotifications: (payload: {
    notifications: AppNotification[];
    unreadCount: number;
    userId: string;
  }) => void;
  clearNotificationState: () => void;
  setLoading: (loading: boolean) => void;
  incrementUnread: (by?: number) => void;
  clearUnread: () => void;
  refreshUnread: (userId?: string | null) => Promise<void>;
  markAllRead: () => void;
};

function areNotificationsShallowEqual(
  a: AppNotification[],
  b: AppNotification[]
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;

  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];

    if (
      left.id !== right.id ||
      left.notification_type !== right.notification_type ||
      left.is_read !== right.is_read ||
      left.created_at !== right.created_at ||
      left.actor_id !== right.actor_id ||
      left.actor_name !== right.actor_name ||
      left.actor_avatar !== right.actor_avatar ||
      left.actor_campus !== right.actor_campus ||
      left.status_id !== right.status_id ||
      left.status_owner_id !== right.status_owner_id ||
      left.liker_user_id !== right.liker_user_id ||
      JSON.stringify(left.metadata ?? null) !== JSON.stringify(right.metadata ?? null) ||
      JSON.stringify(left.notification_payload ?? null) !==
        JSON.stringify(right.notification_payload ?? null)
    ) {
      return false;
    }
  }

  return true;
}

function toNotificationTimestamp(item: AppNotification): number {
  const parsed = Date.parse(item.created_at || "");
  return Number.isFinite(parsed) ? parsed : 0;
}

function sortNotificationsByCreatedAtDesc(
  notifications: AppNotification[]
): AppNotification[] {
  return [...notifications].sort((left, right) => {
    const timeDiff = toNotificationTimestamp(right) - toNotificationTimestamp(left);
    if (timeDiff !== 0) return timeDiff;
    return String(right.id).localeCompare(String(left.id));
  });
}

export const useNotificationBadgeStore = create<NotificationBadgeState>((set, get) => ({
  notifications: [],
  unreadCount: 0,
  lastFetchedUserId: null,
  lastSyncedAt: null,
  loading: false,

  setNotifications: (notifications, userId = null) => {
    const state = get();
    const nextUserId = userId ?? state.lastFetchedUserId;
    const orderedNotifications = sortNotificationsByCreatedAtDesc(notifications);

    if (
      areNotificationsShallowEqual(state.notifications, orderedNotifications) &&
      state.lastFetchedUserId === nextUserId
    ) {
      return;
    }

    set({
      notifications: orderedNotifications,
      lastFetchedUserId: nextUserId,
      lastSyncedAt: Date.now(),
    });
  },

  setUnreadCount: (count) => {
    const nextCount = Math.max(0, count);
    if (get().unreadCount === nextCount) return;
    set({ unreadCount: nextCount });
  },

  resetNotifications: ({ notifications, unreadCount, userId }) => {
    const state = get();
    const nextUnread = Math.max(0, unreadCount);
    const orderedNotifications = sortNotificationsByCreatedAtDesc(notifications);

    if (
      areNotificationsShallowEqual(state.notifications, orderedNotifications) &&
      state.unreadCount === nextUnread &&
      state.lastFetchedUserId === userId &&
      state.loading === false
    ) {
      return;
    }

    set({
      notifications: orderedNotifications,
      unreadCount: nextUnread,
      lastFetchedUserId: userId,
      lastSyncedAt: Date.now(),
      loading: false,
    });
  },

  clearNotificationState: () => {
    const state = get();

    notificationRefreshInFlight = null;

    if (
      state.notifications.length === 0 &&
      state.unreadCount === 0 &&
      state.lastFetchedUserId === null &&
      state.loading === false
    ) {
      return;
    }

    set({
      notifications: [],
      unreadCount: 0,
      lastFetchedUserId: null,
      lastSyncedAt: null,
      loading: false,
    });
  },

  setLoading: (loading) => {
    if (get().loading === loading) return;
    set({ loading });
  },

  incrementUnread: (by = 1) => {
    set((state) => ({
      unreadCount: Math.max(0, state.unreadCount + by),
    }));
  },

  clearUnread: () => {
    if (get().unreadCount === 0) return;
    set({ unreadCount: 0 });
  },

  refreshUnread: async (userId = null) => {
    const requestUserId =
      userId ?? useAuthStore.getState().authUserId ?? get().lastFetchedUserId;

    if (!requestUserId) return;

    const state = get();
    if (
      state.lastFetchedUserId === requestUserId &&
      state.lastSyncedAt &&
      Date.now() - state.lastSyncedAt < NOTIFICATION_REFRESH_MIN_INTERVAL_MS
    ) {
      return;
    }

    if (notificationRefreshInFlight?.userId === requestUserId) {
      return notificationRefreshInFlight.promise;
    }

    set((state) => ({
      ...state,
      loading: true,
    }));

    const refreshPromise = (async () => {
      try {
        const response = await getNotifications();
        const activeUserId = useAuthStore.getState().authUserId;

        if (activeUserId !== requestUserId) {
          set((state) => ({
            ...state,
            loading: false,
          }));
          return;
        }

        const notifications = response?.results ?? [];
        const orderedNotifications = sortNotificationsByCreatedAtDesc(notifications);
        const unreadCount = Math.max(0, response?.unread_count ?? 0);

        set((state) => {
          const sameNotifications = areNotificationsShallowEqual(
            state.notifications,
            orderedNotifications
          );

          if (
            sameNotifications &&
            state.unreadCount === unreadCount &&
            state.lastFetchedUserId === requestUserId &&
            state.loading === false
          ) {
            return state;
          }

          return {
            notifications: orderedNotifications,
            unreadCount,
            lastFetchedUserId: requestUserId,
            lastSyncedAt: Date.now(),
            loading: false,
          };
        });
      } catch (error) {
        if (__DEV__) {
          console.warn("[notifications] refresh failed", {
            userId: requestUserId,
            error,
          });
        }
        set((state) => ({
          ...state,
          loading: false,
        }));
      }
    })().finally(() => {
      if (notificationRefreshInFlight?.userId === requestUserId) {
        notificationRefreshInFlight = null;
      }
    });

    notificationRefreshInFlight = {
      userId: requestUserId,
      promise: refreshPromise,
    };

    return refreshPromise;
  },

  markAllRead: () => {
    const state = get();

    const hasUnread =
      state.unreadCount > 0 || state.notifications.some((item) => !item.is_read);

    if (!hasUnread) return;

    set({
      unreadCount: 0,
      notifications: state.notifications.map((item) =>
        item.is_read ? item : { ...item, is_read: true }
      ),
    });
  },
}));
