import { api } from "./client";
import { prepareDiscoveryProfiles } from "../discovery/discovery-feed-helpers";

export type DiscoveryProfileResult = {
  id: string;
  user_id: string;
  username?: string | null;
  display_handle?: string | null;
  full_name: string;
  bio?: string | null;
  gender?: string | null;
  date_of_birth?: string | null;
  age?: number | null;
  major?: string | null;
  year_of_study?: string | null;
  campus?: string | null;
  primary_photo?: string | null;
  distance_km?: number | null;
  last_active_status?: string | null;
  follows_me?: boolean;
  is_following?: boolean;
  is_verified?: boolean;
  is_premium?: boolean;
  is_same_campus?: boolean;
  is_related_campus?: boolean;
  is_same_major?: boolean;
  is_same_year?: boolean;
  recommendation_score?: number;
  served_rank_position?: number;
  served_context?: string;
  recommendation_reason?:
    | "mutual_interest"
    | "same_campus"
    | "premium_active"
    | "verified_profile"
    | "active_recently"
    | string;
};

export type DiscoveryFeedResponse = {
  weekly_drop_active: boolean;
  unlimited_swipes: boolean;
  serving_context?: string;
  limit: number | null;
  used: number;
  remaining: number | null;
  reset_date: string;
  count: number;
  next: string | null;
  previous: string | null;
  results: DiscoveryProfileResult[];
};

export type DiscoveryFeedRequestOptions = {
  force?: boolean;
  ttlMs?: number;
};

type DiscoveryFeedCacheEntry = {
  fetchedAt: number;
  data: DiscoveryFeedResponse;
};

const DEFAULT_DISCOVERY_FEED_CACHE_TTL_MS = 18000;
const discoveryFeedCache = new Map<string, DiscoveryFeedCacheEntry>();
const discoveryFeedInflight = new Map<string, Promise<DiscoveryFeedResponse>>();
let discoveryFeedCacheVersion = 0;

function stableSerialize(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableSerialize(entry)).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableSerialize(record[key])}`)
      .join(",")}}`;
  }

  return JSON.stringify(value ?? null);
}

function buildDiscoveryFeedCacheKey(params?: Record<string, unknown>) {
  return stableSerialize(params || {});
}

function cloneDiscoveryProfile(profile: DiscoveryProfileResult): DiscoveryProfileResult {
  return { ...profile };
}

function cloneDiscoveryFeedResponse(data: DiscoveryFeedResponse): DiscoveryFeedResponse {
  return {
    ...data,
    results: data.results.map(cloneDiscoveryProfile),
  };
}

function normalizeDiscoveryFeedResponse(data: DiscoveryFeedResponse): DiscoveryFeedResponse {
  const normalizedResults = prepareDiscoveryProfiles(
    Array.isArray(data?.results) ? data.results : []
  );

  return {
    ...data,
    next: typeof data?.next === "string" ? data.next : null,
    previous: typeof data?.previous === "string" ? data.previous : null,
    results: normalizedResults,
  };
}

export function invalidateDiscoveryFeedCache() {
  discoveryFeedCacheVersion += 1;
  discoveryFeedCache.clear();
  discoveryFeedInflight.clear();
}

export async function getDiscoveryFeed(
  params?: Record<string, unknown>,
  options?: DiscoveryFeedRequestOptions
) {
  const force = !!options?.force;
  const ttlMs = options?.ttlMs ?? DEFAULT_DISCOVERY_FEED_CACHE_TTL_MS;
  const cacheKey = buildDiscoveryFeedCacheKey(params);
  const cached = discoveryFeedCache.get(cacheKey);

  if (!force && cached && Date.now() - cached.fetchedAt <= ttlMs) {
    return cloneDiscoveryFeedResponse(cached.data);
  }

  const existingRequest = discoveryFeedInflight.get(cacheKey);
  if (existingRequest) {
    return cloneDiscoveryFeedResponse(await existingRequest);
  }

  const requestVersion = discoveryFeedCacheVersion;
  const request = api
    .get("/discovery/feed/", { params })
    .then((response) => {
      const normalized = normalizeDiscoveryFeedResponse(
        response.data as DiscoveryFeedResponse
      );

      if (requestVersion === discoveryFeedCacheVersion) {
        discoveryFeedCache.set(cacheKey, {
          fetchedAt: Date.now(),
          data: normalized,
        });
      }

      return normalized;
    })
    .finally(() => {
      discoveryFeedInflight.delete(cacheKey);
    });

  discoveryFeedInflight.set(cacheKey, request);
  return cloneDiscoveryFeedResponse(await request);
}

export async function likeUser(userId: string) {
  const response = await api.post(`/discovery/like/${userId}/`);
  invalidateDiscoveryFeedCache();
  return response.data as {
    liked: boolean;
    match: boolean;
    message_request_available?: boolean;
    swipes_left: number | null;
  };
}

export async function passUser(userId: string) {
  const response = await api.post(`/discovery/pass/${userId}/`);
  invalidateDiscoveryFeedCache();
  return response.data as {
    passed: boolean;
    swipes_left: number | null;
  };
}

export async function followUser(userId: string) {
  const response = await api.post(`/discovery/follow/${userId}/`);
  invalidateDiscoveryFeedCache();
  return response.data;
}

export async function unfollowUser(userId: string) {
  const response = await api.post(`/discovery/unfollow/${userId}/`);
  invalidateDiscoveryFeedCache();
  return response.data;
}

export async function getFollowers(userId: string, params?: Record<string, unknown>) {
  const response = await api.get(`/discovery/followers/${userId}/`, { params });
  return response.data;
}

export async function getFollowing(userId: string) {
  const response = await api.get(`/discovery/following/${userId}/`);
  return response.data;
}

export async function viewUserProfile(userId: string) {
  const response = await api.get(`/discovery/profile/${userId}/`);
  return response.data;
}

export async function getWhoLikedMe() {
  const response = await api.get("/discovery/likes/me/");
  return response.data as {
    like_count: number;
    results: {
      user_id: string | null;
      full_name: string;
      primary_photo: string | null;
      blurred: boolean;
      age?: number | null;
      campus?: string | null;
      is_verified?: boolean;
    }[];
  };
}
