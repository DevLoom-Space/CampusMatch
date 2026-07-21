import { useCallback, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { useAuthStore } from "@/src/api/store/authStore";
import { useNotificationBadgeStore } from "@/src/notifications/notification-badge-store";
import { useChatUnreadStore } from "@/src/chat/chat-unread-store";

import { clearChatApiCaches } from "@/src/api/chat";
import { invalidateDiscoveryFeedCache } from "@/src/api/discovery";
import { clearPeopleSearchCache } from "@/src/api/search";
import {
  invalidatePostFeedCache,
} from "@/src/api/posts";
import { clearProfilePostsCache } from "@/src/profile-view/use-profile-posts";

export function useAuthStateReset(
  refreshNotifications: (reason?: string) => Promise<void>,
  refreshChatUnread: (
    userId: string | null,
    reason?: string
  ) => Promise<void>
) {
  const queryClient = useQueryClient();

  const authUserId = useAuthStore((state) => state.authUserId);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);

  const clearNotificationState =
    useNotificationBadgeStore((state) => state.clearNotificationState);

  const clearChatUnreadState =
    useChatUnreadStore((state) => state.clearChatUnreadState);

  const previousUserIdRef = useRef<string | null>(null);



  const resetAuthScopedState = useCallback(() => {
  clearNotificationState();
  clearChatUnreadState("auth_reset");

  clearChatApiCaches();
  invalidateDiscoveryFeedCache();
  clearPeopleSearchCache();
  invalidatePostFeedCache();
  clearProfilePostsCache();

  void queryClient.cancelQueries();
  queryClient.clear();
}, [
  clearNotificationState,
  clearChatUnreadState,
  queryClient,
]);




useEffect(() => {
  if (!hasHydrated) return;

  const previous = previousUserIdRef.current;

  const switchedUsers =
    previous &&
    previous !== authUserId;

  const loggedOut =
    previous &&
    !authUserId;

  if (switchedUsers || loggedOut) {
    void resetAuthScopedState();
  }

  if (authUserId && previous !== authUserId) {
    void refreshNotifications("user_change");
    void refreshChatUnread(authUserId, "user_change");
  }

  previousUserIdRef.current = authUserId;
}, [
  authUserId,
  hasHydrated,
  refreshNotifications,
  refreshChatUnread,
  resetAuthScopedState,
]);

return {
  resetAuthScopedState,
};
}


