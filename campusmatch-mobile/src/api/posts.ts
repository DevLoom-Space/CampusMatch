import { api } from "./client";

export type PostReactionType = "love" | "fire" | "laugh" | "wow";

export interface PostPhoto {
  id: string;
  image_url: string;
  order: number;
}

export interface Comment {
  id: string;
  author_id: string;
  author_name: string;
  author_photo?: string | null;
  author_is_verified?: boolean;
  author_is_premium?: boolean;
  text: string;
  created_at: string;
  likes_count?: number;
  is_liked?: boolean;
}

export interface PostReactionCount {
  reaction: PostReactionType;
  count: number;
}

export interface Post {
  id: string;
  author_id: string;
  author_name: string;
  author_photo: string | null;
  author_is_verified?: boolean;
  author_is_premium?: boolean;
  is_following?: boolean;
  author_campus?: string | null;
  campus?: string | null;
  caption: string;
  photos: PostPhoto[];
  video_url?: string | null;
  media_type?: "photo" | "video";
  likes_count: number;
  comments_count: number;
  is_liked: boolean;
  is_saved?: boolean;
  my_reaction?: PostReactionType | null;
  reaction_counts?: PostReactionCount[];
  comments: Comment[];
  created_at: string;
}

export interface CreatePostData {
  caption: string;
  photo_urls?: string[];
  video_url?: string;
}

export interface PaginatedPostsResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export type PostsListResponse = PaginatedPostsResponse<Post> | Post[];
export type PostFeedRequestOptions = {
  force?: boolean;
  ttlMs?: number;
};
export type ProfileTimelineTab = "posts" | "replies" | "media";

type NormalizedPostsResponse = ReturnType<typeof normalizePostsResponse>;
type PostsFeedCacheEntry = {
  fetchedAt: number;
  data: NormalizedPostsResponse;
};

type ProfileTimelineCacheEntry = {
  fetchedAt: number;
  data: NormalizedPostsResponse;
};

const DEFAULT_POST_FEED_CACHE_TTL_MS = 15000;
const postsFeedCache = new Map<string, PostsFeedCacheEntry>();
const postsFeedInflight = new Map<string, Promise<NormalizedPostsResponse>>();
const PROFILE_TIMELINE_CACHE_TTL_MS = 15000;
const profileTimelineCache = new Map<string, ProfileTimelineCacheEntry>();
const profileTimelineInflight = new Map<string, Promise<NormalizedPostsResponse>>();
let postsFeedCacheVersion = 0;

export function normalizePostsResponse(data: PostsListResponse) {
  if (Array.isArray(data)) {
    return {
      results: data,
      next: null as string | null,
      previous: null as string | null,
      count: data.length,
    };
  }

  return {
    results: Array.isArray(data.results) ? data.results : [],
    next: data.next || null,
    previous: data.previous || null,
    count:
      typeof data.count === "number"
        ? data.count
        : Array.isArray(data.results)
          ? data.results.length
          : 0,
  };
}

function clonePost(post: Post): Post {
  return {
    ...post,
    photos: post.photos.map((photo) => ({ ...photo })),
    comments: post.comments.map((comment) => ({ ...comment })),
    reaction_counts: post.reaction_counts
      ? post.reaction_counts.map((reactionCount) => ({ ...reactionCount }))
      : undefined,
  };
}

function cloneNormalizedPostsResponse(
  data: NormalizedPostsResponse
): NormalizedPostsResponse {
  return {
    ...data,
    results: data.results.map(clonePost),
  };
}

function getPostsFeedCacheKey(scope: "home" | "mine", page: number) {
  return `${scope}:${page}`;
}

function getProfileTimelineCacheKey(
  userId: string,
  tab: ProfileTimelineTab,
  page: number,
  pageSize: number
) {
  return `${String(userId)}:${tab}:${page}:${pageSize}`;
}

async function getCachedPostsFeed(
  scope: "home" | "mine",
  path: string,
  page: number,
  options?: PostFeedRequestOptions
) {
  const force = !!options?.force;
  const ttlMs = options?.ttlMs ?? DEFAULT_POST_FEED_CACHE_TTL_MS;
  const cacheKey = getPostsFeedCacheKey(scope, page);
  const cached = postsFeedCache.get(cacheKey);

  if (!force && cached && Date.now() - cached.fetchedAt <= ttlMs) {
    return cloneNormalizedPostsResponse(cached.data);
  }

  const existingRequest = postsFeedInflight.get(cacheKey);
  if (existingRequest) {
    return cloneNormalizedPostsResponse(await existingRequest);
  }

  const requestVersion = postsFeedCacheVersion;
  const request = api
    .get(path, {
      params: { page },
    })
    .then((response) => {
      const normalized = normalizePostsResponse(response.data as PostsListResponse);

      if (requestVersion === postsFeedCacheVersion) {
        postsFeedCache.set(cacheKey, {
          fetchedAt: Date.now(),
          data: normalized,
        });
      }

      return normalized;
    })
    .finally(() => {
      postsFeedInflight.delete(cacheKey);
    });

  postsFeedInflight.set(cacheKey, request);
  return cloneNormalizedPostsResponse(await request);
}

export function invalidatePostFeedCache() {
  postsFeedCacheVersion += 1;
  postsFeedCache.clear();
  postsFeedInflight.clear();
  profileTimelineCache.clear();
  profileTimelineInflight.clear();
}

/**
 * Get home feed (posts from followed users)
 */
export const getHomeFeed = async (
  page: number = 1,
  options?: PostFeedRequestOptions
) => {
  return getCachedPostsFeed("home", "/posts/feed/home/", page, options);
};

/**
 * Get current user's own posts feed.
 */
export const getMyPosts = async (
  page: number = 1,
  options?: PostFeedRequestOptions
) => {
  return getCachedPostsFeed("mine", "/posts/my-posts/", page, options);
};

/**
 * Get all posts (public feed)
 */
export const getAllPosts = async (page: number = 1) => {
  const response = await api.get("/posts/", {
    params: { page },
  });
  return response.data;
};

export const getPostsByAuthor = async (
  authorId: string,
  page: number = 1,
  pageSize: number = 20
) => {
  return getProfileTimelinePosts(authorId, page, pageSize, "posts");
};

export const getProfileTimelinePosts = async (
  userId: string,
  page: number = 1,
  pageSize: number = 20,
  tab: ProfileTimelineTab = "posts"
) => {
  const cacheKey = getProfileTimelineCacheKey(userId, tab, page, pageSize);
  const cached = profileTimelineCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt <= PROFILE_TIMELINE_CACHE_TTL_MS) {
    return cloneNormalizedPostsResponse(cached.data);
  }

  const inFlight = profileTimelineInflight.get(cacheKey);
  if (inFlight) {
    return cloneNormalizedPostsResponse(await inFlight);
  }

  const params: Record<string, string | number | boolean> = {
    page,
    page_size: pageSize,
  };

  if (tab === "replies") {
    params.comment_author_id = userId;
  } else {
    params.author_id = userId;
  }

  if (tab === "media") {
    params.has_media = true;
  }

  const request = api
    .get("/posts/", {
      params,
    })
    .then((response) => {
      const normalized = normalizePostsResponse(response.data as PostsListResponse);
      profileTimelineCache.set(cacheKey, {
        fetchedAt: Date.now(),
        data: normalized,
      });
      return normalized;
    })
    .finally(() => {
      profileTimelineInflight.delete(cacheKey);
    });

  profileTimelineInflight.set(cacheKey, request);
  return cloneNormalizedPostsResponse(await request);
};

export const preloadProfileTimelinePosts = async (
  userId: string,
  page: number = 1,
  pageSize: number = 20,
  tab: ProfileTimelineTab = "posts"
) => {
  try {
    await getProfileTimelinePosts(userId, page, pageSize, tab);
  } catch {
    // Best-effort warmup only.
  }
};

/**
 * Create a new post
 */
export const createPost = async (data: CreatePostData) => {
  const response = await api.post("/posts/", data);
  invalidatePostFeedCache();
  return response.data as Post;
};

export const updatePost = async (postId: string, data: { caption: string }) => {
  const response = await api.patch(`/posts/${postId}/`, data);
  invalidatePostFeedCache();
  return response.data as Post;
};

export const uploadPostMedia = async (params: {
  uri: string;
  name: string;
  type?: string;
}) => {
  const formData = new FormData();
  formData.append("file", {
    uri: params.uri,
    name: params.name,
    type: params.type || "image/jpeg",
  } as any);

  const response = await api.post("/posts/upload/", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

  return response.data as {
    url: string;
    name: string;
    size: number | null;
    content_type: string | null;
  };
};

/**
 * Get a specific post
 */
export const getPost = async (postId: string) => {
  const response = await api.get(`/posts/${postId}/`);
  return response.data;
};

/**
 * React to a post. Omitting the reaction keeps backward compatibility
 * with the default love/like toggle.
 */
export const likePost = async (
  postId: string,
  reactionType?: PostReactionType | null
) => {
  const payload = reactionType ? { reaction_type: reactionType } : {};
  const response = await api.post(`/posts/${postId}/like/`, payload);
  invalidatePostFeedCache();
  return response.data as {
    detail: string;
    removed: boolean;
    reaction_type: PostReactionType | null;
    likes_count: number;
    is_liked: boolean;
    my_reaction: PostReactionType | null;
    reaction_counts: PostReactionCount[];
  };

};

export const savePost = async (postId: string) => {
  const response = await api.post(`/posts/${postId}/save/`);
  invalidatePostFeedCache();
  return response.data as { is_saved: boolean };
};

export const getSavedPosts = async (page: number = 1) => {
  const response = await api.get("/posts/saved/", {
    params: { page },
  });
  return normalizePostsResponse(response.data as PostsListResponse);
};

/**
 * Comment on a post
 */
export const commentOnPost = async (postId: string, text: string) => {
  const response = await api.post(`/posts/${postId}/comment/`, { text });
  invalidatePostFeedCache();
  return response.data;
};

export const mutePostAuthor = async (postId: string) => {
  const response = await api.post(`/posts/${postId}/mute_author/`);
  invalidatePostFeedCache();
  return response.data as { muted: boolean };
};

export const seeFewerPostsLikeThis = async (postId: string) => {
  const response = await api.post(`/posts/${postId}/see_fewer/`);
  invalidatePostFeedCache();
  return response.data as { seen_fewer: boolean };
};

export const likeComment = async (postId: string, commentId: string) => {
  const response = await api.post(`/posts/${postId}/comment_like/`, {
    comment_id: commentId,
  });
  invalidatePostFeedCache();
  return response.data as {
    detail: string;
    removed: boolean;
    comment: Comment;
  };
};

/**
 * Delete a comment
 */
export const deleteComment = async (postId: string, commentId: string) => {
  const response = await api.delete(`/posts/${postId}/delete_comment/`, {
    params: { comment_id: commentId },
  });
  invalidatePostFeedCache();
  return response.data;
};

/**
 * Edit a comment (owner only)
 */
export const editComment = async (postId: string, commentId: string, text: string) => {
  const response = await api.patch(`/posts/${postId}/edit_comment/`, {
    comment_id: commentId,
    text,
  });
  invalidatePostFeedCache();
  return response.data as {
    detail: string;
    comment: Comment;
  };
};

/**
 * Delete a post (owner only).
 */
export const deletePost = async (postId: string): Promise<void> => {
  await api.delete(`/posts/${postId}/`);
  invalidatePostFeedCache();
};
