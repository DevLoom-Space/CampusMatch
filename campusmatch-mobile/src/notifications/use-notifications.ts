/**
 * Hook for managing notification state and API interactions
 */

import { useEffect, useState, useCallback, useRef } from 'react';
import { useNotificationsWebSocket } from './use-notifications-websocket';
import { addNotificationEventListener } from './notification-events';
import { useAuthStore } from '@/src/api/store/authStore';
import { useNotificationBadgeStore } from '@/src/notifications/notification-badge-store';

export interface Notification {
  id: string;
  notification_type: string;
  is_read: boolean;
  created_at: string;
  actor_id?: string;
  actor_name?: string;
  actor_avatar?: string;
  metadata?: Record<string, any>;
  notification_payload?: Record<string, any>;
}

interface NotificationResponse {
  results: Notification[];
  unread_count: number;
}

function upsertNotification(
  source: Notification[],
  incoming: Notification
): Notification[] {
  const existingIndex = source.findIndex((item) => item.id === incoming.id);
  if (existingIndex === -1) {
    return [incoming, ...source];
  }

  const next = [...source];
  next[existingIndex] = {
    ...source[existingIndex],
    ...incoming,
  };
  return next;
}

function countUnread(items: Notification[]): number {
  return items.reduce((count, item) => count + (item.is_read ? 0 : 1), 0);
}

function syncBadgeStore(
  updater: (items: Notification[]) => Notification[],
  explicitUnreadCount?: number
) {
  const activeUserId = useAuthStore.getState().authUserId;
  const store = useNotificationBadgeStore.getState();
  const nextNotifications = updater(store.notifications as Notification[]);

  store.setNotifications(nextNotifications as any, activeUserId);
  store.setUnreadCount(
    explicitUnreadCount ?? countUnread(nextNotifications)
  );
}

export const useNotifications = (apiClient: any) => {
  const accessToken = useAuthStore((state) => state.accessToken);
  const authUserId = useAuthStore((state) => state.authUserId);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { isConnected, markNotificationRead } = useNotificationsWebSocket();
  const isInitialized = useRef(false);
  const previousAuthUserIdRef = useRef<string | null>(null);

  // Fetch notifications from API
  const fetchNotifications = useCallback(async () => {
    if (!apiClient || !hasHydrated || !accessToken) return;
    
    try {
      setIsLoading(true);
      const response = await (apiClient.get as any)(
        '/auth/notifications/'
      ) as { data: NotificationResponse };
      setNotifications(response?.data?.results || []);
      setUnreadCount(response?.data?.unread_count || 0);
      setError(null);
    } catch (err) {
      const status = (err as any)?.response?.status;
      if (status === 401) {
        setNotifications([]);
        setUnreadCount(0);
        setError(null);
        return;
      }
      console.error('Failed to fetch notifications:', err);
      setError(String(err));
    } finally {
      setIsLoading(false);
    }
  }, [apiClient, hasHydrated, accessToken]);

  // Fetch unread count badge
  const fetchUnreadCount = useCallback(async () => {
    if (!apiClient || !hasHydrated || !accessToken) return;
    
    try {
      const response = await (apiClient.get as any)(
        '/auth/notifications/unread-count/'
      ) as { data: { unread_count: number } };
      setUnreadCount(response?.data?.unread_count || 0);
    } catch (err) {
      const status = (err as any)?.response?.status;
      if (status === 401) {
        setUnreadCount(0);
        return;
      }
      console.error('Failed to fetch unread count:', err);
    }
  }, [apiClient, hasHydrated, accessToken]);

  useEffect(() => {
    if (!hasHydrated) {
      return;
    }

    const previousAuthUserId = previousAuthUserIdRef.current;
    const authChanged =
      previousAuthUserId !== null && previousAuthUserId !== authUserId;

    if (authChanged || (!authUserId && previousAuthUserId !== null)) {
      isInitialized.current = false;
      setNotifications([]);
      setUnreadCount(0);
      setError(null);
    }

    previousAuthUserIdRef.current = authUserId;
  }, [authUserId, hasHydrated]);

  // Mark single notification as read
  const markAsRead = useCallback(
    async (notificationId: string) => {
      if (!apiClient) return;

      try {
        // Optimistic update
        setNotifications((prev) =>
          prev.map((n) =>
            n.id === notificationId ? { ...n, is_read: true } : n
          )
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));

        // Send to API
        await apiClient.post(
          `/auth/notifications/${notificationId}/mark-read/`
        );

        // Also mark via WebSocket if connected
        markNotificationRead(notificationId);
      } catch (err) {
        console.error('Failed to mark notification as read:', err);
        // Refetch on error to sync state
        await fetchNotifications();
      }
    },
    [apiClient, markNotificationRead, fetchNotifications]
  );

  // Mark all notifications as read
  const markAllAsRead = useCallback(async () => {
    if (!apiClient) return;

    try {
      // Optimistic update
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, is_read: true }))
      );
      setUnreadCount(0);

      // Send to API
      await apiClient.post('/auth/notifications/mark-read/');
    } catch (err) {
      console.error('Failed to mark all notifications as read:', err);
      // Refetch on error
      await fetchNotifications();
    }
  }, [apiClient, fetchNotifications]);

  // Delete notification
  const deleteNotification = useCallback(
    async (notificationId: string) => {
      if (!apiClient) return;

      try {
        // Optimistic update
        setNotifications((prev) =>
          prev.filter((n) => n.id !== notificationId)
        );

        // Send to API
        await apiClient.delete(
          `/auth/notifications/${notificationId}/`
        );
      } catch (err) {
        console.error('Failed to delete notification:', err);
        // Refetch on error
        await fetchNotifications();
      }
    },
    [apiClient, fetchNotifications]
  );

  // Delete all notifications
  const deleteAllNotifications = useCallback(async () => {
    if (!apiClient) return;

    try {
      // Optimistic update
      setNotifications([]);
      setUnreadCount(0);

      // Send to API
      await apiClient.delete('/auth/notifications/clear-all/');
    } catch (err) {
      console.error('Failed to delete all notifications:', err);
      // Refetch on error
      await fetchNotifications();
    }
  }, [apiClient, fetchNotifications]);

  // Handle WebSocket notifications
  useEffect(() => {
    const unsubscribe = addNotificationEventListener((event: any) => {
      const { type, data } = event.detail;

      if (type === 'notification') {
        setNotifications((prev) => {
          const next = upsertNotification(prev, data);
          setUnreadCount(countUnread(next));
          return next;
        });
        syncBadgeStore((items) => upsertNotification(items, data));
      } else if (type === 'notification_read') {
        const { notification_id, is_read } = event.detail;
        setNotifications((prev) => {
          const next = prev.map((n) =>
            n.id === notification_id ? { ...n, is_read } : n
          );
          setUnreadCount(countUnread(next));
          return next;
        });
        syncBadgeStore((items) =>
          items.map((n) => (n.id === notification_id ? { ...n, is_read } : n))
        );
      } else if (type === 'notifications_marked_read') {
        const ids = new Set(
          (event.detail.notification_ids || []).map((id: string) => String(id))
        );
        setNotifications((prev) => {
          const next = prev.map((n) =>
            ids.has(String(n.id)) ? { ...n, is_read: true } : n
          );
          setUnreadCount(countUnread(next));
          return next;
        });
        syncBadgeStore((items) =>
          items.map((n) => (ids.has(String(n.id)) ? { ...n, is_read: true } : n))
        );
      } else if (type === 'notification_deleted') {
        const deletedId = String(event.detail.notification_id || '');
        setNotifications((prev) => {
          const next = prev.filter((n) => String(n.id) !== deletedId);
          setUnreadCount(countUnread(next));
          return next;
        });
        syncBadgeStore((items) =>
          items.filter((n) => String(n.id) !== deletedId)
        );
      } else if (type === 'notifications_cleared') {
        setNotifications([]);
        setUnreadCount(0);
        syncBadgeStore(() => [], 0);
      } else if (type === 'unread_count_update') {
        setUnreadCount(event.detail.unread_count);
        useNotificationBadgeStore
          .getState()
          .setUnreadCount(event.detail.unread_count);
      }
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!hasHydrated || accessToken) {
      return;
    }

    isInitialized.current = false;
    setNotifications([]);
    setUnreadCount(0);
    setError(null);
  }, [hasHydrated, accessToken]);

  // Initial fetch on mount
  useEffect(() => {
    if (!hasHydrated || !accessToken) {
      return;
    }

    if (!isInitialized.current) {
      isInitialized.current = true;
      fetchNotifications();
    }
  }, [fetchNotifications, hasHydrated, accessToken]);

  // Refresh unread count periodically as fallback
  useEffect(() => {
    if (!hasHydrated || !accessToken) {
      return;
    }

    const interval = setInterval(fetchUnreadCount, 60000); // Every minute
    return () => clearInterval(interval);
  }, [fetchUnreadCount, hasHydrated, accessToken]);

  return {
    notifications,
    unreadCount,
    isLoading,
    error,
    isConnected,
    fetchNotifications,
    fetchUnreadCount,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    deleteAllNotifications,
  };
};
