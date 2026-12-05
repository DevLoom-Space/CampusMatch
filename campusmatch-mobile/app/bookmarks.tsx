import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppAvatar } from "@/components/ui/app-avatar";
import { AppPalette } from "@/constants/palette";
import { getSavedPosts, savePost, type Post } from "@/src/api/posts";
import { useSavedPostStore } from "@/src/posts/saved-post-store";
import { goBackOrFallback } from "@/src/navigation/go-back";

export default function BookmarksScreen() {
  const insets = useSafeAreaInsets();
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const busyRef = useRef<Set<string>>(new Set());
  const setPostSaved = useSavedPostStore((state) => state.setPostSaved);
  const removeSavedPost = useSavedPostStore((state) => state.removeSavedPost);

  const load = useCallback(async (nextPage: number, replace: boolean) => {
    if (replace) setLoading(true);
    else setLoadingMore(true);
    try {
      const response = await getSavedPosts(nextPage);
      setPosts((current) =>
        replace
          ? response.results
          : [
              ...current,
              ...response.results.filter(
                (post) => !current.some((existing) => existing.id === post.id)
              ),
            ]
      );
      response.results.forEach((post) => setPostSaved(post.id, true));
      setPage(nextPage);
      setHasMore(Boolean(response.next));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [setPostSaved]);

  useEffect(() => {
    void load(1, true);
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load(1, true);
    setRefreshing(false);
  }, [load]);

  const unsave = useCallback(async (postId: string) => {
    if (busyRef.current.has(postId)) return;
    busyRef.current.add(postId);
    setPosts((current) => current.filter((post) => post.id !== postId));
    removeSavedPost(postId);
    try {
      const response = await savePost(postId);
      setPostSaved(postId, response.is_saved);
      if (response.is_saved) {
        await load(1, true);
      }
    } catch {
      await load(1, true);
    } finally {
      busyRef.current.delete(postId);
    }
  }, [load, removeSavedPost, setPostSaved]);

  const openPost = useCallback((post: Post) => {
    router.push({
      pathname: "/(tabs)/home",
      params: {
        focusPostId: post.id,
        openMedia: "1",
      },
    } as any);
  }, []);

  const renderPost = ({ item }: { item: Post }) => {
    const photo = item.photos?.[0]?.image_url;
    return (
      <Pressable
        onPress={() => openPost(item)}
        style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      >
        {photo ? (
          <Image
            source={{ uri: photo }}
            style={styles.cover}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        ) : item.video_url ? (
          <View style={styles.videoCover}>
            <Ionicons name="videocam" size={32} color="#FFFFFF" />
          </View>
        ) : (
          <View style={styles.coverPlaceholder}>
            <MaterialIcons name="photo" size={30} color={AppPalette.text.secondary} />
          </View>
        )}
        <View style={styles.cardFooter}>
          <View style={styles.authorRow}>
            <AppAvatar
              uri={item.author_photo}
              name={item.author_name}
              size={34}
              logKey={`saved-post:${item.id}`}
            />
            <View style={styles.authorText}>
              <Text style={styles.authorName} numberOfLines={1}>{item.author_name}</Text>
              {item.caption ? (
                <Text style={styles.caption} numberOfLines={2}>{item.caption}</Text>
              ) : null}
            </View>
          </View>
          <Pressable
            accessibilityLabel="Remove bookmark"
            onPress={(event) => {
              event.stopPropagation();
              void unsave(item.id);
            }}
            hitSlop={8}
            style={styles.removeButton}
          >
            <Ionicons name="bookmark" size={22} color="#5F4FEC" />
          </Pressable>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={() =>
            goBackOrFallback({
              signedInFallback: "/Profile",
              signedOutFallback: "/login",
            })
          }
          hitSlop={10}
          style={styles.backButton}
        >
          <MaterialIcons name="arrow-back" size={22} color={AppPalette.text.primary} />
        </Pressable>
        <Text style={styles.title}>Bookmarks</Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color={AppPalette.brand.primary} />
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(post) => post.id}
          renderItem={renderPost}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          onEndReached={() => {
            if (!loadingMore && hasMore) void load(page + 1, false);
          }}
          onEndReachedThreshold={0.35}
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Ionicons name="bookmark-outline" size={30} color={AppPalette.brand.primary} />
              </View>
              <Text style={styles.emptyTitle}>No bookmarks yet</Text>
              <Text style={styles.emptyText}>Saved posts will appear here.</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: AppPalette.background.surfaceSoft },
  header: {
    height: 64,
    paddingHorizontal: 14,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "center",
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    flex: 1,
    textAlign: "center",
    color: AppPalette.text.primary,
    fontSize: 18,
    fontWeight: "800",
  },
  headerSpacer: { width: 44 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  listContent: { padding: 14, paddingBottom: 30, gap: 12 },
  card: {
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: AppPalette.background.surfaceSolid,
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
  },
  cardPressed: { opacity: 0.92, transform: [{ scale: 0.995 }] },
  cover: { width: "100%", height: 220 },
  videoCover: {
    width: "100%",
    height: 220,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0B0A12",
  },
  coverPlaceholder: {
    width: "100%",
    height: 220,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: AppPalette.background.surfaceSoft,
  },
  cardFooter: {
    minHeight: 66,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
  },
  authorRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 9 },
  authorText: { flex: 1 },
  authorName: { color: AppPalette.text.primary, fontSize: 14, fontWeight: "800" },
  caption: {
    color: AppPalette.text.secondary,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  removeButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: { alignItems: "center", paddingTop: 120 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: AppPalette.brand.primarySoft,
  },
  emptyTitle: {
    marginTop: 12,
    color: AppPalette.text.primary,
    fontSize: 17,
    fontWeight: "800",
  },
  emptyText: {
    marginTop: 4,
    color: AppPalette.text.secondary,
    fontSize: 13,
  },
});
