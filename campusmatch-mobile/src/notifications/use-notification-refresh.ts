import { useCallback, useEffect } from "react";

type Params = {
  authUserId: string | null;
  hasHydrated: boolean;
  refreshNotificationUnread: (userId: string) => Promise<void>;
};

export function useNotificationRefresh({
  authUserId,
  hasHydrated,
  refreshNotificationUnread,
}: Params) {
  const refreshNotifications = useCallback(async (_reason: string = "manual") => {
    if (!authUserId) return;
    await refreshNotificationUnread(authUserId);
  }, [authUserId, refreshNotificationUnread]);

  useEffect(() => {
    if (!hasHydrated || !authUserId) return;
    void refreshNotifications("hydrate");
  }, [authUserId, hasHydrated, refreshNotifications]);

  return {
    refreshNotifications,
  };
}
