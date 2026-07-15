import { api } from "./client";
import { useAuthStore } from "./store/authStore";

export interface Message {
  id: string;
  sender_id: string;
  match: string;
  content: string;
  message_type: "text" | "image" | "video" | "audio" | "file" | "call" | "call_log";
  call_id?: string | null;
  call_type?: "voice" | "video" | null;
  call_status?: "missed" | "declined" | "canceled" | "completed" | null;
  call_duration_ms?: number | null;
  file?: string;
  file_url?: string;
  file_name?: string;
  file_size?: number;
  audio_duration?: number;
  reply_to?: {
    id: string;
    sender_id: string;
    message_type: "text" | "image" | "video" | "audio" | "file" | "call" | "call_log";
    snippet: string;
  } | null;
  reactions?: {
    id: string;
    user_id: string;
    emoji: string;
  }[];
  story_context?: {
    story_id: string;
    author_id: string;
    image_url: string;
    video_url?: string | null;
    caption?: string;
    created_at: string;
    expires_at: string;
  } | null;
  is_read: boolean | null;
  delivered_at?: string | null;
  read_at?: string | null;
  is_mine?: boolean;
  /** True if soft-deleted for the current viewer (includes deleted_for_everyone). */
  is_deleted_for_me?: boolean;
  /** True when sender deleted for all parties — both sides see a tombstone. */
  deleted_for_everyone?: boolean;
  created_at: string;
}

export interface Match {
  id: string;
  other_user_profile: {
    user_id: string;
    username?: string | null;
    display_handle?: string | null;
    profile_id: string;
    full_name: string;
    bio: string;
    primary_photo: string | null;
    campus: string | null;
    is_verified?: boolean;
    is_premium?: boolean;
    is_online?: boolean;
    presence_state?: "online" | "offline";
    last_seen_at?: string | null;
    last_seen_status?: string | null;
    last_seen_visible?: boolean;
    last_active_at?: string | null;
    last_active_status?: string | null;
  } | null;
  is_active: boolean;
  created_at: string;
  last_message: string;
  last_message_time: string | null;
  last_message_sender_id?: string | null;
  last_message_status?: "sent" | "delivered" | "read" | null;
  last_message_read_at?: string | null;
  last_message_delivered_at?: string | null;
  unread_count: number;
  inbox_is_pinned?: boolean;
  inbox_pinned_at?: string | null;
  inbox_is_archived?: boolean;
  inbox_is_deleted?: boolean;
}

export interface MessageRequest {
  id: string;
  sender_id: string;
  recipient_id: string;
  sender_name: string | null;
  sender_primary_photo: string | null;
  recipient_name: string | null;
  recipient_primary_photo: string | null;
  match: string | null;
  story_context?: {
    story_id: string;
    author_id: string;
    image_url: string;
    video_url?: string | null;
    caption?: string;
    created_at: string;
    expires_at: string;
  } | null;
  content: string;
  message_type: "text" | "image" | "video" | "audio" | "file";
  file?: string | null;
  file_url?: string | null;
  file_name?: string | null;
  file_size?: number | null;
  audio_duration?: number | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  responded_at?: string | null;
}

export type StartMessageRequestResponse =
  | (MessageRequest & { flow?: "request" })
  | {
      flow: "direct_chat";
      match_id: string;
      message_id?: string;
      created: boolean;
      reused: boolean;
    };

export interface EligibleChatConnection {
  user_id: string;
  full_name: string;
  username: string;
  display_handle?: string | null;
  campus: string | null;
  primary_photo: string | null;
  is_verified?: boolean;
  is_premium?: boolean;
  is_online?: boolean;
  connection_type: "match" | "mutual_follow";
  existing_match_id: string | null;
  existing_match_active: boolean;
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface ChatUnreadSummary {
  user_id: string;
  unread_by_match_id: Record<string, number>;
  chat_unread_count: number;
  group_unread_count: number;
  message_request_unread_count: number;
  total_unread_count: number;
}

export interface ChatInboxBulkActionResponse {
  action: "pin" | "unpin" | "archive" | "unarchive" | "delete";
  match_ids: string[];
  updated_preferences: {
    match_id: string;
    is_pinned: boolean;
    pinned_at: string | null;
    is_archived: boolean;
    is_deleted: boolean;
  }[];
}

const CHAT_UNREAD_SUMMARY_PATH = "/chat/unread-summary/";
const CHAT_INBOX_ACTIONS_PATH = "/chat/inbox/actions/";
const DEFAULT_MESSAGES_LIMIT = 50;
const DEFAULT_MATCHES_MAX_PAGES = 5;
const MATCHES_PAGE_DELAY_MS = 50;
const DEFAULT_MATCHES_CACHE_TTL_MS = 12_000;
const MESSAGE_CACHE_TTL_MS = 5_000;
const CHAT_UNREAD_FALLBACK_CACHE_TTL_MS = 15_000;
const TYPING_STATUS_THROTTLE_MS = 800;

let useDerivedChatUnreadFallback = false;
let derivedChatUnreadSummaryPromise: Promise<ChatUnreadSummary> | null = null;
let derivedChatUnreadSummaryCache:
  | { value: ChatUnreadSummary; expiresAt: number }
  | null = null;

type MatchesResponse = PaginatedResponse<Match> | Match[];
export type GetMessagesParams = {
  limit?: number;
  cursor?: string | null;
  before?: string | null;
  page?: number | null;
};

export type MessagesResponse = {
  count?: number;
  next: string | null;
  previous: string | null;
  nextCursor: string | null;
  previousCursor: string | null;
  olderCursor: string | null;
  results: Message[];
  other_user_typing?: boolean;
};

type CachedMessagesEntry = {
  requestKey: string;
  fetchedAt: number;
  data: MessagesResponse;
};

type MatchesCacheEntry = {
  fetchedAt: number;
  matches: Match[];
};

type TypingStatusResponse = {
  is_typing: boolean;
};

type TypingStatusThrottleEntry = {
  state: boolean;
  sentAt: number;
  promise: Promise<TypingStatusResponse> | null;
  lastResponse?: TypingStatusResponse;
};

const messageCacheByMatchId = new Map<string, CachedMessagesEntry>();
const messageToMatchId = new Map<string, string>();
const typingStatusThrottleByMatchId = new Map<string, TypingStatusThrottleEntry>();
const allMatchesCache = new Map<string, MatchesCacheEntry>();
const allMatchesInflight = new Map<string, Promise<Match[]>>();

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

const resolveGetMessagesParams = (
  paramsOrLimit: number | GetMessagesParams = DEFAULT_MESSAGES_LIMIT
): Required<Pick<GetMessagesParams, "limit">> & Omit<GetMessagesParams, "limit"> => {
  if (typeof paramsOrLimit === "number") {
    return {
      limit: paramsOrLimit,
      cursor: null,
      before: null,
      page: null,
    };
  }

  return {
    limit: paramsOrLimit.limit ?? DEFAULT_MESSAGES_LIMIT,
    cursor: paramsOrLimit.cursor ?? null,
    before: paramsOrLimit.before ?? null,
    page: paramsOrLimit.page ?? null,
  };
};

const buildMessagesRequestKey = (params: GetMessagesParams) =>
  JSON.stringify({
    limit: params.limit ?? DEFAULT_MESSAGES_LIMIT,
    cursor: params.cursor ?? null,
    before: params.before ?? null,
    page: params.page ?? null,
  });

const extractCursorParams = (cursor: string) => {
  try {
    const parsed = new URL(cursor, "https://campusmatch.local");
    const params: Record<string, string> = {};
    parsed.searchParams.forEach((value, key) => {
      params[key] = value;
    });
    return params;
  } catch {
    return { cursor };
  }
};

const normalizeMessagesResponse = (data: unknown): MessagesResponse => {
  if (Array.isArray(data)) {
    return {
      count: data.length,
      next: null,
      previous: null,
      nextCursor: null,
      previousCursor: null,
      olderCursor: null,
      results: data as Message[],
    };
  }

  const payload = (data || {}) as Record<string, unknown>;
  const next =
    typeof payload.next === "string" && payload.next.trim().length > 0
      ? payload.next
      : null;
  const previous =
    typeof payload.previous === "string" && payload.previous.trim().length > 0
      ? payload.previous
      : null;
  const nextCursor =
    typeof payload.next_cursor === "string" && payload.next_cursor.trim().length > 0
      ? payload.next_cursor
      : next;
  const previousCursor =
    typeof payload.previous_cursor === "string" && payload.previous_cursor.trim().length > 0
      ? payload.previous_cursor
      : previous;

  return {
    count: typeof payload.count === "number" ? payload.count : undefined,
    next,
    previous,
    nextCursor,
    previousCursor,
    olderCursor: nextCursor || previousCursor || null,
    results: Array.isArray(payload.results) ? (payload.results as Message[]) : [],
    other_user_typing:
      typeof payload.other_user_typing === "boolean"
        ? payload.other_user_typing
        : undefined,
  };
};

const cacheMessages = (
  matchId: string,
  data: MessagesResponse,
  requestKey: string
) => {
  messageCacheByMatchId.set(matchId, {
    requestKey,
    fetchedAt: Date.now(),
    data,
  });

  for (const message of data.results) {
    messageToMatchId.set(message.id, matchId);
  }
};

const invalidateMatchMessagesCache = (matchId?: string | null) => {
  if (!matchId) return;

  const cached = messageCacheByMatchId.get(matchId);
  if (cached) {
    for (const message of cached.data.results) {
      messageToMatchId.delete(message.id);
    }
  }

  messageCacheByMatchId.delete(matchId);
};

const invalidateMessageCacheByMessageId = (messageId: string) => {
  invalidateMatchMessagesCache(messageToMatchId.get(messageId) || null);
};

const invalidateDerivedChatUnreadFallbackCache = () => {
  derivedChatUnreadSummaryCache = null;
  derivedChatUnreadSummaryPromise = null;
};

export const clearChatApiCaches = () => {
  useDerivedChatUnreadFallback = false;
  derivedChatUnreadSummaryCache = null;
  derivedChatUnreadSummaryPromise = null;
  messageCacheByMatchId.clear();
  messageToMatchId.clear();
  typingStatusThrottleByMatchId.clear();
  allMatchesCache.clear();
  allMatchesInflight.clear();
};

const buildDerivedChatUnreadSummary = async (): Promise<ChatUnreadSummary> => {
  const [matches, requests] = await Promise.all([
    getAllMatches(),
    getMyMessageRequests(),
  ]);

  const unreadByMatchId = Object.fromEntries(
    matches
      .filter((match) => Number(match.unread_count || 0) > 0)
      .map((match) => [String(match.id), Number(match.unread_count || 0)])
  );

  const chatUnreadCount = Object.values(unreadByMatchId).reduce(
    (sum, count) => sum + Number(count || 0),
    0
  );
  const messageRequestUnreadCount = (requests.inbox || []).filter(
    (request) => request.status === "pending"
  ).length;

  return {
    user_id: String(useAuthStore.getState().authUserId || ""),
    unread_by_match_id: unreadByMatchId,
    chat_unread_count: chatUnreadCount,
    group_unread_count: 0,
    message_request_unread_count: messageRequestUnreadCount,
    total_unread_count: chatUnreadCount + messageRequestUnreadCount,
  };
};

const getDerivedChatUnreadSummary = async () => {
  const now = Date.now();
  if (derivedChatUnreadSummaryCache && derivedChatUnreadSummaryCache.expiresAt > now) {
    return derivedChatUnreadSummaryCache.value;
  }

  if (!derivedChatUnreadSummaryPromise) {
    derivedChatUnreadSummaryPromise = (async () => {
      try {
        const summary = await buildDerivedChatUnreadSummary();
        derivedChatUnreadSummaryCache = {
          value: summary,
          expiresAt: Date.now() + CHAT_UNREAD_FALLBACK_CACHE_TTL_MS,
        };
        return summary;
      } finally {
        derivedChatUnreadSummaryPromise = null;
      }
    })();
  }

  return derivedChatUnreadSummaryPromise;
};

export function normalizeMatchesResponse(data: MatchesResponse) {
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
    count: typeof data.count === "number" ? data.count : Array.isArray(data.results) ? data.results.length : 0,
  };
}
/**
 * Get all active matches for the current user
 */
export const getMatches = async (
  page: number = 1
): Promise<MatchesResponse> => {
  const response = await api.get("/matches/", {
    params: { page },
  });
  return response.data as MatchesResponse;
};

const loadAllMatchesPages = async (maxPages: number) => {
  const matches: Match[] = [];
  let page = 1;
  let hasNextPage = true;

  while (hasNextPage && page <= maxPages) {
    const response = await getMatches(page);
    const normalized = normalizeMatchesResponse(response);
    const pageResults = normalized.results;
    matches.push(...pageResults);
    hasNextPage = Boolean(normalized.next);

    if (Array.isArray(response)) {
      hasNextPage = false;
    }

    page += 1;

    if (hasNextPage && page <= maxPages) {
      await sleep(MATCHES_PAGE_DELAY_MS);
    }
  }

  return matches;
};

export const getAllMatches = async (
  maxPages: number = DEFAULT_MATCHES_MAX_PAGES,
  options?: { force?: boolean; ttlMs?: number }
) => {
  const cacheKey = `all:${maxPages}`;
  const force = !!options?.force;
  const ttlMs = options?.ttlMs ?? DEFAULT_MATCHES_CACHE_TTL_MS;
  const cached = allMatchesCache.get(cacheKey);

  if (!force && cached && Date.now() - cached.fetchedAt <= ttlMs) {
    return cached.matches.map((item) => ({ ...item }));
  }

  const inflight = allMatchesInflight.get(cacheKey);
  if (inflight) {
    return (await inflight).map((item) => ({ ...item }));
  }

  const loadPromise = (async () => {
    const matches = await loadAllMatchesPages(maxPages);
    allMatchesCache.set(cacheKey, {
      fetchedAt: Date.now(),
      matches,
    });
    return matches;
  })().finally(() => {
    allMatchesInflight.delete(cacheKey);
  });

  allMatchesInflight.set(cacheKey, loadPromise);
  return (await loadPromise).map((item) => ({ ...item }));
};

export const invalidateAllMatchesCache = () => {
  allMatchesCache.clear();
  allMatchesInflight.clear();
};

export const updateChatInboxPreferences = async (
  action: ChatInboxBulkActionResponse["action"],
  matchIds: string[]
) => {
  const response = await api.post(CHAT_INBOX_ACTIONS_PATH, {
    action,
    match_ids: matchIds,
  });

  invalidateAllMatchesCache();

  return response.data as ChatInboxBulkActionResponse;
};

/**
 * Get messages for a specific match
 */
export const getMessages = async (
  matchId: string,
  paramsOrLimit: number | GetMessagesParams = DEFAULT_MESSAGES_LIMIT
) => {
  const resolvedParams = resolveGetMessagesParams(paramsOrLimit);
  const requestKey = buildMessagesRequestKey(resolvedParams);
  const isBaseRequest =
    !resolvedParams.cursor &&
    !resolvedParams.before &&
    !resolvedParams.page;
  const cached = messageCacheByMatchId.get(matchId);
  if (isBaseRequest && cached && Date.now() - cached.fetchedAt < MESSAGE_CACHE_TTL_MS) {
    if (cached.requestKey === requestKey) {
      return cached.data;
    }

    if (cached.data.results.length > resolvedParams.limit) {
      return {
        ...cached.data,
        results: cached.data.results.slice(-resolvedParams.limit),
      };
    }
  }

  const requestParams: Record<string, string | number> = {
    limit: resolvedParams.limit,
  };

  if (resolvedParams.cursor) {
    Object.assign(requestParams, extractCursorParams(resolvedParams.cursor));
  }

  if (resolvedParams.before) {
    requestParams.before = resolvedParams.before;
  }

  if (resolvedParams.page) {
    requestParams.page = resolvedParams.page;
  }

  const response = await api.get(`/chat/${matchId}/messages/`, {
    params: requestParams,
  });
  const data = normalizeMessagesResponse(response.data);
  if (isBaseRequest) {
    cacheMessages(matchId, data, requestKey);
  }
  return data;
};

export const markMatchMessagesRead = async (matchId: string) => {
  const response = await api.post(`/chat/${matchId}/messages/mark-read/`);
  invalidateMatchMessagesCache(matchId);
  invalidateDerivedChatUnreadFallbackCache();
  return response.data as {
    marked_read: boolean;
    message_ids: string[];
    read_count: number;
    read_at: string | null;
  };
};

export const setTypingStatus = async (matchId: string, isTyping: boolean) => {
  const safeMatchId = String(matchId || "");
  if (!safeMatchId) {
    return { is_typing: isTyping };
  }

  const now = Date.now();
  const existing = typingStatusThrottleByMatchId.get(safeMatchId);

  if (
    existing
    && existing.state === isTyping
    && now - existing.sentAt < TYPING_STATUS_THROTTLE_MS
  ) {
    if (existing.promise) {
      return await existing.promise;
    }

    if (existing.lastResponse) {
      return existing.lastResponse;
    }
  }

  if (existing?.promise) {
    try {
      await existing.promise;
    } catch {
      // Continue with the latest requested state even if the prior request failed.
    }
  }

  const request = api
    .post(`/chat/${safeMatchId}/typing/`, {
      is_typing: isTyping,
    })
    .then((response) => response.data as TypingStatusResponse);

  typingStatusThrottleByMatchId.set(safeMatchId, {
    state: isTyping,
    sentAt: now,
    promise: request,
    lastResponse: existing?.lastResponse,
  });

  try {
    const data = await request;
    typingStatusThrottleByMatchId.set(safeMatchId, {
      state: isTyping,
      sentAt: Date.now(),
      promise: null,
      lastResponse: data,
    });
    return data;
  } catch (error) {
    typingStatusThrottleByMatchId.delete(safeMatchId);
    throw error;
  }
};


export type CallAction =
  | "invite"
  | "ringing"
  | "accept"
  | "decline"
  | "reject"
  | "offer"
  | "answer"
  | "ice"
  | "connected"
  | "timeout"
  | "fail"
  | "end";
export type CallType = "voice" | "video";

export const sendCallSignal = async (
  matchId: string,
  params: {
    action: CallAction;
    call_type: CallType;
    call_id: string;
    target_user_id?: string;
    payload?: Record<string, unknown>;
  }
) => {
  const response = await api.post(`/chat/${matchId}/call/`, params);
  return response.data as {
    ok: boolean;
    action: CallAction;
    call_type: CallType;
    call_id: string;
    payload?: Record<string, unknown>;
  };
};

/**
 * Send a text message
 */
export const sendMessage = async (
  matchId: string,
  content: string,
  replyToId?: string
) => {
  const response = await api.post(`/chat/${matchId}/messages/send/`, {
    content,
    message_type: "text",
    reply_to_id: replyToId,
  });
  invalidateMatchMessagesCache(matchId);
  invalidateDerivedChatUnreadFallbackCache();
  return response.data;
};

/**
 * Send a file/media message
 */
export const sendFileMessage = async (
  matchId: string,
  fileUrl: string,
  fileName: string,
  fileSize: number | null,
  messageType: "image" | "video" | "audio" | "file",
  audioDuration?: number,
  replyToId?: string,
  contentType?: string
) => {
  const payload: any = {
    content: fileName,
    file_url: fileUrl,
    file_name: fileName,
    file_size: fileSize,
    message_type: messageType,
  };

  if (contentType) {
    payload.file_content_type = contentType;
  }

  if (audioDuration !== undefined && messageType === "audio") {
    payload.audio_duration = audioDuration;
  }

  if (replyToId) {
    payload.reply_to_id = replyToId;
  }

  const response = await api.post(`/chat/${matchId}/messages/send/`, payload);
  invalidateMatchMessagesCache(matchId);
  invalidateDerivedChatUnreadFallbackCache();
  return response.data;
};

export const setMessageReaction = async (messageId: string, emoji: string) => {
  const response = await api.post(`/chat/messages/${messageId}/reaction/`, { emoji });
  invalidateMessageCacheByMessageId(messageId);
  return response.data;
};

export const removeMessageReaction = async (messageId: string) => {
  await api.delete(`/chat/messages/${messageId}/reaction/`);
  invalidateMessageCacheByMessageId(messageId);
};

export const uploadChatFile = async (params: {
  uri: string;
  name: string;
  type?: string;
  onUploadProgress?: (percent: number, event: any) => void;
  signal?: AbortSignal;
}) => {
  const formData = new FormData();
  formData.append("file", {
    uri: params.uri,
    name: params.name,
    type: params.type || "application/octet-stream",
  } as any);

  const response = await api.post("/chat/upload/", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
    signal: params.signal,
    onUploadProgress: (event: any) => {
      if (!params.onUploadProgress) {
        return;
      }

      const loaded = Number(event?.loaded || 0);
      const total = Number(event?.total || 0);
      const percent =
        total > 0 ? Math.round((loaded * 100) / total) : loaded > 0 ? 100 : 0;

      params.onUploadProgress(Math.max(0, Math.min(100, percent)), event);
    },
  });

  return response.data as {
    url: string;
    name: string;
    size: number | null;
    content_type: string | null;
    message_type: "image" | "video" | "file";
  };
};

export const startMessageRequest = async (params: {
  userId: string;
  content: string;
  messageType?: "text" | "image" | "video" | "audio" | "file";
  fileUrl?: string;
  fileName?: string;
  fileSize?: number | null;
  audioDuration?: number;
}) => {
  const payload: any = {
    content: params.content,
    message_type: params.messageType || "text",
  };

  if (params.fileUrl) payload.file_url = params.fileUrl;
  if (params.fileName) payload.file_name = params.fileName;
  if (params.fileSize !== undefined) payload.file_size = params.fileSize;
  if (params.audioDuration !== undefined) payload.audio_duration = params.audioDuration;

  const response = await api.post(`/chat/requests/start/${params.userId}/`, payload);
  invalidateDerivedChatUnreadFallbackCache();
  return response.data as StartMessageRequestResponse;
};

export const getMyMessageRequests = async () => {
  const response = await api.get("/chat/requests/");
  return response.data as {
    inbox: MessageRequest[];
    sent: MessageRequest[];
  };
};

export const getChatUnreadSummary = async () => {
  const requestUrl = api.getUri({ url: CHAT_UNREAD_SUMMARY_PATH });

  if (!useDerivedChatUnreadFallback) {
    try {
      const response = await api.get(CHAT_UNREAD_SUMMARY_PATH);
      const summary = response.data as ChatUnreadSummary;

      return summary;
    } catch (error: any) {
      if (error?.response?.status !== 404) {
        throw error;
      }

      useDerivedChatUnreadFallback = true;

      if (__DEV__) {
        console.warn("[chat-unread] endpoint missing, using derived fallback", {
          url: requestUrl,
        });
      }
    }
  }

  return await getDerivedChatUnreadSummary();
};

export const getEligibleChatConnections = async () => {
  const response = await api.get("/chat/eligible/");
  return response.data as {
    results: EligibleChatConnection[];
  };
};

export const startOrOpenConversation = async (userId: string) => {
  const response = await api.post(`/chat/start/${userId}/`);
  return response.data as {
    match_id: string;
    created: boolean;
    reused: boolean;
  };
};

export const approveMessageRequest = async (requestId: string) => {
  const response = await api.post(`/chat/requests/${requestId}/approve/`);
  invalidateMatchMessagesCache(response.data?.match_id || null);
  invalidateDerivedChatUnreadFallbackCache();
  return response.data as { approved: boolean; match_id: string };
};

export const rejectMessageRequest = async (requestId: string) => {
  const response = await api.post(`/chat/requests/${requestId}/reject/`);
  invalidateDerivedChatUnreadFallbackCache();
  return response.data as { rejected: boolean };
};

/**
 * Soft-delete a message.
 * mode "me"       — hides the message only for the current user.
 * mode "everyone" — sender only; replaces the message with a tombstone for both parties.
 */
export const deleteMessage = async (
  matchId: string,
  messageId: string,
  mode: "me" | "everyone"
): Promise<{ deleted: boolean }> => {
  const response = await api.post(
    `/chat/${matchId}/messages/${messageId}/delete/`,
    { mode }
  );
  invalidateMatchMessagesCache(matchId);
  return response.data as { deleted: boolean };
};
