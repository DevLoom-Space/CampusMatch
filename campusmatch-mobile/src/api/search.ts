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

type SearchPeopleParams = {
  q: string;
  page?: number;
  page_size?: number;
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
  });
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
    params,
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
