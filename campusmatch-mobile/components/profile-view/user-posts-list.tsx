import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
  useWindowDimensions,
} from "react-native";
import { router } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassCard } from "@/components/ui/glass-card";
import { THEME_BG } from "@/constants/palette";
import { AppAvatar } from "@/components/ui/app-avatar";
import { PostCommentComposer } from "@/components/profile-view/post-comment-composer";
import { PostCommentsList } from "@/components/profile-view/post-comments-list";
import { PostReactionBar } from "@/components/profile-view/post-reaction-bar";
import {
  Comment,
  Post,
  PostReactionCount,
  PostReactionType,
  commentOnPost,
  likePost,
} from "@/src/api/posts";
import { getProfile } from "@/src/api/profile";
import { useAuthStore } from "@/src/api/store/authStore";
import { useKeyboardOffset } from "@/src/keyboard/use-keyboard-offset";
import { preloadProfileTimelinePosts } from "@/src/api/posts";
import {
  mergePostWithEngagement,
  usePostEngagementStore,
} from "@/src/posts/post-engagement-store";
import { ProgressiveImage, buildProgressiveThumbnailUri } from "@/components/ui/progressive-image";

type UserPostsListProps = {
  posts: Post[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  variant?: "profile-grid";
};

const GRID_GAP = 2;
const GRID_COLUMNS = 3;
const COMMENT_PREVIEW_COUNT = 4;
const REACTION_ORDER: PostReactionType[] = ["love", "fire", "laugh", "wow"];

function formatPostTime(isoDate?: string) {
  if (!isoDate) return "";
  const createdMs = new Date(isoDate).getTime();
  const diffMs = Date.now() - createdMs;
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diffMs < hour) {
    const mins = Math.max(1, Math.floor(diffMs / minute));
    return `${mins}m ago`;
  }

  if (diffMs < day) {
    return `${Math.floor(diffMs / hour)}h ago`;
  }

  if (diffMs < day * 7) {
    return `${Math.floor(diffMs / day)}d ago`;
  }

  return new Date(isoDate).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function normalizeReactionCounts(
  reactionCounts?: PostReactionCount[] | null
): PostReactionCount[] {
  const counts = new Map<PostReactionType, number>();

  for (const reaction of REACTION_ORDER) {
    counts.set(reaction, 0);
  }

  (reactionCounts || []).forEach((reaction) => {
    const current = counts.get(reaction.reaction) || 0;
    counts.set(reaction.reaction, current + Math.max(0, reaction.count));
  });

  return REACTION_ORDER.map((reaction) => ({
    reaction,
    count: counts.get(reaction) || 0,
  })).filter((reaction) => reaction.count > 0);
}

function applyOptimisticReaction(
  post: Post,
  requestedReaction: PostReactionType
): Post {
  const currentReaction = post.my_reaction || null;
  const nextReaction =
    currentReaction === requestedReaction ? null : requestedReaction;
  const counts = new Map<PostReactionType, number>();

  for (const reaction of REACTION_ORDER) {
    counts.set(reaction, 0);
  }

  normalizeReactionCounts(post.reaction_counts).forEach((reaction) => {
    counts.set(reaction.reaction, reaction.count);
  });

  if (currentReaction) {
    counts.set(currentReaction, Math.max(0, (counts.get(currentReaction) || 0) - 1));
  }

  if (nextReaction) {
    counts.set(nextReaction, (counts.get(nextReaction) || 0) + 1);
  }

  const reactionCounts = REACTION_ORDER.map((reaction) => ({
    reaction,
    count: counts.get(reaction) || 0,
  })).filter((reaction) => reaction.count > 0);

  const likesCount = reactionCounts.reduce(
    (sum, reaction) => sum + reaction.count,
    0
  );

  return {
    ...post,
    reaction_counts: reactionCounts,
    likes_count: likesCount,
    is_liked: !!nextReaction,
    my_reaction: nextReaction,
  };
}

function UserPostsListBase({
  posts,
  loading,
  loadingMore,
  hasMore,
  onLoadMore,
  emptyTitle = "No posts yet",
  emptyDescription = "When they share updates, they'll appear here.",
}: UserPostsListProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const authUserId = useAuthStore((state) => state.authUserId);
  const engagementByPostId = usePostEngagementStore((state) => state.engagementByPostId);
  const setPostEngagement = usePostEngagementStore((state) => state.setPostEngagement);
  const setPostLikeBusy = usePostEngagementStore((state) => state.setPostLikeBusy);
  const [interactivePosts, setInteractivePosts] = useState<Post[]>(posts);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [showAllComments, setShowAllComments] = useState(false);
  const [reactionTrayVisible, setReactionTrayVisible] = useState(false);
  const [reactionPendingPostId, setReactionPendingPostId] = useState<string | null>(
    null
  );
  const [commentText, setCommentText] = useState("");
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [currentUserName, setCurrentUserName] = useState<string>("You");
  const [currentUserAvatar, setCurrentUserAvatar] = useState<string | null>(null);
  const [gridWidth, setGridWidth] = useState(width);
  const commentInputRef = useRef<TextInput | null>(null);
  const scrollViewRef = useRef<ScrollView | null>(null);
  const feedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setInteractivePosts(
      posts.map((post) =>
        mergePostWithEngagement(post, engagementByPostId[String(post.id)])
      )
    );
  }, [engagementByPostId, posts]);

  useEffect(() => {
    let active = true;

    getProfile()
      .then((profile) => {
        if (!active) return;
        const firstName = profile.full_name?.trim().split(/\s+/)[0] || "You";
        const avatar =
          profile.photos?.[0]?.image_url || profile.avatar_image_url || null;
        setCurrentUserName(firstName);
        setCurrentUserAvatar(avatar);
      })
      .catch(() => {
        if (!active) return;
        setCurrentUserName("You");
        setCurrentUserAvatar(null);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimeoutRef.current) {
        clearTimeout(feedbackTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setShowAllComments(false);
    setReactionTrayVisible(false);
    setCommentText("");
  }, [selectedIndex]);

  useEffect(() => {
    if (
      selectedIndex !== null &&
      selectedIndex >= interactivePosts.length
    ) {
      setSelectedIndex(interactivePosts.length ? interactivePosts.length - 1 : null);
    }
  }, [interactivePosts.length, selectedIndex]);

  const itemSize = useMemo(
    () =>
      Math.floor(
        Math.max(0, gridWidth - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS
      ),
    [gridWidth]
  );
  const initialGridRenderCount = Math.min(
    Math.max(interactivePosts.length, 9),
    30
  );

  const gridImageUris = useMemo(
    () =>
      Array.from(
        new Set(
          interactivePosts
            .map((post) => post.photos?.[0]?.image_url)
            .filter(Boolean) as string[]
        )
      ).slice(0, 15),
    [interactivePosts]
  );

  useEffect(() => {
    if (!gridImageUris.length) return;

    void ExpoImage.prefetch(gridImageUris, { cachePolicy: "disk" }).catch(() => {
      // Warm the first grid images opportunistically; tiles still render normally on failure.
    });
  }, [gridImageUris]);

  const selectedPost =
    selectedIndex !== null ? interactivePosts[selectedIndex] : null;
  const selectedImage = selectedPost?.photos?.[0]?.image_url || null;
  const selectedComments = useMemo(
    () => (Array.isArray(selectedPost?.comments) ? selectedPost.comments : []),
    [selectedPost]
  );
  const { keyboardOffset: modalKeyboardOffset } = useKeyboardOffset({
    bottomInset: insets.bottom,
    enabled: selectedIndex !== null,
    extraOffset: Platform.OS === "android" ? 14 : 0,
    subtractBottomInset: Platform.OS === "ios",
  });

  const showFeedback = useCallback((message: string) => {
    if (feedbackTimeoutRef.current) {
      clearTimeout(feedbackTimeoutRef.current);
    }

    setFeedbackMessage(message);
    feedbackTimeoutRef.current = setTimeout(() => {
      setFeedbackMessage(null);
      feedbackTimeoutRef.current = null;
    }, 2200);
  }, []);

  const updatePostById = useCallback(
    (postId: string, updater: (post: Post) => Post) => {
      setInteractivePosts((current) =>
        current.map((post) =>
          String(post.id) === String(postId) ? updater(post) : post
        )
      );
    },
    []
  );

  const openProfile = useCallback((userId: string, source: string) => {
    if (authUserId && String(authUserId) === String(userId)) {
      router.push("/(tabs)/profile" as any);
      return;
    }
    void preloadProfileTimelinePosts(userId, 1, 8, "posts");
    router.push({
      pathname: "/profile/[userId]",
      params: { userId, source },
    } as any);
  }, [authUserId]);

  const handleOpenPost = useCallback((index: number, post: Post) => {
    if (__DEV__) {
      console.log("[profile-posts] tile-pressed", {
        index,
        postId: String(post.id),
        photosCount: Array.isArray(post.photos) ? post.photos.length : 0,
        commentsCount: Array.isArray(post.comments) ? post.comments.length : 0,
      });
    }
    setSelectedIndex(index);
  }, []);

  const handleGridLayout = useCallback((event: { nativeEvent: { layout: { width: number } } }) => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    if (nextWidth <= 0) return;
    setGridWidth((current) => (current === nextWidth ? current : nextWidth));
  }, []);

  const renderGridItem = useCallback(
    ({ item, index }: { item: Post; index: number }) => {
      const image = item.photos?.[0]?.image_url;
      const isLastColumn = (index + 1) % GRID_COLUMNS === 0;

      return (
        <Pressable
          onPress={() => handleOpenPost(index, item)}
          style={({ pressed }) => [
            styles.gridItem,
            {
              width: itemSize,
              height: itemSize,
              marginRight: isLastColumn ? 0 : GRID_GAP,
              marginBottom: GRID_GAP,
              opacity: pressed ? 0.9 : 1,
            },
          ]}
        >
          {image ? (
            <ProgressiveImage
              sourceUri={image}
              thumbnailUri={buildProgressiveThumbnailUri(image, 96)}
              style={styles.image}
              contentFit="cover"
              recycleKey={`grid:${item.id}`}
            />
          ) : (
            <View style={styles.videoFallback}>
              <MaterialIcons name="videocam" size={18} color="#fff" />
            </View>
          )}

          {item.video_url ? (
            <View style={styles.mediaBadge}>
              <MaterialIcons
                name="smart-display"
                size={14}
                color="#FFFFFF"
              />
            </View>
          ) : null}
        </Pressable>
      );
    },
    [handleOpenPost, itemSize]
  );

  const closeModal = useCallback(() => {
    setSelectedIndex(null);
    setReactionTrayVisible(false);
    setCommentText("");
    setShowAllComments(false);
  }, []);

  const goPrev = useCallback(() => {
    setReactionTrayVisible(false);
    setSelectedIndex((current) => {
      if (current === null || current <= 0) return current;
      return current - 1;
    });
  }, []);

  const goNext = useCallback(() => {
    setReactionTrayVisible(false);
    setSelectedIndex((current) => {
      if (current === null || current >= interactivePosts.length - 1) {
        return current;
      }
      return current + 1;
    });
  }, [interactivePosts.length]);

  const handleReact = useCallback(
    async (reaction: PostReactionType) => {
      if (!selectedPost || reactionPendingPostId === String(selectedPost.id)) {
        return;
      }

      const postId = String(selectedPost.id);
      const snapshot = selectedPost;
      const optimisticPost = applyOptimisticReaction(selectedPost, reaction);

      updatePostById(postId, () => optimisticPost);
      setPostEngagement(postId, {
        likes_count: optimisticPost.likes_count,
        is_liked: optimisticPost.is_liked,
        my_reaction: optimisticPost.my_reaction ?? null,
        reaction_counts: optimisticPost.reaction_counts || [],
      });
      setReactionTrayVisible(false);
      setReactionPendingPostId(postId);
      setPostLikeBusy(postId, true);

      try {
        const response = await likePost(postId, reaction);
        const serverEngagement = {
          likes_count: response.likes_count,
          is_liked: response.is_liked,
          my_reaction: response.my_reaction,
          reaction_counts: normalizeReactionCounts(response.reaction_counts),
        };

        setPostEngagement(postId, serverEngagement);
        updatePostById(postId, (post) => ({
          ...post,
          ...serverEngagement,
        }));
      } catch (error) {
        if (__DEV__) {
          console.log("[post-modal] reaction failed", {
            postId,
            reaction,
            error,
          });
        }
        setPostEngagement(postId, {
          likes_count: snapshot.likes_count,
          is_liked: snapshot.is_liked,
          my_reaction: snapshot.my_reaction ?? null,
          reaction_counts: snapshot.reaction_counts || [],
        });
        updatePostById(postId, () => snapshot);
        showFeedback("Couldn't update reaction");
      } finally {
        setPostLikeBusy(postId, false);
        setReactionPendingPostId(null);
      }
    },
    [
      reactionPendingPostId,
      selectedPost,
      setPostEngagement,
      setPostLikeBusy,
      showFeedback,
      updatePostById,
    ]
  );

  const focusCommentsComposer = useCallback(() => {
    setReactionTrayVisible(false);
    setShowAllComments(true);
    requestAnimationFrame(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
      commentInputRef.current?.focus();
    });
  }, []);

  const handleSubmitComment = useCallback(async () => {
    if (!selectedPost || !commentText.trim() || commentSubmitting) {
      return;
    }

    const postId = String(selectedPost.id);
    const draft = commentText.trim();
    const optimisticCommentId = `temp-${Date.now()}`;
    const optimisticComment: Comment = {
      id: optimisticCommentId,
      author_id: authUserId || "me",
      author_name: currentUserName,
      author_photo: currentUserAvatar,
      text: draft,
      created_at: new Date().toISOString(),
    };

    updatePostById(postId, (post) => ({
      ...post,
      comments_count: Number(post.comments_count || 0) + 1,
      comments: [...(Array.isArray(post.comments) ? post.comments : []), optimisticComment],
    }));
    setCommentSubmitting(true);
    setCommentText("");
    setShowAllComments(true);

    requestAnimationFrame(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    });

    try {
      const createdComment = await commentOnPost(postId, draft);
      const normalizedComment: Comment = {
        id: String(createdComment.id),
        author_id: String(createdComment.author_id || authUserId || "me"),
        author_name: String(createdComment.author_name || currentUserName),
        author_photo:
          typeof createdComment.author_photo === "string"
            ? createdComment.author_photo
            : currentUserAvatar,
        text: String(createdComment.text || draft),
        created_at: String(
          createdComment.created_at || new Date().toISOString()
        ),
      };

      updatePostById(postId, (post) => ({
        ...post,
        comments: (Array.isArray(post.comments) ? post.comments : []).map((comment) =>
          comment.id === optimisticCommentId ? normalizedComment : comment
        ),
      }));
    } catch (error) {
      if (__DEV__) {
        console.log("[post-modal] comment failed", {
          postId,
          error,
        });
      }
      updatePostById(postId, (post) => ({
        ...post,
        comments_count: Math.max(0, Number(post.comments_count || 0) - 1),
        comments: (Array.isArray(post.comments) ? post.comments : []).filter(
          (comment) => comment.id !== optimisticCommentId
        ),
      }));
      setCommentText(draft);
      showFeedback("Couldn't send comment");
    } finally {
      setCommentSubmitting(false);
    }
  }, [
    authUserId,
    commentSubmitting,
    commentText,
    currentUserAvatar,
    currentUserName,
    selectedPost,
    showFeedback,
    updatePostById,
  ]);

  const visibleCommentsCount = useMemo(() => {
    if (!selectedPost) return 0;
    if (showAllComments) return selectedComments.length;
    return Math.min(selectedComments.length, COMMENT_PREVIEW_COUNT);
  }, [selectedComments, selectedPost, showAllComments]);

  if (loading) {
    return (
      <View style={styles.centerWrap}>
        <ActivityIndicator size="small" color="#F45F7A" />
      </View>
    );
  }

  if (!interactivePosts.length) {
    return (
      <View style={styles.emptyWrap}>
        <MaterialIcons name="grid-on" size={34} color="#C5A9D8" />
        <Text style={styles.emptyTitle}>{emptyTitle}</Text>
        <Text style={styles.emptyDescription}>{emptyDescription}</Text>
      </View>
    );
  }

  return (
    <>
      <FlatList
        data={interactivePosts}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderGridItem}
        numColumns={GRID_COLUMNS}
        scrollEnabled={false}
        style={styles.gridList}
        contentContainerStyle={styles.gridContent}
        onLayout={handleGridLayout}
        initialNumToRender={initialGridRenderCount}
        maxToRenderPerBatch={12}
        updateCellsBatchingPeriod={32}
        windowSize={5}
        removeClippedSubviews
        showsVerticalScrollIndicator={false}
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.gridFooter}>
              <ActivityIndicator size="small" color="#6D5DF6" />
            </View>
          ) : hasMore ? (
            <Pressable
              onPress={onLoadMore}
              style={({ pressed }) => [
                styles.loadMoreButton,
                pressed && styles.loadMoreButtonPressed,
              ]}
            >
              <Text style={styles.loadMoreText}>Load more posts</Text>
            </Pressable>
          ) : null
        }
      />

      <Modal
        visible={selectedIndex !== null}
        animationType="fade"
        transparent
        statusBarTranslucent
        onRequestClose={closeModal}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <KeyboardAvoidingView
          behavior={Platform.select({ ios: "padding", android: undefined, default: undefined })}
          style={styles.modalRoot}
        >
          <View
            style={[
              styles.modalBackdrop,
              {
                paddingBottom: 24 + modalKeyboardOffset + Math.max(0, insets.bottom - 4),
              },
            ]}
          >
            <GlassCard
              style={[styles.modalCard, { maxHeight: height * 0.92 }]}
              intensity={46}
            >
              <LinearGradient
                colors={[
                  "rgba(255,255,255,0.98)",
                  "rgba(250,244,255,0.95)",
                  "rgba(255,240,249,0.93)",
                ]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.modalGradient}
              />

              {selectedPost ? (
                <View style={styles.modalSurface}>
                  <View style={styles.modalHeader}>
                    <Pressable
                      style={styles.authorRow}
                      onPress={() =>
                        openProfile(String(selectedPost.author_id), "post_modal")
                      }
                    >
                      <AppAvatar
                        uri={selectedPost.author_photo || null}
                        name={selectedPost.author_name}
                        size={42}
                        imageStyle={styles.authorAvatar}
                        fallbackStyle={[styles.authorAvatar, styles.authorAvatarFallback]}
                        initialsStyle={styles.authorAvatarInitial}
                        logKey={`profile-post-author:${selectedPost.id}`}
                      />
                      <View style={styles.authorMeta}>
                        <Text style={styles.authorName}>
                          {selectedPost.author_name}
                        </Text>
                        <Text style={styles.authorSubtext}>
                          {formatPostTime(selectedPost.created_at)}
                        </Text>
                      </View>
                    </Pressable>

                    <View style={styles.headerActions}>
                      <View style={styles.counterPill}>
                        <Text style={styles.counterText}>
                          {selectedIndex !== null
                            ? `${selectedIndex + 1} / ${interactivePosts.length}`
                            : ""}
                        </Text>
                      </View>
                      <Pressable onPress={closeModal} style={styles.closeButton}>
                        <MaterialIcons
                          name="close"
                          size={22}
                          color="#4A3559"
                        />
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.modalMediaWrap}>
                    {selectedImage ? (
                      <ProgressiveImage
                        sourceUri={selectedImage}
                        thumbnailUri={buildProgressiveThumbnailUri(selectedImage, 160)}
                        style={styles.modalImage}
                        contentFit="cover"
                        recycleKey={`modal:${selectedPost.id}`}
                      />
                    ) : (
                      <View style={styles.modalVideoFallback}>
                        <MaterialIcons
                          name="videocam"
                          size={32}
                          color="#FFFFFF"
                        />
                        <Text style={styles.modalVideoText}>Video post</Text>
                      </View>
                    )}

                    {selectedIndex !== null && selectedIndex > 0 ? (
                      <Pressable
                        onPress={goPrev}
                        style={[styles.navButton, styles.navLeft]}
                      >
                        <MaterialIcons
                          name="chevron-left"
                          size={24}
                          color="#FFFFFF"
                        />
                      </Pressable>
                    ) : null}

                    {selectedIndex !== null &&
                    selectedIndex < interactivePosts.length - 1 ? (
                      <Pressable
                        onPress={goNext}
                        style={[styles.navButton, styles.navRight]}
                      >
                        <MaterialIcons
                          name="chevron-right"
                          size={24}
                          color="#FFFFFF"
                        />
                      </Pressable>
                    ) : null}
                  </View>

                  <ScrollView
                    ref={scrollViewRef}
                    style={styles.modalScroll}
                    contentContainerStyle={styles.modalScrollContent}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
                  >
                    <PostReactionBar
                      reactionCounts={normalizeReactionCounts(
                        selectedPost.reaction_counts
                      )}
                      myReaction={selectedPost.my_reaction || null}
                      commentsCount={selectedPost.comments_count}
                      trayVisible={reactionTrayVisible}
                      pending={
                        reactionPendingPostId === String(selectedPost.id)
                      }
                      onPrimaryPress={() => void handleReact("love")}
                      onLongPressReaction={() =>
                        setReactionTrayVisible((current) => !current)
                      }
                      onSelectReaction={(reaction) => void handleReact(reaction)}
                      onCommentPress={focusCommentsComposer}
                    />

                    {selectedPost.caption ? (
                      <View style={styles.captionCard}>
                        <Text style={styles.captionText}>
                          {selectedPost.caption}
                        </Text>
                      </View>
                    ) : null}

                    <View style={styles.commentsSection}>
                      <View style={styles.commentsHeader}>
                        <Text style={styles.commentsTitle}>Comments</Text>
                        <Text style={styles.commentsMeta}>
                          {visibleCommentsCount}/{selectedComments.length}
                        </Text>
                      </View>
                      <PostCommentsList
                        comments={selectedComments}
                        expanded={showAllComments}
                        onViewAll={() => setShowAllComments(true)}
                        onOpenProfile={(userId) =>
                          openProfile(userId, "post_comment")
                        }
                        formatRelativeTime={formatPostTime}
                      />
                    </View>
                  </ScrollView>

                  <View style={styles.modalComposerWrap}>
                    <PostCommentComposer
                      value={commentText}
                      onChangeText={setCommentText}
                      onSubmit={() => void handleSubmitComment()}
                      submitting={commentSubmitting}
                      currentUserName={currentUserName}
                      currentUserAvatar={currentUserAvatar}
                      inputRef={commentInputRef}
                    />
                  </View>

                  {feedbackMessage ? (
                    <View pointerEvents="none" style={styles.feedbackWrap}>
                      <View style={styles.feedbackCard}>
                        <Text style={styles.feedbackText}>
                          {feedbackMessage}
                        </Text>
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </GlassCard>
          </View>
        </KeyboardAvoidingView>
        </TouchableWithoutFeedback>
      </Modal>
    </>
  );
}

export const UserPostsList = React.memo(UserPostsListBase);

const styles = StyleSheet.create({
  centerWrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 40,
  },
  emptyWrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 28,
    gap: 10,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#4A3559",
  },
  emptyDescription: {
    fontSize: 13,
    color: "#7F6C8F",
    textAlign: "center",
    lineHeight: 20,
    maxWidth: 260,
  },
  gridList: {
    width: "100%",
  },
  gridContent: {
    paddingHorizontal: 0,
    paddingTop: 0,
  },
  gridItem: {
    overflow: "hidden",
    backgroundColor: "rgba(221,204,233,0.45)",
    position: "relative",
    aspectRatio: 1,
  },
  image: {
    width: "100%",
    height: "100%",
  },
  videoFallback: {
    flex: 1,
    backgroundColor: "#9D80B4",
    alignItems: "center",
    justifyContent: "center",
  },
  mediaBadge: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(22,15,30,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  gridFooter: {
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  loadMoreButton: {
    alignSelf: "center",
    marginTop: 10,
    marginBottom: 12,
    minHeight: 36,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(109,93,246,0.18)",
    backgroundColor: "rgba(109,93,246,0.06)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  loadMoreButtonPressed: {
    transform: [{ scale: 0.98 }],
  },
  loadMoreText: {
    color: "#6D5DF6",
    fontSize: 12,
    fontWeight: "800",
  },
  modalRoot: {
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(23,13,32,0.66)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 24,
  },
  modalCard: {
    width: "100%",
    borderRadius: 28,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.76)",
    backgroundColor: "rgba(255,255,255,0.88)",
    overflow: "hidden",
  },
  modalGradient: {
    ...StyleSheet.absoluteFillObject,
  },
  modalSurface: {
    flex: 1,
  },
  modalHeader: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  authorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  authorAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  authorAvatarFallback: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(226,206,240,0.94)",
  },
  authorAvatarInitial: {
    color: "#6D4A87",
    fontSize: 16,
    fontWeight: "800",
  },
  authorMeta: {
    flex: 1,
    gap: 2,
  },
  authorName: {
    color: "#3E2C4D",
    fontSize: 15,
    fontWeight: "800",
  },
  authorSubtext: {
    color: "#8E7B9D",
    fontSize: 12,
    fontWeight: "600",
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  counterPill: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(247,239,251,0.96)",
    borderWidth: 1,
    borderColor: "rgba(226,205,239,0.88)",
  },
  counterText: {
    color: "#7A6787",
    fontSize: 12,
    fontWeight: "800",
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(242,234,248,0.95)",
  },
  modalMediaWrap: {
    width: "100%",
    aspectRatio: 1,
    backgroundColor: "#1F1528",
    position: "relative",
    justifyContent: "center",
    alignItems: "center",
  },
  modalImage: {
    width: "100%",
    height: "100%",
  },
  modalVideoFallback: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#8E6BA8",
  },
  modalVideoText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  navButton: {
    position: "absolute",
    top: "50%",
    marginTop: -22,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(20,12,28,0.42)",
  },
  navLeft: {
    left: 12,
  },
  navRight: {
    right: 12,
  },
  modalScroll: {
    flex: 1,
  },
  modalScrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 16,
    gap: 16,
    backgroundColor: THEME_BG,
  },
  captionCard: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(234,218,244,0.86)",
    backgroundColor: "rgba(255,255,255,0.68)",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  captionText: {
    color: "#4B3959",
    fontSize: 14,
    lineHeight: 21,
  },
  commentsSection: {
    gap: 12,
  },
  commentsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  commentsTitle: {
    color: "#392847",
    fontSize: 18,
    fontWeight: "800",
  },
  commentsMeta: {
    color: "#8E7B9D",
    fontSize: 12,
    fontWeight: "700",
  },
  modalComposerWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    borderTopWidth: 1,
    borderTopColor: "rgba(232,216,242,0.86)",
    backgroundColor: "rgba(255,250,253,0.92)",
  },
  feedbackWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 84,
    alignItems: "center",
  },
  feedbackCard: {
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "rgba(255,255,255,0.96)",
    borderWidth: 1,
    borderColor: "rgba(225,199,240,0.8)",
    shadowColor: "#BE7CD9",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 6,
  },
  feedbackText: {
    color: "#694C7F",
    fontSize: 13,
    fontWeight: "700",
  },
});
