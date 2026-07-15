import AsyncStorage from "@react-native-async-storage/async-storage";
import type { PeopleSearchResult } from "@/src/api/search";

const RECENT_PEOPLE_SEARCHES_KEY = "campusmatch:recent-people-searches";
const MAX_RECENT_PEOPLE_SEARCHES = 8;

function normalizeRecentSearch(item: PeopleSearchResult): PeopleSearchResult | null {
  const userId = String(item.user_id || item.id || "").trim();
  if (!userId) return null;

  return {
    id: String(item.id || userId),
    user_id: userId,
    display_name: item.display_name || item.full_name || item.username || "CampusMatch Member",
    full_name: item.full_name ?? null,
    username: item.username ?? null,
    display_handle: item.display_handle ?? null,
    campus: item.campus ?? null,
    campus_name: item.campus_name ?? null,
    primary_photo: item.primary_photo ?? null,
    follows_me: !!item.follows_me,
    is_following: !!item.is_following,
    is_matched: !!item.is_matched,
    is_verified: !!item.is_verified,
    is_premium: !!item.is_premium,
    is_same_campus: !!item.is_same_campus,
    recent_searched_at:
      typeof item.recent_searched_at === "number" && Number.isFinite(item.recent_searched_at)
        ? item.recent_searched_at
        : Date.now(),
  };
}

export async function loadRecentPeopleSearches(): Promise<PeopleSearchResult[]> {
  try {
    const raw = await AsyncStorage.getItem(RECENT_PEOPLE_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => normalizeRecentSearch(item as PeopleSearchResult))
      .filter(Boolean)
      .sort(
        (a, b) =>
          Number(b?.recent_searched_at || 0) - Number(a?.recent_searched_at || 0)
      ) as PeopleSearchResult[];
  } catch {
    return [];
  }
}

export async function saveRecentPeopleSearch(item: PeopleSearchResult) {
  const normalized = normalizeRecentSearch(item);
  if (!normalized) return [];

  const current = await loadRecentPeopleSearches();
  const next = [
    normalized,
    ...current.filter((entry) => entry.user_id !== normalized.user_id),
  ].slice(0, MAX_RECENT_PEOPLE_SEARCHES);

  await AsyncStorage.setItem(RECENT_PEOPLE_SEARCHES_KEY, JSON.stringify(next));
  return next;
}

export async function removeRecentPeopleSearch(userId: string) {
  const normalizedUserId = String(userId || "").trim();
  if (!normalizedUserId) {
    return loadRecentPeopleSearches();
  }

  const current = await loadRecentPeopleSearches();
  const next = current.filter((entry) => entry.user_id !== normalizedUserId);
  await AsyncStorage.setItem(RECENT_PEOPLE_SEARCHES_KEY, JSON.stringify(next));
  return next;
}

export async function clearRecentPeopleSearches() {
  await AsyncStorage.removeItem(RECENT_PEOPLE_SEARCHES_KEY);
}
