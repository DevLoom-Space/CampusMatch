export function getOpenChatMatchIdFromPath(pathname: string) {
  if (!pathname.startsWith("/chat-thread/")) {
    return null;
  }

  const segments = pathname.split("/").filter(Boolean);
  const matchId = decodeURIComponent(segments[1] || "");
  return matchId || null;
}

export function getChatPushMatchId(
  data: Record<string, unknown> | null | undefined
) {
  const rawMatchId = data?.match_id ?? data?.matchId;
  const matchId = String(rawMatchId || "").trim();
  return matchId || null;
}
