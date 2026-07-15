export type DiscoveryProfileLike = {
  id?: string | number | null;
  user_id?: string | number | null;
  full_name?: string | null;
  campus?: string | null;
  recommendation_score?: number | null;
  served_rank_position?: number | null;
  recommendation_reason?: string | null;
  last_active_status?: string | null;
  follows_me?: boolean | null;
  is_verified?: boolean | null;
  is_premium?: boolean | null;
};

const DISCOVERY_REASON_BOOSTS: Record<string, number> = {
  mutual_interest: 24,
  same_campus: 18,
  premium_active: 14,
  verified_profile: 12,
  active_recently: 10,
};

function toFiniteNumber(value: unknown, fallback = 0) {
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : fallback;
}

function getActivityBoost(lastActiveStatus?: string | null) {
  const normalizedStatus = String(lastActiveStatus || "").trim().toLowerCase();
  if (!normalizedStatus) return 0;
  if (normalizedStatus.includes("online") || normalizedStatus.includes("active now")) {
    return 18;
  }
  if (normalizedStatus.includes("just now")) {
    return 15;
  }
  if (normalizedStatus.includes("today")) {
    return 10;
  }
  if (normalizedStatus.includes("recent")) {
    return 8;
  }
  if (normalizedStatus.includes("yesterday")) {
    return 3;
  }
  return 0;
}

export function getDiscoveryProfileKey(profile?: DiscoveryProfileLike | null) {
  const userId = String(profile?.user_id ?? "").trim();
  if (userId) {
    return userId;
  }

  const fallbackId = String(profile?.id ?? "").trim();
  return fallbackId;
}

export function dedupeDiscoveryProfiles<T extends DiscoveryProfileLike>(items: T[]) {
  const seen = new Set<string>();

  return items.filter((item) => {
    const key = getDiscoveryProfileKey(item);
    if (!key || seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function getDiscoveryRankingScore<T extends DiscoveryProfileLike>(item: T, index: number) {
  const recommendationScore = toFiniteNumber(item.recommendation_score);
  const servedRankPosition = toFiniteNumber(item.served_rank_position, index + 1);
  const reasonBoost =
    DISCOVERY_REASON_BOOSTS[String(item.recommendation_reason || "").trim().toLowerCase()] || 0;
  const followBoost = item.follows_me ? 16 : 0;
  const verifiedBoost = item.is_verified ? 6 : 0;
  const premiumBoost = item.is_premium ? 4 : 0;
  const activityBoost = getActivityBoost(item.last_active_status);

  return (
    recommendationScore * 100 +
    reasonBoost +
    followBoost +
    verifiedBoost +
    premiumBoost +
    activityBoost -
    servedRankPosition * 0.35
  );
}

export function rankDiscoveryProfiles<T extends DiscoveryProfileLike>(items: T[]) {
  return [...items]
    .map((item, index) => ({
      item,
      index,
      score: getDiscoveryRankingScore(item, index),
    }))
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }

      const recommendationDiff =
        toFiniteNumber(right.item.recommendation_score) -
        toFiniteNumber(left.item.recommendation_score);
      if (recommendationDiff !== 0) {
        return recommendationDiff;
      }

      const servedRankDiff =
        toFiniteNumber(left.item.served_rank_position, left.index + 1) -
        toFiniteNumber(right.item.served_rank_position, right.index + 1);
      if (servedRankDiff !== 0) {
        return servedRankDiff;
      }

      return left.index - right.index;
    })
    .map((entry) => entry.item);
}

export function filterDiscoveryProfilesByRecentDecisions<T extends DiscoveryProfileLike>(
  items: T[],
  recentDecisions: Record<string, string | undefined>
) {
  if (!Object.keys(recentDecisions).length) {
    return items;
  }

  return items.filter((item) => !recentDecisions[getDiscoveryProfileKey(item)]);
}

export function mixDiscoveryProfilesByCampus<T extends DiscoveryProfileLike>(items: T[]) {
  const groups = new Map<string, T[]>();

  items.forEach((item) => {
    const campusKey = (item.campus || "Campus Mix").trim() || "Campus Mix";
    const bucket = groups.get(campusKey) || [];
    bucket.push(item);
    groups.set(campusKey, bucket);
  });

  const orderedGroups = Array.from(groups.values())
    .sort((left, right) => right.length - left.length)
    .map((bucket) => [...bucket]);

  const mixed: T[] = [];

  while (orderedGroups.some((bucket) => bucket.length > 0)) {
    orderedGroups.forEach((bucket) => {
      const nextItem = bucket.shift();
      if (nextItem) {
        mixed.push(nextItem);
      }
    });
  }

  return mixed;
}

export function prepareDiscoveryProfiles<T extends DiscoveryProfileLike>(
  items: T[],
  options?: {
    recentDecisions?: Record<string, string | undefined>;
  }
) {
  const deduped = dedupeDiscoveryProfiles(items);
  const filtered = options?.recentDecisions
    ? filterDiscoveryProfilesByRecentDecisions(deduped, options.recentDecisions)
    : deduped;

  return rankDiscoveryProfiles(filtered);
}
