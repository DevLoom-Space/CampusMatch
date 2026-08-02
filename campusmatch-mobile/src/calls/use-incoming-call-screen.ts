import { useCallback, useRef } from "react";

import { PUSH_CONFIG } from "@/src/config/notifications";

type RouterLike = {
  push: (target: any) => void;
};

type Params = {
  router: RouterLike;
  pathnameRef: { current: string };
};

export function useIncomingCallScreen({ router, pathnameRef }: Params) {
  const lastIncomingCallNavigationRef = useRef<{
    callId: string;
    handledAt: number;
  } | null>(null);

  const openIncomingCallScreen = useCallback(
    (data: Record<string, unknown>, autoAnswer = false) => {
      const matchId = String(data.match_id || "");
      const callId = String(data.call_id || "");
      const callType =
        String(data.call_type || "voice").toLowerCase() === "video"
          ? "video"
          : "voice";

      if (!matchId || !callId) return;

      const now = Date.now();
      const lastNavigation = lastIncomingCallNavigationRef.current;
      if (
        lastNavigation &&
        lastNavigation.callId === callId &&
        now - lastNavigation.handledAt < PUSH_CONFIG.CALL_NAVIGATION_DEDUPE_MS
      ) {
        return;
      }

      if (pathnameRef.current === `/chat/call/${matchId}`) {
        lastIncomingCallNavigationRef.current = {
          callId,
          handledAt: now,
        };
        return;
      }

      lastIncomingCallNavigationRef.current = {
        callId,
        handledAt: now,
      };

      router.push({
        pathname: "/chat/call/[matchId]",
        params: {
          matchId,
          callId,
          callType,
          direction: "incoming",
          autoAnswer: autoAnswer ? "1" : "0",
          name: String(data.caller_name || "Campus match"),
          photo: String(data.caller_photo || ""),
          verified: String(data.caller_is_verified ? "1" : "0"),
        },
      } as any);
    },
    [router, pathnameRef]
  );

  return {
    openIncomingCallScreen,
  };
}
