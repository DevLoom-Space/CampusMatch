import { create } from "zustand";
import { getChatUnreadSummary } from "@/src/api/chat";
import type { ChatUnreadSummary } from "@/src/api/chat";
import { useAuthStore } from "@/src/api/store/authStore";

const CHAT_UNREAD_REFRESH_MIN_INTERVAL_MS = 8000;
const CHAT_UNREAD_INCREMENT_DEDUPE_WINDOW_MS = 300;

let unreadRefreshInFlight:
  | {
      userId: string;
      promise: Promise<void>;
    }
  | null = null;

type ChatUnreadState = {
  userId: string | null;
  unreadByMatchId: Record<string, number>;
  lastIncrementAtByMatchId: Record<string, number>;
  chatUnreadCount: number;
  groupUnreadCount: number;
  messageRequestUnreadCount: number;
  totalUnreadCount: number;
  lastSyncedAt: number | null;
  incrementUnread: (matchId: string, by?: number) => void;
  clearUnread: (matchId: string) => void;
  setUnread: (matchId: string, count: number) => void;
  hydrateUnread: (
    summary: ChatUnreadSummary,
    options?: { reason?: string }
  ) => void;
  setFromSummary: (
    summary: ChatUnreadSummary,
    options?: { reason?: string }
  ) => void;
  setGroupUnreadCount: (count: number) => void;
  markConversationRead: (matchId: string) => void;
  clearChatUnreadState: (reason?: string) => void;
  refreshUnread: (userId?: string | null, reason?: string) => Promise<void>;
};

function clampNonNegative(value: number) {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function toUnreadMap(input: Record<string, number> | null | undefined) {
  return Object.fromEntries(
    Object.entries(input || {}).map(([matchId, count]) => [
      String(matchId),
      clampNonNegative(Number(count || 0)),
    ])
  );
}

function getTotalFromParts(params: {
  chatUnreadCount: number;
  groupUnreadCount: number;
  messageRequestUnreadCount: number;
}) {
  return clampNonNegative(
    params.chatUnreadCount +
      params.groupUnreadCount +
      params.messageRequestUnreadCount
  );
}

function shouldBypassUnreadThrottle(reason: string) {
  return (
    reason === "manual" ||
    reason === "user_change" ||
    reason === "startup" ||
    reason === "app_active" ||
    reason === "app_resume" ||
    reason.startsWith("push:")
  );
}

function areUnreadMapsEqual(
  left: Record<string, number>,
  right: Record<string, number>
) {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) {
    return false;
  }

  return leftKeys.every((key) => left[key] === right[key]);
}

export const useChatUnreadStore = create<ChatUnreadState>((set, get) => ({
  userId: null,
  unreadByMatchId: {},
  lastIncrementAtByMatchId: {},
  chatUnreadCount: 0,
  groupUnreadCount: 0,
  messageRequestUnreadCount: 0,
  totalUnreadCount: 0,
  lastSyncedAt: null,

  incrementUnread: (matchId, by = 1) => {
    const safeMatchId = String(matchId || "");
    const incrementBy = clampNonNegative(Number(by || 0));
    if (!safeMatchId || incrementBy <= 0) {
      return;
    }

    set((state) => {
      const now = Date.now();
      const lastIncrementAt = clampNonNegative(
        state.lastIncrementAtByMatchId[safeMatchId] || 0
      );
      if (
        lastIncrementAt > 0 &&
        now - lastIncrementAt < CHAT_UNREAD_INCREMENT_DEDUPE_WINDOW_MS
      ) {
        return state;
      }

      const currentUnread = clampNonNegative(state.unreadByMatchId[safeMatchId] || 0);
      const nextUnread = currentUnread + incrementBy;
      const unreadByMatchId = {
        ...state.unreadByMatchId,
        [safeMatchId]: nextUnread,
      };
      const lastIncrementAtByMatchId = {
        ...state.lastIncrementAtByMatchId,
        [safeMatchId]: now,
      };
      const chatUnreadCount = clampNonNegative(state.chatUnreadCount + incrementBy);
      const totalUnreadCount = getTotalFromParts({
        chatUnreadCount,
        groupUnreadCount: state.groupUnreadCount,
        messageRequestUnreadCount: state.messageRequestUnreadCount,
      });

      return {
        unreadByMatchId,
        lastIncrementAtByMatchId,
        chatUnreadCount,
        totalUnreadCount,
      };
    });
  },

  clearUnread: (matchId) => {
    set((state) => {
      const unreadForMatch = clampNonNegative(
        state.unreadByMatchId[String(matchId)] || 0
      );
      if (unreadForMatch <= 0) {
        return state;
      }

      const unreadByMatchId = {
        ...state.unreadByMatchId,
        [String(matchId)]: 0,
      };
      const lastIncrementAtByMatchId = {
        ...state.lastIncrementAtByMatchId,
      };
      delete lastIncrementAtByMatchId[String(matchId)];
      const chatUnreadCount = Math.max(
        0,
        state.chatUnreadCount - unreadForMatch
      );
      const totalUnreadCount = getTotalFromParts({
        chatUnreadCount,
        groupUnreadCount: state.groupUnreadCount,
        messageRequestUnreadCount: state.messageRequestUnreadCount,
      });

      return {
        unreadByMatchId,
        lastIncrementAtByMatchId,
        chatUnreadCount,
        totalUnreadCount,
      };
    });
  },

  setUnread: (matchId, count) => {
    const safeMatchId = String(matchId || "");
    if (!safeMatchId) {
      return;
    }

    set((state) => {
      const currentUnread = clampNonNegative(state.unreadByMatchId[safeMatchId] || 0);
      const nextUnread = clampNonNegative(count);
      if (currentUnread === nextUnread) {
        return state;
      }

      const unreadByMatchId = {
        ...state.unreadByMatchId,
        [safeMatchId]: nextUnread,
      };
      const chatUnreadCount = clampNonNegative(
        state.chatUnreadCount - currentUnread + nextUnread
      );
      const totalUnreadCount = getTotalFromParts({
        chatUnreadCount,
        groupUnreadCount: state.groupUnreadCount,
        messageRequestUnreadCount: state.messageRequestUnreadCount,
      });

      return {
        unreadByMatchId,
        chatUnreadCount,
        totalUnreadCount,
      };
    });
  },

  hydrateUnread: (summary, options) => {
    const unreadByMatchId = toUnreadMap(summary.unread_by_match_id);
    const chatUnreadCount = clampNonNegative(summary.chat_unread_count);
    const groupUnreadCount = clampNonNegative(summary.group_unread_count);
    const messageRequestUnreadCount = clampNonNegative(
      summary.message_request_unread_count
    );
    const totalUnreadCount = getTotalFromParts({
      chatUnreadCount,
      groupUnreadCount,
      messageRequestUnreadCount,
    });
    const nextUserId = String(summary.user_id || "");

    set((state) => {
      if (
        state.userId === nextUserId &&
        state.chatUnreadCount === chatUnreadCount &&
        state.groupUnreadCount === groupUnreadCount &&
        state.messageRequestUnreadCount === messageRequestUnreadCount &&
        state.totalUnreadCount === totalUnreadCount &&
        areUnreadMapsEqual(state.unreadByMatchId, unreadByMatchId)
      ) {
        return state;
      }

      return {
        userId: nextUserId,
        unreadByMatchId,
        lastIncrementAtByMatchId: {},
        chatUnreadCount,
        groupUnreadCount,
        messageRequestUnreadCount,
        totalUnreadCount,
        lastSyncedAt: Date.now(),
      };
    });
  },

  setFromSummary: (summary, options) => {
    get().hydrateUnread(summary, options);
  },

  setGroupUnreadCount: (count) => {
    set((state) => {
      const groupUnreadCount = clampNonNegative(count);
      const totalUnreadCount = getTotalFromParts({
        chatUnreadCount: state.chatUnreadCount,
        groupUnreadCount,
        messageRequestUnreadCount: state.messageRequestUnreadCount,
      });

      return {
        groupUnreadCount,
        totalUnreadCount,
      };
    });
  },

  markConversationRead: (matchId) => {
    get().clearUnread(matchId);
  },

  clearChatUnreadState: (reason = "manual_clear") => {
    unreadRefreshInFlight = null;
    set({
      userId: null,
      unreadByMatchId: {},
      lastIncrementAtByMatchId: {},
      chatUnreadCount: 0,
      groupUnreadCount: 0,
      messageRequestUnreadCount: 0,
      totalUnreadCount: 0,
      lastSyncedAt: null,
    });
  },

  refreshUnread: async (userId = null, reason = "manual") => {
    const requestUserId = userId ?? useAuthStore.getState().authUserId;
    if (!requestUserId) {
      return;
    }

    const state = get();
    if (
      !shouldBypassUnreadThrottle(reason) &&
      state.userId === requestUserId &&
      state.lastSyncedAt &&
      Date.now() - state.lastSyncedAt < CHAT_UNREAD_REFRESH_MIN_INTERVAL_MS
    ) {
      return;
    }

    if (unreadRefreshInFlight?.userId === requestUserId) {
      return unreadRefreshInFlight.promise;
    }

    const refreshPromise = (async () => {
      try {
        const summary = await getChatUnreadSummary();
        const activeUserId = useAuthStore.getState().authUserId;
        const summaryUserId = String(summary.user_id || "");

        if (activeUserId !== requestUserId || summaryUserId !== requestUserId) {
          return;
        }

        get().hydrateUnread(summary, { reason });
      } catch (error) {
        if (__DEV__) {
          console.warn("[chat-unread] refresh failed", {
            reason,
            userId: requestUserId,
            error,
          });
        }
      }
    })().finally(() => {
      if (unreadRefreshInFlight?.userId === requestUserId) {
        unreadRefreshInFlight = null;
      }
    });

    unreadRefreshInFlight = {
      userId: requestUserId,
      promise: refreshPromise,
    };

    return refreshPromise;
  },
}));
