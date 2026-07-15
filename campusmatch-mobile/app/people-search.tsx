import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useRouter } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { AppPalette, THEME_BG } from "@/constants/palette";
import { UserSearchResultItem } from "@/components/search/user-search-result-item";
import { getDiscoveryFeed, type DiscoveryProfileResult } from "@/src/api/discovery";
import { preloadProfileTimelinePosts } from "@/src/api/posts";
import {
  isSearchRequestCanceled,
  searchPeople,
  type PeopleSearchResult,
} from "@/src/api/search";
import {
  clearRecentPeopleSearches,
  loadRecentPeopleSearches,
  removeRecentPeopleSearch,
  saveRecentPeopleSearch,
} from "@/src/search/recent-people-searches";
import { goBackOrFallback } from "@/src/navigation/go-back";
import { useFollowStateStore } from "@/src/social/follow-state-store";

const COLORS = {
  primary: AppPalette.brand.primary,
  text: AppPalette.text.primary,
  lightText: AppPalette.text.secondary,
};

const SEARCH_DEBOUNCE_MS = 340;
const PAGE_SIZE = 20;
const SUGGESTED_PAGE_SIZE = 8;

function mapDiscoveryProfileToSearchResult(
  profile: DiscoveryProfileResult
): PeopleSearchResult {
  return {
    id: profile.id,
    user_id: profile.user_id,
    display_name: profile.full_name || profile.username || "CampusMatch Member",
    full_name: profile.full_name,
    username: profile.username ?? null,
    display_handle: profile.display_handle ?? null,
    campus: profile.campus ?? null,
    campus_name: profile.campus ?? null,
    primary_photo: profile.primary_photo ?? null,
    follows_me: !!profile.follows_me,
    is_following: !!profile.is_following,
    is_matched: false,
    is_verified: !!profile.is_verified,
    is_premium: !!profile.is_premium,
    is_same_campus: !!profile.is_same_campus,
  };
}

function dedupePeople(items: PeopleSearchResult[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = String(item.user_id || item.id || "");
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function formatRecentSearchTime(timestamp?: number | null) {
  if (!timestamp || !Number.isFinite(timestamp)) return "Searched recently";

  const deltaMs = Date.now() - timestamp;
  if (deltaMs < 60 * 1000) return "Searched just now";
  if (deltaMs < 60 * 60 * 1000) {
    const minutes = Math.max(1, Math.round(deltaMs / (60 * 1000)));
    return `Searched ${minutes}m ago`;
  }
  if (deltaMs < 24 * 60 * 60 * 1000) {
    const hours = Math.max(1, Math.round(deltaMs / (60 * 60 * 1000)));
    return `Searched ${hours}h ago`;
  }
  if (deltaMs < 48 * 60 * 60 * 1000) return "Searched yesterday";
  const days = Math.max(2, Math.round(deltaMs / (24 * 60 * 60 * 1000)));
  return `Searched ${days}d ago`;
}

export default function PeopleSearchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const inputRef = useRef<TextInput | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const latestRequestKeyRef = useRef("");

  const seedFollowStates = useFollowStateStore((state) => state.seedFollowStates);

  const [query, setQuery] = useState("");
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [resolvedQuery, setResolvedQuery] = useState("");
  const [results, setResults] = useState<PeopleSearchResult[]>([]);
  const [recentSearches, setRecentSearches] = useState<PeopleSearchResult[]>([]);
  const [suggestedPeople, setSuggestedPeople] = useState<PeopleSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingSuggestions, setLoadingSuggestions] = useState(true);
  const [error, setError] = useState("");
  const [hasNext, setHasNext] = useState(false);
  const [page, setPage] = useState(1);

  const normalizedQuery = query.trim();

  const hydrateRecentSearches = useCallback(async () => {
    const stored = await loadRecentPeopleSearches();
    setRecentSearches(stored);
    seedFollowStates(
      Object.fromEntries(stored.map((item) => [item.user_id, !!item.is_following]))
    );
  }, [seedFollowStates]);

  const loadSuggestedPeople = useCallback(async () => {
    try {
      setLoadingSuggestions(true);
      const response = await getDiscoveryFeed(
        {
          page: 1,
          page_size: SUGGESTED_PAGE_SIZE,
          context: "home_inline",
        },
        { ttlMs: 30000 }
      );

      const mapped = dedupePeople(
        (response.results || []).map((item) =>
          mapDiscoveryProfileToSearchResult(item as DiscoveryProfileResult)
        )
      );

      setSuggestedPeople(mapped);
      seedFollowStates(
        Object.fromEntries(mapped.map((item) => [item.user_id, !!item.is_following]))
      );
    } catch {
      setSuggestedPeople([]);
    } finally {
      setLoadingSuggestions(false);
    }
  }, [seedFollowStates]);

  const fetchResults = useCallback(
    async (
      nextQuery: string,
      targetPage: number,
      mode: "reset" | "append",
      options?: { force?: boolean }
    ) => {
      const trimmedQuery = nextQuery.trim();
      if (!trimmedQuery) {
        abortControllerRef.current?.abort();
        setResults([]);
        setResolvedQuery("");
        setHasNext(false);
        setPage(1);
        setLoading(false);
        setLoadingMore(false);
        setError("");
        return;
      }

      const requestKey = `${trimmedQuery.toLowerCase()}::${targetPage}`;
      latestRequestKeyRef.current = requestKey;

      if (mode === "reset") {
        abortControllerRef.current?.abort();
        abortControllerRef.current = new AbortController();
        setLoading(true);
        setLoadingMore(false);
        setError("");
        if (trimmedQuery !== resolvedQuery || options?.force) {
          setResults([]);
          setHasNext(false);
          setPage(1);
        }
      } else {
        abortControllerRef.current = new AbortController();
        setLoadingMore(true);
      }

      try {
        const response = await searchPeople(
          {
            q: trimmedQuery,
            page: targetPage,
            page_size: PAGE_SIZE,
          },
          {
            signal: abortControllerRef.current.signal,
            force: !!options?.force,
          }
        );

        if (latestRequestKeyRef.current !== requestKey) return;

        let nextResults: PeopleSearchResult[] = response.results;
        setResults((current) => {
          nextResults =
            mode === "reset"
              ? response.results
              : dedupePeople([...current, ...response.results]);
          return nextResults;
        });
        setResolvedQuery(trimmedQuery);
        setHasNext(!!response.next);
        setPage(targetPage);
        setError("");
        seedFollowStates(
          Object.fromEntries(nextResults.map((item) => [item.user_id, !!item.is_following]))
        );
      } catch (errorValue) {
        if (isSearchRequestCanceled(errorValue)) return;
        if (latestRequestKeyRef.current !== requestKey) return;
        setResolvedQuery(trimmedQuery);
        setResults([]);
        setHasNext(false);
        setPage(1);
        setError("We could not load people right now.");
      } finally {
        if (latestRequestKeyRef.current === requestKey) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [resolvedQuery, seedFollowStates]
  );

  const openProfile = useCallback(
    async (item: PeopleSearchResult) => {
      const nextRecents = await saveRecentPeopleSearch(item);
      setRecentSearches(nextRecents);
      void preloadProfileTimelinePosts(item.user_id, 1, 8, "posts");
      router.push({
        pathname: "/profile/[userId]",
        params: { userId: item.user_id, source: "people_search" },
      } as any);
    },
    [router]
  );

  const clearSearch = useCallback(() => {
    abortControllerRef.current?.abort();
    setQuery("");
    setResolvedQuery("");
    setResults([]);
    setHasNext(false);
    setPage(1);
    setError("");
    setLoading(false);
    setLoadingMore(false);
  }, []);

  const clearRecent = useCallback(async () => {
    await clearRecentPeopleSearches();
    setRecentSearches([]);
  }, []);

  const removeRecent = useCallback(async (item: PeopleSearchResult) => {
    const nextRecents = await removeRecentPeopleSearch(item.user_id);
    setRecentSearches(nextRecents);
  }, []);

  const handleSubmit = useCallback(() => {
    if (!normalizedQuery) return;
    void fetchResults(normalizedQuery, 1, "reset", { force: true });
  }, [fetchResults, normalizedQuery]);

  const loadMore = useCallback(() => {
    if (!normalizedQuery || loading || loadingMore || !hasNext) return;
    void fetchResults(normalizedQuery, page + 1, "append");
  }, [fetchResults, hasNext, loading, loadingMore, normalizedQuery, page]);

  useFocusEffect(
    useCallback(() => {
      void hydrateRecentSearches();
      const focusTimer = setTimeout(() => inputRef.current?.focus(), 80);
      return () => clearTimeout(focusTimer);
    }, [hydrateRecentSearches])
  );

  useEffect(() => {
    void loadSuggestedPeople();

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
      abortControllerRef.current?.abort();
    };
  }, [loadSuggestedPeople]);

  useEffect(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    if (!normalizedQuery) {
      abortControllerRef.current?.abort();
      setResolvedQuery("");
      setResults([]);
      setHasNext(false);
      setPage(1);
      setError("");
      setLoading(false);
      setLoadingMore(false);
      return;
    }

    debounceRef.current = setTimeout(() => {
      void fetchResults(normalizedQuery, 1, "reset");
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, [fetchResults, normalizedQuery]);

  const showIdleState = !normalizedQuery;
  const showLoadingState = !!normalizedQuery && loading && resolvedQuery !== normalizedQuery;
  const showEmptyState =
    !!normalizedQuery &&
    !loading &&
    !error &&
    resolvedQuery === normalizedQuery &&
    results.length === 0;
  const showResults = !!normalizedQuery && results.length > 0;
  const resultsHeaderLabel = useMemo(() => {
    if (!showResults) return "";
    const countLabel = hasNext ? `${results.length}+` : `${results.length}`;
    return `${countLabel} ${results.length === 1 && !hasNext ? "person" : "people"} found`;
  }, [hasNext, results.length, showResults]);

  const renderResultItem = useCallback(
    ({ item }: { item: PeopleSearchResult }) => (
      <UserSearchResultItem item={item} onPress={openProfile} />
    ),
    [openProfile]
  );

  const renderResultsHeader = useCallback(() => {
    if (!showResults) return null;

    return (
      <View style={styles.resultsHeader}>
        <View style={styles.resultsHeaderTextBlock}>
          <Text style={styles.resultsHeaderTitle}>People</Text>
          <Text style={styles.resultsHeaderSubtitle} numberOfLines={1}>
            {resultsHeaderLabel} for &quot;{resolvedQuery}&quot;
          </Text>
        </View>
        <View style={styles.resultsHeaderPill}>
          <MaterialIcons name="travel-explore" size={13} color={AppPalette.brand.accentPurple} />
          <Text style={styles.resultsHeaderPillText}>Global search</Text>
        </View>
      </View>
    );
  }, [resolvedQuery, resultsHeaderLabel, showResults]);

  const idleScrollContent = useMemo(() => {
    return (
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        contentContainerStyle={styles.idleScrollContent}
        showsVerticalScrollIndicator={false}
      >
        {recentSearches.length > 0 ? (
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionTitleWrap}>
                  <MaterialIcons name="history" size={16} color={AppPalette.brand.accentPurple} />
                <Text style={styles.sectionTitle}>Recent searches</Text>
              </View>
              <Pressable onPress={() => void clearRecent()} hitSlop={8}>
                <Text style={styles.sectionAction}>Clear all</Text>
              </Pressable>
            </View>

            <View style={styles.resultsColumn}>
              {recentSearches.map((item) => (
                <UserSearchResultItem
                  key={`recent-${item.user_id}`}
                  item={item}
                  onPress={openProfile}
                  showFollowButton={false}
                  footerLabel={formatRecentSearchTime(item.recent_searched_at)}
                  onRemove={removeRecent}
                />
              ))}
            </View>
          </View>
        ) : null}

        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleWrap}>
              <MaterialIcons name="auto-awesome" size={16} color={AppPalette.brand.accentPurple} />
              <Text style={styles.sectionTitle}>Suggested people</Text>
            </View>
          </View>

          {loadingSuggestions ? (
            <View style={styles.inlineLoadingRow}>
              <ActivityIndicator size="small" color={COLORS.primary} />
              <Text style={styles.inlineLoadingText}>Loading suggestions...</Text>
            </View>
          ) : suggestedPeople.length > 0 ? (
            <View style={styles.resultsColumn}>
              {suggestedPeople.map((item) => (
                <UserSearchResultItem
                  key={`suggested-${item.user_id}`}
                  item={item}
                  onPress={openProfile}
                />
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>
    );
  }, [clearRecent, loadingSuggestions, openProfile, recentSearches, removeRecent, suggestedPeople]);

  return (
    <AuroraBackground variant="romantic">
      <View
        style={[
          styles.container,
          {
            paddingTop: Math.max(insets.top + 6, 12),
            paddingBottom: insets.bottom + 10,
          },
        ]}
      >
        <View style={styles.searchBarRow}>
          <Pressable
            style={styles.backButton}
            onPress={() =>
              goBackOrFallback({
                signedInFallback: "/(tabs)/explore",
                signedOutFallback: "/login",
              })
            }
            hitSlop={{ top: 14, right: 14, bottom: 14, left: 14 }}
          >
            <MaterialIcons
              name="arrow-back-ios-new"
              size={18}
              color={AppPalette.brand.primaryDark}
            />
          </Pressable>

          <View
            style={[
              styles.searchBarSurface,
              (isInputFocused || !!normalizedQuery) && styles.searchBarSurfaceActive,
            ]}
          >
            <View style={styles.searchBarInner}>
              <MaterialIcons name="search" size={18} color={AppPalette.text.secondary} />
              <TextInput
                ref={inputRef}
                style={styles.searchInput}
                placeholder="Search name or @username"
                placeholderTextColor={AppPalette.text.muted}
                value={query}
                onChangeText={setQuery}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
                onSubmitEditing={handleSubmit}
                onFocus={() => setIsInputFocused(true)}
                onBlur={() => setIsInputFocused(false)}
                accessibilityLabel="Search CampusMatch people"
              />
              {loading && normalizedQuery ? (
                <ActivityIndicator size="small" color={COLORS.primary} />
              ) : query ? (
                <Pressable style={styles.clearButton} onPress={clearSearch} hitSlop={8}>
                  <MaterialIcons name="close" size={18} color={AppPalette.text.secondary} />
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>

        {error && !showResults ? <Text style={styles.errorBanner}>{error}</Text> : null}
        <Text style={styles.globalHintText}>Search people across CampusMatch</Text>

        {showIdleState ? (
          idleScrollContent
        ) : showLoadingState ? (
          <View style={styles.inlineLoadingRow}>
            <ActivityIndicator size="small" color={COLORS.primary} />
            <Text style={styles.inlineLoadingText}>Searching CampusMatch...</Text>
          </View>
        ) : showEmptyState ? (
          <View style={styles.centerState}>
            <Text style={styles.emptyTitle}>No people found</Text>
            <Text style={styles.stateText}>
              Try another name or @username.
            </Text>
          </View>
        ) : (
          <FlatList
            data={results}
            keyExtractor={(item) => item.user_id || item.id}
            renderItem={renderResultItem}
            contentContainerStyle={styles.resultsListContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            onEndReached={loadMore}
            onEndReachedThreshold={0.45}
            ItemSeparatorComponent={() => <View style={styles.itemGap} />}
            ListHeaderComponent={renderResultsHeader}
            ListFooterComponent={
              loadingMore ? (
                <View style={styles.footerLoader}>
                  <ActivityIndicator size="small" color={COLORS.primary} />
                </View>
              ) : error ? (
                <Text style={styles.inlineErrorText}>{error}</Text>
              ) : null
            }
          />
        )}
      </View>
    </AuroraBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 18,
    backgroundColor: THEME_BG,
  },
  searchBarRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 14,
  },
  backButton: {
    height: 38,
    width: 38,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
  },
  searchBarSurface: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: "#F3F4F7",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  searchBarSurfaceActive: {
    backgroundColor: "#EDEFF4",
  },
  searchBarInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: COLORS.text,
    paddingVertical: 2,
  },
  clearButton: {
    height: 24,
    width: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  errorBanner: {
    fontSize: 13,
    color: AppPalette.state.danger,
    marginBottom: 8,
  },
  globalHintText: {
    fontSize: 12,
    color: AppPalette.text.secondary,
    marginBottom: 12,
    paddingHorizontal: 2,
  },
  idleScrollContent: {
    paddingBottom: 28,
    gap: 14,
    backgroundColor: THEME_BG,
  },
  sectionBlock: {
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitleWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.text,
  },
  sectionAction: {
    fontSize: 13,
    fontWeight: "600",
    color: AppPalette.brand.accentPurple,
  },
  resultsColumn: {
    gap: 0,
  },
  inlineLoadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
  },
  inlineLoadingText: {
    fontSize: 13,
    color: COLORS.lightText,
  },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 28,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: COLORS.text,
  },
  stateText: {
    fontSize: 13,
    color: COLORS.lightText,
    textAlign: "center",
  },
  resultsListContent: {
    paddingBottom: 28,
    backgroundColor: THEME_BG,
  },
  resultsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 12,
    paddingHorizontal: 2,
  },
  resultsHeaderTextBlock: {
    flex: 1,
    gap: 2,
  },
  resultsHeaderTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text,
  },
  resultsHeaderSubtitle: {
    fontSize: 12,
    color: COLORS.lightText,
  },
  resultsHeaderPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: AppPalette.brand.primarySoft,
    borderWidth: 1,
    borderColor: "rgba(108, 92, 231, 0.22)",
  },
  resultsHeaderPillText: {
    fontSize: 11,
    fontWeight: "700",
    color: AppPalette.brand.accentPurple,
  },
  itemGap: {
    height: 0,
  },
  footerLoader: {
    paddingVertical: 18,
    alignItems: "center",
  },
  inlineErrorText: {
    paddingVertical: 12,
    fontSize: 13,
    color: AppPalette.state.danger,
    textAlign: "center",
  },
});
