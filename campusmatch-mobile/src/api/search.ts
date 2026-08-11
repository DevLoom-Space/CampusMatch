import { api } from "./client";

export type PeopleSearchResult = {
  id: string;
  user_id: string;
  display_name: string;
  full_name?: string | null;
  username?: string | null;
  display_handle?: string | null;
  campus?: string | null;
  campus_name?: string | null;
  primary_photo?: string | null;
  follows_me?: boolean;
  is_following?: boolean;
  is_matched?: boolean;
  is_verified?: boolean;
  is_premium?: boolean;
  is_same_campus?: boolean;
  recent_searched_at?: number | null;
};

export type PeopleSearchResponse = {
  count: number;
  next: string | null;
  previous: string | null;
  results: PeopleSearchResult[];
};

/**
 * Filters that narrow a people search. All are optional and independent.
 *
 * `sameCampusOnly` deliberately has no campus picker behind it: there is no
 * campus-list endpoint, and for a campus-scoped product "my campus" is the
 * filter that actually matters. The server resolves it from the requesting
 * user's own campus.
 */
export type PeopleSearchFilters = {
  sameCampusOnly: boolean;
  yearOfStudy: string | null;
  major: string;
  verifiedOnly: boolean;
};

export const EMPTY_PEOPLE_SEARCH_FILTERS: PeopleSearchFilters = {
  sameCampusOnly: false,
  yearOfStudy: null,
  major: "",
  verifiedOnly: false,
};

export function countActivePeopleSearchFilters(filters: PeopleSearchFilters): number {
  let count = 0;
  if (filters.sameCampusOnly) count += 1;
  if (filters.yearOfStudy) count += 1;
  if (filters.major.trim()) count += 1;
  if (filters.verifiedOnly) count += 1;
  return count;
}

export function hasActivePeopleSearchFilters(filters: PeopleSearchFilters): boolean {
  return countActivePeopleSearchFilters(filters) > 0;
}

/**
 * Stable string form of the active filters. Used for cache keys, in-flight
 * request keys, and effect dependencies, so every one of those stays in sync
 * with the filters actually applied.
 */
export function buildPeopleSearchFilterKey(filters: PeopleSearchFilters): string {
  return [
    filters.sameCampusOnly ? "campus:1" : "",
    filters.yearOfStudy ? `year:${filters.yearOfStudy}` : "",
    filters.major.trim() ? `major:${filters.major.trim().toLowerCase()}` : "",
    filters.verifiedOnly ? "verified:1" : "",
  ]
    .filter(Boolean)
    .join("|");
}

type SearchPeopleParams = {
  q: string;
  page?: number;
  page_size?: number;
  filters?: PeopleSearchFilters;
};

type SearchPeopleQueryParams = {
  q: string;
  page: number;
  page_size: number;
  same_campus?: string;
  year_of_study?: string;
  major?: string;
  verified?: string;
};

type SearchPeopleOptions = {
  signal?: AbortSignal;
  force?: boolean;
};

type SearchCacheEntry = {
  data: PeopleSearchResponse;
  fetchedAt: number;
};

const SEARCH_CACHE_TTL_MS = 10000;
const peopleSearchCache = new Map<string, SearchCacheEntry>();

export function clearPeopleSearchCache() {
  peopleSearchCache.clear();
}

function buildSearchKey(params: SearchPeopleParams) {
  return JSON.stringify({
    q: params.q.trim().toLowerCase(),
    page: params.page ?? 1,
    page_size: params.page_size ?? 20,
    // Filters MUST be part of the cache key. Without this, a filtered and an
    // unfiltered request for the same term share a cache entry, and toggling a
    // filter silently returns the previous unfiltered results for the whole
    // TTL window.
    filters: buildPeopleSearchFilterKey(params.filters ?? EMPTY_PEOPLE_SEARCH_FILTERS),
  });
}

function buildRequestQueryParams(params: SearchPeopleParams): SearchPeopleQueryParams {
  const filters = params.filters ?? EMPTY_PEOPLE_SEARCH_FILTERS;
  const queryParams: SearchPeopleQueryParams = {
    q: params.q.trim(),
    page: params.page ?? 1,
    page_size: params.page_size ?? 20,
  };

  // Only send keys that are actually set, so the server never has to
  // distinguish "absent" from "empty string".
  if (filters.sameCampusOnly) queryParams.same_campus = "true";
  if (filters.yearOfStudy) queryParams.year_of_study = filters.yearOfStudy;
  if (filters.major.trim()) queryParams.major = filters.major.trim();
  if (filters.verifiedOnly) queryParams.verified = "true";

  return queryParams;
}

function clonePeopleSearchResult(item: PeopleSearchResult): PeopleSearchResult {
  return { ...item };
}

function clonePeopleSearchResponse(data: PeopleSearchResponse): PeopleSearchResponse {
  return {
    ...data,
    results: data.results.map(clonePeopleSearchResult),
  };
}

export function isSearchRequestCanceled(error: unknown) {
  return !!(
    error &&
    typeof error === "object" &&
    "code" in error &&
    (error as { code?: string }).code === "ERR_CANCELED"
  );
}

export async function searchPeople(
  params: SearchPeopleParams,
  options?: SearchPeopleOptions
): Promise<PeopleSearchResponse> {
  const cacheKey = buildSearchKey(params);
  const cached = peopleSearchCache.get(cacheKey);
  if (!options?.force && cached && Date.now() - cached.fetchedAt <= SEARCH_CACHE_TTL_MS) {
    return clonePeopleSearchResponse(cached.data);
  }

  const response = await api.get("/search/users/", {
    params: buildRequestQueryParams(params),
    signal: options?.signal,
  });
  const data = (response?.data || {}) as PeopleSearchResponse;
  const normalized = {
    count: typeof data.count === "number" ? data.count : 0,
    next: typeof data.next === "string" ? data.next : null,
    previous: typeof data.previous === "string" ? data.previous : null,
    results: Array.isArray(data.results) ? data.results : [],
  };

  peopleSearchCache.set(cacheKey, {
    data: normalized,
    fetchedAt: Date.now(),
  });

  return clonePeopleSearchResponse(normalized);
}