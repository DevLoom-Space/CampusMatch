import { useCallback, useEffect, useMemo, useState } from "react";
import { getPostsByAuthor, Post } from "@/src/api/posts";

type ProfilePostsCacheEntry = {
  posts: Post[];
  page: number;
  hasMore: boolean;
  updatedAt: number;
};

const PROFILE_POSTS_CACHE_TTL_MS = 60000;
const profilePostsCache = new Map<string, ProfilePostsCacheEntry>();

export function clearProfilePostsCache() {
  profilePostsCache.clear();
}

export function useProfilePosts(userId: string | undefined) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);

  const cacheKey = userId ? String(userId) : "";

  useEffect(() => {
    if (!cacheKey) {
      setPosts([]);
      setPage(1);
      setHasMore(false);
      setLoading(false);
      setLoadingMore(false);
      return;
    }

    const cached = profilePostsCache.get(cacheKey);
    if (!cached || Date.now() - cached.updatedAt > PROFILE_POSTS_CACHE_TTL_MS) {
      return;
    }

    setPosts(cached.posts);
    setPage(cached.page);
    setHasMore(cached.hasMore);
    setLoading(false);
  }, [cacheKey]);

  const loadPage = useCallback(
    async (targetPage: number, mode: "replace" | "append") => {
      if (!userId) {
        setPosts([]);
        setHasMore(false);
        setLoading(false);
        return;
      }

      try {
        if (mode === "replace") {
          setLoading(true);
        } else {
          setLoadingMore(true);
        }

        const response = await getPostsByAuthor(String(userId), targetPage);
        const incoming: Post[] = response.results || [];
        const nextHasMore = Boolean(response.next);

        setPosts((current) => {
          if (mode === "replace") {
            return incoming;
          }

          const seen = new Set(current.map((post) => String(post.id)));
          const fresh = incoming.filter((post) => !seen.has(String(post.id)));
          return [...current, ...fresh];
        });
        setHasMore(nextHasMore);
        setPage(targetPage);

        profilePostsCache.set(cacheKey, {
          posts: mode === "replace" ? incoming : [...posts, ...incoming.filter((post) => !posts.some((current) => String(current.id) === String(post.id)))],
          page: targetPage,
          hasMore: nextHasMore,
          updatedAt: Date.now(),
        });
      } catch {
        if (mode === "replace") {
          setPosts([]);
        }
      } finally {
        if (mode === "replace") {
          setLoading(false);
        } else {
          setLoadingMore(false);
        }
      }
    },
    [cacheKey, posts, userId]
  );

  useEffect(() => {
    const cached = cacheKey ? profilePostsCache.get(cacheKey) : null;
    if (cached && Date.now() - cached.updatedAt <= PROFILE_POSTS_CACHE_TTL_MS) {
      return;
    }

    void loadPage(1, "replace");
  }, [cacheKey, loadPage]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || !hasMore) return;
    await loadPage(page + 1, "append");
  }, [hasMore, loadPage, loading, loadingMore, page]);

  return useMemo(
    () => ({
      posts,
      loading,
      loadingMore,
      hasMore,
      loadMore,
    }),
    [hasMore, loadMore, loading, loadingMore, posts]
  );
}
