export type PresenceSnapshot = {
  is_online?: boolean;
  last_seen_at?: string | null;
  last_active_at?: string | null;
  last_seen_visible?: boolean;
} | null;

const formatPresenceTime = (date: Date) =>
  date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });

export const formatLastSeenLabel = (isoDate?: string | null) => {
  if (!isoDate) return null;

  const date = new Date(isoDate);
  if (!Number.isFinite(date.getTime())) {
    return null;
  }

  const now = new Date();
  const timeLabel = formatPresenceTime(date);
  const isSameDay = now.toDateString() === date.toDateString();
  if (isSameDay) {
    return `Today at ${timeLabel}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday = yesterday.toDateString() === date.toDateString();
  if (isYesterday) {
    return `Yesterday at ${timeLabel}`;
  }

  const olderLabel = date.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  return `${olderLabel} at ${timeLabel}`;
};

export const resolvePresenceLabel = (profile?: PresenceSnapshot) => {
  if (profile?.is_online) {
    return "Online";
  }

  if (profile?.last_seen_visible === false) {
    return null;
  }

  return formatLastSeenLabel(
    profile?.last_seen_at || profile?.last_active_at || null
  );
};
