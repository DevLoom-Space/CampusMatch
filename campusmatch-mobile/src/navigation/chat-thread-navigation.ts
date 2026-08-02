import { MutableRefObject } from "react";

import { getOpenChatMatchIdFromPath } from "@/src/navigation/chat-route-helpers";

type RouterLike = {
  push: (target: any) => void;
  replace: (target: any) => void;
};

type LastChatPushNavigation = {
  matchId: string;
  handledAt: number;
} | null;

type OpenChatThreadFromPushParams = {
  matchId: string;
  pathname: string;
  router: RouterLike;
  clearChatUnread: (matchId: string) => void;
  lastChatPushNavigationRef: MutableRefObject<LastChatPushNavigation>;
  dedupeWindowMs: number;
};

export function openChatThreadFromPush({
  matchId,
  pathname,
  router,
  clearChatUnread,
  lastChatPushNavigationRef,
  dedupeWindowMs,
}: OpenChatThreadFromPushParams) {
  const safeMatchId = String(matchId || "").trim();
  if (!safeMatchId) {
    router.push("/(tabs)/chat" as any);
    return false;
  }

  clearChatUnread(safeMatchId);

  const openChatMatchId = getOpenChatMatchIdFromPath(pathname);
  if (openChatMatchId === safeMatchId) {
    return false;
  }

  const now = Date.now();
  const lastNavigation = lastChatPushNavigationRef.current;
  if (
    lastNavigation &&
    lastNavigation.matchId === safeMatchId &&
    now - lastNavigation.handledAt < dedupeWindowMs
  ) {
    return false;
  }

  lastChatPushNavigationRef.current = {
    matchId: safeMatchId,
    handledAt: now,
  };

  const navigationTarget = `/chat-thread/${encodeURIComponent(safeMatchId)}` as any;

  if (openChatMatchId) {
    router.replace(navigationTarget);
    return true;
  }

  router.push(navigationTarget);
  return true;
}
