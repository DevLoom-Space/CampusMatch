export function getStoryOwnerLabel({
  authorId,
  authorName,
  currentUserId,
  selfLabel = "My status",
}: {
  authorId?: string | null;
  authorName?: string | null;
  currentUserId?: string | null;
  selfLabel?: string;
}) {
  const normalizedAuthorId = String(authorId || "");
  const normalizedCurrentUserId = String(currentUserId || "");

  if (
    normalizedAuthorId.length > 0 &&
    normalizedCurrentUserId.length > 0 &&
    normalizedAuthorId === normalizedCurrentUserId
  ) {
    return selfLabel;
  }

  const trimmedName = typeof authorName === "string" ? authorName.trim() : "";
  return trimmedName || "Student";
}
