import { api } from "./client";

export interface Story {
  id: string;
  author_id: string;
  author_name: string;
  author_photo: string | null;
  author_is_verified?: boolean;
  image_url: string;
  video_url: string | null;
  caption: string;
  views_count: number;
  likes_count?: number;
  replies_count?: number;
  is_expired: boolean;
  viewed_by_me?: boolean;
  is_liked?: boolean;
  created_at: string;
  expires_at: string;
}

export interface StoryViewer {
  viewer_id: string;
  viewer_name: string | null;
  viewer_photo: string | null;
  viewer_photo_small?: string | null;
  viewer_is_verified: boolean;
  viewed_at: string | null;
  has_liked: boolean;
  liked_at?: string | null;
}

export interface StoryViewersPage {
  count: number;
  next_cursor: string | null;
  previous_cursor: string | null;
  results: StoryViewer[];
}

export interface StoryReply {
  id: string;
  story: string;
  author_id: string;
  author_name: string | null;
  author_photo: string | null;
  text: string;
  created_at: string;
}

export type StoryReplyDeliveryResponse =
  | {
      flow: "direct_chat";
      detail: string;
      match_id: string;
      message_id: string;
      story_reply: StoryReply;
    }
  | {
      flow: "request";
      detail: string;
      request_id: string;
      story_reply: StoryReply;
    };

function dedupeStories(items: Story[]): Story[] {
  const seen = new Set<string>();
  const unique: Story[] = [];

  items.forEach((story) => {
    const id = typeof story?.id === "string" ? story.id : "";
    if (!id || seen.has(id)) {
      return;
    }

    seen.add(id);
    unique.push(story);
  });

  return unique;
}

function normalizeStoryPayload<T>(payload: T): T {
  if (Array.isArray(payload)) {
    return dedupeStories(payload as Story[]) as T;
  }

  if (
    payload &&
    typeof payload === "object" &&
    "results" in (payload as Record<string, unknown>) &&
    Array.isArray((payload as Record<string, unknown>).results)
  ) {
    return {
      ...(payload as Record<string, unknown>),
      results: dedupeStories((payload as Record<string, unknown>).results as Story[]),
    } as T;
  }

  return payload;
}

export interface CreateStoryData {
  image_url: string;
  video_url?: string;
  caption?: string;
}

/**
 * Get all active stories
 */
export const getActiveStories = async () => {
  const response = await api.get("/stories/active/");
  return normalizeStoryPayload(response.data);
};

/**
 * Get all stories (paginated)
 */
export const getAllStories = async (page: number = 1) => {
  const response = await api.get("/stories/", {
    params: { page },
  });
  return normalizeStoryPayload(response.data);
};

/**
 * Create a new story
 */
export const createStory = async (data: CreateStoryData) => {
  const response = await api.post("/stories/", data);
  return response.data;
};

export const uploadStoryMedia = async (params: {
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

  const response = await api.post("/stories/upload/", formData, {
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
 * Mark a story as viewed
 */
export const viewStory = async (storyId: string) => {
  const response = await api.post(`/stories/${storyId}/view/`);
  return response.data;
};

/**
 * Get a specific story
 */
export const getStory = async (storyId: string) => {
  const response = await api.get(`/stories/${storyId}/`);
  return response.data;
};

export const deleteStory = async (storyId: string) => {
  await api.delete(`/stories/${storyId}/`);
};

export const toggleStoryLike = async (storyId: string) => {
  const response = await api.post(`/stories/${storyId}/like/`);
  return response.data as {
    liked: boolean;
    likes_count: number;
  };
};

export const replyToStory = async (storyId: string, text: string) => {
  const response = await api.post(`/stories/${storyId}/reply/`, {
    text,
  });
  return response.data as StoryReplyDeliveryResponse;
};

function normalizeStoryViewersPayload(payload: unknown): StoryViewersPage {
  if (Array.isArray(payload)) {
    return {
      count: payload.length,
      next_cursor: null,
      previous_cursor: null,
      results: payload as StoryViewer[],
    };
  }

  const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const results = Array.isArray(record.results)
    ? (record.results as StoryViewer[])
    : Array.isArray(record.audience)
      ? (record.audience as StoryViewer[])
      : [];

  const count = typeof record.count === "number" ? record.count : results.length;
  const nextCursor = typeof record.next_cursor === "string" ? record.next_cursor : null;
  const previousCursor =
    typeof record.previous_cursor === "string" ? record.previous_cursor : null;

  return {
    count,
    next_cursor: nextCursor,
    previous_cursor: previousCursor,
    results,
  };
}

export const getStoryViewersPage = async (
  storyId: string,
  params?: {
    cursor?: string | null;
    pageSize?: number;
    signal?: AbortSignal;
  }
): Promise<StoryViewersPage> => {
  const response = await api.get(`/stories/${storyId}/viewers/`, {
    signal: params?.signal,
    params: {
      ...(params?.cursor ? { cursor: params.cursor } : {}),
      ...(typeof params?.pageSize === "number" ? { page_size: params.pageSize } : {}),
    },
  });

  return normalizeStoryViewersPayload(response.data);
};

export const getStoryViewers = async (storyId: string): Promise<StoryViewer[]> => {
  const page = await getStoryViewersPage(storyId);
  return page.results;
};
