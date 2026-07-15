import { useCallback, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  clearAllNotifications,
  deleteNotification,
  getNotifications,
  markNotificationsRead,
  type NotificationsResponse,
} from "@/src/api/notifications";
import { useAuthStore } from "@/src/api/store/authStore";
import { useNotificationBadgeStore } from "@/src/notifications/notification-badge-store";

export function useNotificationsQuery(userId: string | null) {
  const authUserId = useAuthStore((state) => state.authUserId);
  const setLoading = useNotificationBadgeStore((state) => state.setLoading);
  const resetNotifications = useNotificationBadgeStore((state) => state.resetNotifications);
  const clearNotificationState = useNotificationBadgeStore((state) => state.clearNotificationState);

  const query = useQuery({
    queryKey: ["notifications", userId],
    queryFn: () => getNotifications(),
    enabled: !!userId && authUserId === userId,
    refetchOnMount: true,
    staleTime: 15_000,
  });

  useEffect(() => {
    setLoading(query.isFetching);
  }, [query.isFetching, setLoading]);

  useEffect(() => {
    if (!userId || !query.data) return;
    if (authUserId !== userId) return;

    resetNotifications({
      notifications: query.data.results ?? [],
      unreadCount: query.data.unread_count ?? 0,
      userId,
    });
  }, [authUserId, query.data, resetNotifications, userId]);

  useEffect(() => {
    if (!userId) {
      clearNotificationState();
    }
  }, [userId, clearNotificationState]);

  return query;
}

export function useMarkNotificationsReadMutation(userId: string | null) {
  const queryClient = useQueryClient();
  const markAllRead = useNotificationBadgeStore((state) => state.markAllRead);

  return useMutation({
    mutationFn: markNotificationsRead,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ["notifications", userId] });
      markAllRead();
    },
    onSettled: async () => {
      if (userId) {
        await queryClient.invalidateQueries({ queryKey: ["notifications", userId] });
      }
    },
  });
}

export function useDeleteNotificationMutation(userId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (notificationId: string) => deleteNotification(notificationId),
    onSettled: async () => {
      if (userId) {
        await queryClient.invalidateQueries({ queryKey: ["notifications", userId] });
      }
    },
  });
}

export function useClearAllNotificationsMutation(userId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: clearAllNotifications,
    onMutate: async () => {
      if (!userId) return;
      await queryClient.cancelQueries({ queryKey: ["notifications", userId] });
      queryClient.setQueryData<NotificationsResponse>(["notifications", userId], {
        results: [],
        unread_count: 0,
      });
    },
    onSuccess: () => {
      if (!userId) return;
      queryClient.setQueryData<NotificationsResponse>(["notifications", userId], {
        results: [],
        unread_count: 0,
      });
    },
    onSettled: async () => {
      if (userId) {
        await queryClient.invalidateQueries({ queryKey: ["notifications", userId] });
      }
    },
  });
}

export function useNotificationQueryCacheControl() {
  const queryClient = useQueryClient();

  const removeNotificationQueries = useCallback(
    async (userId?: string | null) => {
      if (userId) {
        await queryClient.removeQueries({ queryKey: ["notifications", userId] });
        return;
      }
      await queryClient.removeQueries({ queryKey: ["notifications"] });
    },
    [queryClient]
  );

  return {
    removeNotificationQueries,
  };
}
