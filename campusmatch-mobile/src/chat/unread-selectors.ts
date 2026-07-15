import { MessageRequest } from "@/src/api/chat";

export type MatchUnreadLike = {
  unread_count?: number | null;
};

export type UnreadCounts = {
  chatUnreadCount: number;
  groupUnreadCount: number;
  messageRequestUnreadCount: number;
  totalUnreadCount: number;
};

function clampNonNegative(value: number) {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function getChatUnreadCount(matches: MatchUnreadLike[]) {
  return matches.reduce((sum, item) => sum + clampNonNegative(Number(item.unread_count || 0)), 0);
}

export function getMessageRequestUnreadCount(
  requests: Pick<MessageRequest, "status">[]
) {
  return requests.reduce((sum, request) => {
    return request.status === "pending" ? sum + 1 : sum;
  }, 0);
}

export function buildUnreadCounts(params: {
  matches: MatchUnreadLike[];
  requests: Pick<MessageRequest, "status">[];
  groupUnreadCount?: number;
}): UnreadCounts {
  const chatUnreadCount = getChatUnreadCount(params.matches || []);
  const groupUnreadCount = clampNonNegative(Number(params.groupUnreadCount || 0));
  const messageRequestUnreadCount = getMessageRequestUnreadCount(params.requests || []);

  return {
    chatUnreadCount,
    groupUnreadCount,
    messageRequestUnreadCount,
    totalUnreadCount: chatUnreadCount + groupUnreadCount + messageRequestUnreadCount,
  };
}

export function formatUnreadBadgeCount(totalUnreadCount: number) {
  const safe = clampNonNegative(totalUnreadCount);
  if (safe > 99) return "99+";
  if (safe <= 0) return "";
  return String(safe);
}
