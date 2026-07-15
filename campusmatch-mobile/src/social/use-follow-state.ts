import { useEffect, useMemo } from "react";
import { useFollowStateStore } from "@/src/social/follow-state-store";

export function useFollowState(userId: string | undefined, initialFollowing: boolean) {
  const isFollowing = useFollowStateStore((state) =>
    userId ? state.followingByUser[userId] ?? initialFollowing : initialFollowing
  );
  const isBusy = useFollowStateStore((state) => (userId ? !!state.busyByUser[userId] : false));
  const setFollowState = useFollowStateStore((state) => state.setFollowState);
  const toggleFollow = useFollowStateStore((state) => state.toggleFollow);

  useEffect(() => {
    if (!userId) return;
    setFollowState(userId, isFollowing);
    // Keep initial state synced when cards/hydration provide new info.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFollowing, userId]);

  return useMemo(
    () => ({
      isFollowing,
      isBusy,
      toggle: () => {
        if (!userId) return Promise.resolve(false);
        return toggleFollow(userId, initialFollowing);
      },
    }),
    [initialFollowing, isBusy, isFollowing, toggleFollow, userId]
  );
}
