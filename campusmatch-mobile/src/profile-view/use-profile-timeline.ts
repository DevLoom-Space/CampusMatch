import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  getProfileTimelinePosts,
  type Post,
  type ProfileTimelineTab,
} from "@/src/api/posts";

type UseProfileTimelineOptions = {
  pageSize?: number;
};

function mergeUniquePosts(current: Post[], incoming: Post[]) {
  if (!current.length) {
    return incoming;
  }

  const seen = new Set(current.map((post) => String(post.id)));
  const fresh = incoming.filter((post) => !seen.has(String(post.id)));
  return [...current, ...fresh];
}

export function useProfileTimelinePosts(
  userId: string | undefined,
  tab: ProfileTimelineTab,
  options?: UseProfileTimelineOptions
) {
  const pageSize = options?.pageSize ?? 12;
  const requestSequenceRef = useRef(0);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const cacheKey = useMemo(() => `${String(userId || "")}:${tab}:${pageSize}`, [
    pageSize,
    tab,
    userId,
  ]);

  const loadPage = useCallback(
    async (targetPage: number, mode: "replace" | "append") => {
      if (!userId) {
        setPosts([]);
        setPage(1);
        setHasMore(false);
        setLoading(false);
        setLoadingMore(false);
        return;
      }

      const requestId = ++requestSequenceRef.current;

      if (mode === "replace") {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }

      try {
        const response = await getProfileTimelinePosts(userId, targetPage, pageSize, tab);

        if (requestSequenceRef.current !== requestId) {
          return;
        }

        const incoming = Array.isArray(response.results) ? response.results : [];
        const nextHasMore = Boolean(response.next);

        setPosts((current) =>
          mode === "replace" ? incoming : mergeUniquePosts(current, incoming)
        );
        setHasMore(nextHasMore);
        setPage(targetPage);
      } finally {
        if (requestSequenceRef.current === requestId) {
          if (mode === "replace") {
            setLoading(false);
          } else {
            setLoadingMore(false);
          }
        }
      }
    },
    [pageSize, tab, userId]
  );

  useEffect(() => {
    requestSequenceRef.current += 1;
    setPosts([]);
    setPage(1);
    setHasMore(false);
    setLoading(Boolean(userId));
    setLoadingMore(false);

    if (!userId) {
      setLoading(false);
      return;
    }

    void loadPage(1, "replace");
  }, [cacheKey, loadPage, userId]);

  const loadMore = useCallback(() => {
    if (!userId || loading || loadingMore || !hasMore) {
      return;
    }

    void loadPage(page + 1, "append");
  }, [hasMore, loadPage, loading, loadingMore, page, userId]);

  const refresh = useCallback(() => {
    if (!userId) {
      return;
    }

    void loadPage(1, "replace");
  }, [loadPage, userId]);

  const reset = useCallback(() => {
    requestSequenceRef.current += 1;
    setPosts([]);
    setPage(1);
    setHasMore(false);
    setLoading(Boolean(userId));
    setLoadingMore(false);
  }, [userId]);

  return useMemo(
    () => ({
      posts,
      loading,
      loadingMore,
      hasMore,
      loadMore,
      refresh,
      refetch: refresh,
      reset,
      setPosts,
    }),
    [hasMore, loadMore, loading, loadingMore, posts, refresh, reset]
  );
}