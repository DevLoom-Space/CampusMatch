import { useCallback } from "react";

import { getOpenChatMatchIdFromPath } from "@/src/navigation/chat-route-helpers";

type Params = {
  appStateRef: { current: string };
  pathnameRef: { current: string };
};

export function useChatThreadVisibility({ appStateRef, pathnameRef }: Params) {
  return useCallback(
    (matchId: string) => {
      const safeMatchId = String(matchId || "").trim();
      if (!safeMatchId) {
        return false;
      }

      if (appStateRef.current !== "active") {
        return false;
      }

      return getOpenChatMatchIdFromPath(pathnameRef.current || "") === safeMatchId;
    },
    [appStateRef, pathnameRef]
  );
}
