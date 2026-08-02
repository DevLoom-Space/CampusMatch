import { useCallback } from "react";

import { preloadProfileTimelinePosts } from "@/src/api/posts";

type RouterLike = {
  push: (target: any) => void;
};

type Params = {
  router: RouterLike;
};

export function useOpenUserProfileScreen({ router }: Params) {
  return useCallback((data: Record<string, unknown>) => {
    const userId = String(data.actor_user_id || data.user_id || "");
    if (!userId) return false;

    void preloadProfileTimelinePosts(userId, 1, 8, "posts");
    router.push({
      pathname: "/profile/[userId]",
      params: { userId },
    } as any);
    return true;
  }, [router]);
}
