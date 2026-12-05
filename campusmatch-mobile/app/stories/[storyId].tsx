import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  ActivityIndicator,
  Animated,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useLocalSearchParams, router } from "expo-router";
import { SolidSurface } from "@/components/ui/solid-surface";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { MaterialIcons } from "@expo/vector-icons";
import { VideoView, useVideoPlayer } from "expo-video";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppAvatar } from "@/components/ui/app-avatar";
import { THEME_BG } from "@/constants/palette";
import { preloadProfileTimelinePosts } from "@/src/api/posts";
import { ComposerTextField } from "@/components/ui/composer-text-field";
import {
  deleteStory,
  getActiveStories,
  getStoryViewersPage,
  replyToStory,
  Story,
  StoryViewersPage,
  StoryViewer,
  toggleStoryLike,
  viewStory,
} from "../../src/api/stories";
import { getMe } from "../../src/api/auth";
import { startOrOpenConversation } from "../../src/api/chat";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { getStoryOwnerLabel } from "@/src/stories/story-owner-label";
import { useStoryFeedStore } from "@/src/stories/story-feed-store";
import { useKeyboardOffset } from "@/src/keyboard/use-keyboard-offset";
import { goBackOrFallback } from "@/src/navigation/go-back";
import { trackStoryViewersPerfEvent } from "@/src/analytics/story-viewers-events";

const STORY_DURATION_MS = 6500;
const ACCENT = "#F45FA2";
const ACCENT_DEEP = "#D15BFB";
const STORY_VIEWERS_PAGE_SIZE = 25;

const COLORS = {
  background: "#050308",
  text: "#FFFFFF",
  lightText: "rgba(255,255,255,0.75)",
  trackFuture: "rgba(255,255,255,0.1)",
  inputBg: "transparent",
  inputBorder: "rgba(255,255,255,0.12)",
  glassDark: "rgba(20,20,30,0.35)",
  glassBorder: "rgba(255,255,255,0.15)",
  sheetBg: "rgba(12,8,18,0.98)",
};

function formatRelativeStoryTime(timestamp?: string | null) {
  if (!timestamp) {
    return null;
  }

  const now = Date.now();
  const created = new Date(timestamp).getTime();
  const diffMs = Math.max(0, now - created);
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diffMs < hour) {
    const minutes = Math.max(1, Math.floor(diffMs / minute));
    return `${minutes}m ago`;
  }

  if (diffMs < day) {
    const hours = Math.max(1, Math.floor(diffMs / hour));
    return `${hours}h ago`;
  }

  const days = Math.max(1, Math.floor(diffMs / day));
  return `${days}d ago`;
}

const getViewerSortTime = (viewer: StoryViewer) => {
  const timestamp = viewer.has_liked ? viewer.liked_at || viewer.viewed_at : viewer.viewed_at;
  if (!timestamp) {
    return Number.NEGATIVE_INFINITY;
  }

  const parsed = new Date(timestamp).getTime();
  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY;
};

const sortStoryViewers = (items: StoryViewer[]) => {
  return [...items].sort((a, b) => {
    if (a.has_liked !== b.has_liked) {
      return a.has_liked ? -1 : 1;
    }

    const timeDiff = getViewerSortTime(b) - getViewerSortTime(a);
    if (timeDiff !== 0) {
      return timeDiff;
    }

    return a.viewer_id.localeCompare(b.viewer_id);
  });
};

const toUnixTime = (isoDate: string) => new Date(isoDate).getTime();

const sortStoriesChronologically = (items: Story[]) => {
  return [...items].sort((a, b) => {
    const timeDiff = toUnixTime(a.created_at) - toUnixTime(b.created_at);
    if (timeDiff !== 0) return timeDiff;
    return a.id.localeCompare(b.id);
  });
};

const getLatestStory = (items: Story[]) => {
  return [...items].sort((a, b) => {
    const timeDiff = toUnixTime(b.created_at) - toUnixTime(a.created_at);
    if (timeDiff !== 0) return timeDiff;
    return b.id.localeCompare(a.id);
  })[0];
};

const dedupeStoriesById = (items: Story[]) => {
  const seen = new Set<string>();
  const unique: Story[] = [];

  items.forEach((story) => {
    const id = typeof story?.id === "string" ? story.id : "";
    if (!id || seen.has(id)) {
      return;
    }

    seen.add(id);
    unique.push(story);
  });

  return unique;
};

const sanitizeStoryViewers = (items: StoryViewer[], ownerId?: string | null) => {
  const ownerKey = ownerId ? String(ownerId) : null;
  const seen = new Set<string>();
  const unique: StoryViewer[] = [];

  items.forEach((viewer) => {
    const viewerId = typeof viewer?.viewer_id === "string" ? viewer.viewer_id : "";
    if (!viewerId) {
      return;
    }

    if (ownerKey && viewerId === ownerKey) {
      return;
    }

    if (seen.has(viewerId)) {
      return;
    }

    seen.add(viewerId);
    unique.push(viewer);
  });

  return unique;
};

const appendUniqueStoryViewers = (
  existing: StoryViewer[],
  incoming: StoryViewer[],
  ownerId?: string | null
) => {
  const ownerKey = ownerId ? String(ownerId) : null;
  const seen = new Set<string>();
  const merged: StoryViewer[] = [];

  const pushIfValid = (viewer: StoryViewer) => {
    const viewerId = typeof viewer?.viewer_id === "string" ? viewer.viewer_id : "";
    if (!viewerId || (ownerKey && viewerId === ownerKey) || seen.has(viewerId)) {
      return;
    }
    seen.add(viewerId);
    merged.push(viewer);
  };

  existing.forEach(pushIfValid);
  incoming.forEach(pushIfValid);
  return merged;
};

const buildStoryPlaybackOrder = (items: Story[], selectedStoryId: string) => {
  const stories = dedupeStoriesById(Array.isArray(items) ? items : []);
  if (stories.length === 0) return [];

  const selectedStory = stories.find((entry) => entry.id === selectedStoryId);

  const groupedByAuthor = new Map<string, Story[]>();
  stories.forEach((entry) => {
    const bucket = groupedByAuthor.get(entry.author_id) || [];
    bucket.push(entry);
    groupedByAuthor.set(entry.author_id, bucket);
  });

  const authorBuckets = Array.from(groupedByAuthor.entries())
    .map(([authorId, authorStories]) => {
      const latestStory = getLatestStory(authorStories);
      return {
        authorId,
        stories: sortStoriesChronologically(authorStories),
        viewedByMe: !authorStories.some((story) => !story.viewed_by_me),
        latestTime: toUnixTime(latestStory.created_at),
        authorName: latestStory.author_name || "",
      };
    })
    .sort((a, b) => {
      if (a.viewedByMe !== b.viewedByMe) {
        return a.viewedByMe ? 1 : -1;
      }

      const timeDiff = b.latestTime - a.latestTime;
      if (timeDiff !== 0) return timeDiff;

      const nameDiff = a.authorName.localeCompare(b.authorName);
      if (nameDiff !== 0) return nameDiff;

      return a.authorId.localeCompare(b.authorId);
    });

  if (!selectedStory) {
    return [];
  }

  const selectedAuthorId = selectedStory.author_id;
  const selectedAuthorBucket = authorBuckets.find(
    (bucket) => bucket.authorId === selectedAuthorId
  );
  const otherBuckets = authorBuckets.filter((bucket) => bucket.authorId !== selectedAuthorId);

  if (!selectedAuthorBucket) {
    return authorBuckets.flatMap((bucket) => bucket.stories);
  }

  return [selectedAuthorBucket, ...otherBuckets].flatMap((bucket) => bucket.stories);
};

function StoryVideo({ uri, active, paused }: { uri: string; active: boolean; paused: boolean }) {
  const player = useVideoPlayer(uri, (videoPlayer) => {
    videoPlayer.loop = true;
  });

  useEffect(() => {
    if (!active || paused) {
      player.pause();
      return;
    }
    player.play();
  // ─── Load current user ─────────────────────────────────────────────────────

  }, [active, paused, player]);

  return <VideoView player={player} style={styles.media} contentFit="cover" nativeControls={false} />;
}
const StorySlide = React.memo(function StorySlide({
  item,
  width,
  active,
  paused,
}: {
  item: Story;
  width: number;
  active: boolean;
  paused: boolean;
}) {
  return (
    <View style={[styles.slide, { width }]}>
      {item.video_url ? (
        <StoryVideo uri={item.video_url} active={active} paused={paused} />
      ) : (
        <Image source={{ uri: item.image_url }} style={styles.media} resizeMode="cover" />
      )}
    </View>
  );
});

// ─── ViewerRow ────────────────────────────────────────────────────────────────
function ViewerRow({
  viewer,
  chatBusy,
  onChatPress,
}: {
  viewer: StoryViewer;
  chatBusy: boolean;
  onChatPress: (viewerId: string) => void;
}) {
  const interactionLabel = viewer.has_liked
    ? "Liked your status"
    : "Viewed your status";
  const interactionTime = formatRelativeStoryTime(
    viewer.has_liked ? viewer.liked_at || viewer.viewed_at : viewer.viewed_at
  );

  return (
    <View style={[styles.viewerRow, viewer.has_liked && styles.viewerRowLiked]}>
      <View style={styles.viewerLeft}>
        <AppAvatar
          uri={viewer.viewer_photo_small || viewer.viewer_photo}
          name={viewer.viewer_name}
          size={42}
          imageStyle={styles.viewerAvatar}
          fallbackStyle={styles.viewerAvatarFallback}
          initialsStyle={styles.viewerAvatarInitial}
          logKey={`story-viewer:${viewer.viewer_id}`}
        />
        <View style={styles.viewerInfo}>
          <View style={styles.viewerNameRow}>
            <Text style={styles.viewerName} numberOfLines={1}>
              {viewer.viewer_name || "Unknown"}
            </Text>
            {viewer.viewer_is_verified ? <VerifiedBadge variant="campus" size={14} /> : null}
          </View>
          <View style={styles.viewerMetaRow}>
            <View
              style={[
                styles.viewerInteractionPill,
                viewer.has_liked
                  ? styles.viewerInteractionPillLiked
                  : styles.viewerInteractionPillViewed,
              ]}
            >
              <Text
                style={[
                  styles.viewerInteractionText,
                  viewer.has_liked
                    ? styles.viewerInteractionTextLiked
                    : styles.viewerInteractionTextViewed,
                ]}
                numberOfLines={1}
              >
                {interactionLabel}
              </Text>
            </View>
            {interactionTime ? (
              <Text style={styles.viewerTime} numberOfLines={1}>
                {interactionTime}
              </Text>
            ) : null}
          </View>
        </View>
      </View>
      <View style={styles.viewerRight}>
        {viewer.has_liked ? (
          <MaterialIcons name="favorite" size={16} color={ACCENT_DEEP} />
        ) : null}
        <Pressable
          style={[styles.viewerChatBtn, chatBusy && styles.viewerChatBtnBusy]}
          onPress={() => onChatPress(viewer.viewer_id)}
          disabled={chatBusy}
        >
          {chatBusy ? (
            <ActivityIndicator size="small" color={ACCENT} />
          ) : (
            <MaterialIcons name="chat-bubble-outline" size={18} color={ACCENT} />
          )}
        </Pressable>
      </View>
    </View>
  );
}

export default function StoryViewerScreen() {
  const { storyId, statusOwnerId } = useLocalSearchParams<{
    storyId: string;
    statusOwnerId?: string;
  }>();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<Story> | null>(null);
  const progressAnim = useRef(new Animated.Value(0)).current;
  const likeScale = useRef(new Animated.Value(1)).current;
  const actionAnim = useRef(new Animated.Value(0)).current;
  const feedbackOpacity = useRef(new Animated.Value(0)).current;
  const feedbackTranslateY = useRef(new Animated.Value(8)).current;
  const replyBarOpacity = useRef(new Animated.Value(0)).current;
  const sheetAnim = useRef(new Animated.Value(0)).current;
  const ownerSheetAnim = useRef(new Animated.Value(0)).current;
  const replyFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const viewersAbortControllerRef = useRef<AbortController | null>(null);
  const viewersRequestTokenRef = useRef(0);
  const prefetchedViewersPageRef = useRef<Map<string, StoryViewersPage>>(new Map());
  const prefetchInFlightRef = useRef<Set<string>>(new Set());
  const invalidateStories = useStoryFeedStore((state) => state.invalidateStories);
  const storyFeedRevision = useStoryFeedStore((state) => state.revision);

  // Pause system
  const pauseReasonsRef = useRef(new Set<string>());
  const progressValueRef = useRef(0);
  const runningTimerRef = useRef<Animated.CompositeAnimation | null>(null);
  const isHoldActiveRef = useRef(false);
  const goNextRef = useRef<(() => void) | null>(null);

  const [stories, setStories] = useState<Story[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [replyText, setReplyText] = useState("");
  const [likedByStoryId, setLikedByStoryId] = useState<Record<string, boolean>>({});
  const [pendingLikeByStoryId, setPendingLikeByStoryId] = useState<Record<string, boolean>>({});
  const [sendingReply, setSendingReply] = useState(false);
  const [replyFeedback, setReplyFeedback] = useState<string | null>(null);
  const [isVideoPaused, setIsVideoPaused] = useState(false);
  const [meId, setMeId] = useState<string | null>(null);
  const [showViewersSheet, setShowViewersSheet] = useState(false);
  const [showOwnerActionsSheet, setShowOwnerActionsSheet] = useState(false);
  const [viewers, setViewers] = useState<StoryViewer[]>([]);
  const [loadingViewers, setLoadingViewers] = useState(false);
  const [loadingMoreViewers, setLoadingMoreViewers] = useState(false);
  const [viewersNextCursor, setViewersNextCursor] = useState<string | null>(null);
  const [chatBusyForUserId, setChatBusyForUserId] = useState<string | null>(null);
  const [deletingStory, setDeletingStory] = useState(false);

  const currentStory = useMemo(
    () => (stories.length > 0 ? stories[currentIndex] : null),
    [currentIndex, stories]
  );
  const currentStoryAuthorLabel = useMemo(
    () =>
      getStoryOwnerLabel({
        authorId: currentStory?.author_id ?? null,
        authorName: currentStory?.author_name ?? null,
        currentUserId: meId,
      }),
    [currentStory?.author_id, currentStory?.author_name, meId]
  );
  const ownerAudienceCount = useMemo(() => {
    if (!currentStory) {
      return 0;
    }

    return Math.max(currentStory.views_count ?? 0, viewers.length);
  }, [currentStory, viewers.length]);
  const currentStoryId = currentStory?.id ?? null;
  const currentAuthorStories = useMemo(() => {
    if (!currentStory) return [] as Story[];
    return dedupeStoriesById(stories.filter((entry) => entry.author_id === currentStory.author_id));
  }, [currentStory, stories]);
  const currentAuthorStoryIndex = useMemo(() => {
    if (!currentStoryId) return -1;
    return currentAuthorStories.findIndex((entry) => entry.id === currentStoryId);
  }, [currentAuthorStories, currentStoryId]);
  const hasReplyText = replyText.trim().length > 0;
  const isOwner = !!(meId && currentStory && meId === currentStory.author_id);
  const { animatedKeyboardOffset: replyKeyboardOffsetAnim } = useKeyboardOffset({
    bottomInset: insets.bottom,
    enabled: !isOwner,
  });

  useEffect(() => {
    replyBarOpacity.setValue(0);
    Animated.timing(replyBarOpacity, {
      toValue: 1,
      duration: 240,
      useNativeDriver: true,
    }).start();
  }, [replyBarOpacity, currentStoryId]);

  useEffect(() => {
    const loadStories = async () => {
      if (!storyId) {
        setLoading(false);
        return;
      }

      try {
        const data = await getActiveStories();
        const list: Story[] = dedupeStoriesById(
          Array.isArray(data?.results) ? data.results : Array.isArray(data) ? data : []
        );

        const playbackStories = buildStoryPlaybackOrder(list, storyId);
        setStories(playbackStories);
        setLikedByStoryId(
          playbackStories.reduce<Record<string, boolean>>((acc, entry) => {
            acc[entry.id] = !!entry.is_liked;
            return acc;
          }, {})
        );

        const initialIndex = playbackStories.findIndex((item) => item.id === storyId);
        setCurrentIndex(initialIndex >= 0 ? initialIndex : 0);
      } catch (error) {
        console.log("STORY VIEW ERROR", error);
      } finally {
        setLoading(false);
      }
    };

    void loadStories();

    return () => {
      progressAnim.stopAnimation();
      if (replyFeedbackTimerRef.current) {
        clearTimeout(replyFeedbackTimerRef.current);
        replyFeedbackTimerRef.current = null;
      }
    };
  }, [progressAnim, storyFeedRevision, storyId]);

  useEffect(() => {
    Animated.spring(actionAnim, {
      toValue: hasReplyText ? 1 : 0,
      damping: 16,
      stiffness: 220,
      mass: 0.8,
      useNativeDriver: true,
    }).start();
  }, [actionAnim, hasReplyText]);

  const scrollToStory = useCallback(
    (index: number, animated = true) => {
      if (index < 0 || index >= stories.length) return;
      listRef.current?.scrollToIndex({ index, animated });
      setCurrentIndex(index);
    },
    [stories.length]
  );

  const goNext = useCallback(() => {
    Keyboard.dismiss();
    if (currentIndex < stories.length - 1) {
      Haptics.selectionAsync().catch(() => {});
      scrollToStory(currentIndex + 1);
      return;
    }

    goBackOrFallback({
      signedInFallback: "/(tabs)/chat",
      signedOutFallback: "/login",
    });
  }, [currentIndex, scrollToStory, stories.length]);

  const goPrev = useCallback(() => {
    Keyboard.dismiss();
    if (currentIndex <= 0) return;
    Haptics.selectionAsync().catch(() => {});
    scrollToStory(currentIndex - 1);
  }, [currentIndex, scrollToStory]);

  // Load current user id to detect owner mode
  useEffect(() => {
    let cancelled = false;
    getMe().then((me) => { if (!cancelled) setMeId(me.id); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const startProgressTimer = useCallback((fromValue: number) => {
    if (runningTimerRef.current) {
      runningTimerRef.current.stop();
      runningTimerRef.current = null;
    }
    const remaining = STORY_DURATION_MS * (1 - fromValue);
    if (remaining < 5) return;
    const timer = Animated.timing(progressAnim, {
      toValue: 1,
      duration: remaining,
      useNativeDriver: false,
    });
    runningTimerRef.current = timer;
    timer.start(({ finished }) => {
      if (finished && runningTimerRef.current === timer) {
        runningTimerRef.current = null;
        goNextRef.current?.();
      }
    });
  }, [progressAnim]);

  const pauseFor = useCallback((reason: string) => {
    pauseReasonsRef.current.add(reason);
    if (runningTimerRef.current) {
      runningTimerRef.current.stop();
      runningTimerRef.current = null;
    }
    progressAnim.stopAnimation();
    setIsVideoPaused(true);
  }, [progressAnim]);

  const resumeFor = useCallback((reason: string) => {
    if (!pauseReasonsRef.current.has(reason)) return;
    pauseReasonsRef.current.delete(reason);
    if (pauseReasonsRef.current.size > 0) return;
    setIsVideoPaused(false);
    startProgressTimer(progressValueRef.current);
  }, [startProgressTimer]);

  // Track progress value continuously for accurate resume
  useEffect(() => {
    const id = progressAnim.addListener(({ value }) => { progressValueRef.current = value; });
    return () => { progressAnim.removeListener(id); };
  }, [progressAnim]);

  // Keep goNextRef current so timer callbacks don't hold stale closures
  useEffect(() => { goNextRef.current = goNext; }, [goNext]);

  useEffect(() => {
    if (!currentStoryId) return;

    if (!isOwner) {
      setStories((prev) => {
        let changed = false;
        const next = prev.map((entry) => {
          if (entry.id !== currentStoryId || entry.viewed_by_me) {
            return entry;
          }

          changed = true;
          return {
            ...entry,
            viewed_by_me: true,
          };
        });

        return changed ? next : prev;
      });

      viewStory(currentStoryId).catch(() => {});
    }
    // Reset + restart progress; keep 'reply' pause reason if keyboard is open
    pauseReasonsRef.current.delete("hold");
    isHoldActiveRef.current = false;
    setReplyText("");
    if (runningTimerRef.current) {
      runningTimerRef.current.stop();
      runningTimerRef.current = null;
    }
    progressAnim.stopAnimation();
    progressAnim.setValue(0);
    progressValueRef.current = 0;
    setIsVideoPaused(false);

    if (pauseReasonsRef.current.size === 0) {
      startProgressTimer(0);
    }

    return () => {
      if (runningTimerRef.current) {
        runningTimerRef.current.stop();
        runningTimerRef.current = null;
      }
      progressAnim.stopAnimation();
    };
  }, [currentStoryId, isOwner, progressAnim, startProgressTimer]);
  // Keep goNextRef in sync so the timer callback always calls the latest version
  const handleMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const nextIndex = Math.round(event.nativeEvent.contentOffset.x / Math.max(width, 1));
      if (nextIndex !== currentIndex && nextIndex >= 0 && nextIndex < stories.length) {
        setCurrentIndex(nextIndex);
      }
    },
    [currentIndex, stories.length, width]
  );

  const handleLikePress = useCallback(() => {
    if (!currentStory || pendingLikeByStoryId[currentStory.id] || isOwner) return;

    const storyIdForLike = currentStory.id;
    const previousLiked = likedByStoryId[storyIdForLike] ?? !!currentStory.is_liked;
    const nextLiked = !previousLiked;
    const previousLikesCount = currentStory.likes_count ?? 0;
    const optimisticLikesCount = Math.max(0, previousLikesCount + (nextLiked ? 1 : -1));

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    Animated.sequence([
      Animated.timing(likeScale, { toValue: 0.9, duration: 90, useNativeDriver: true }),
      Animated.spring(likeScale, { toValue: 1, damping: 12, stiffness: 220, mass: 0.7, useNativeDriver: true }),
    ]).start();

    setLikedByStoryId((prev) => ({
      ...prev,
      [storyIdForLike]: nextLiked,
    }));
    setStories((prev) =>
      prev.map((entry) =>
        entry.id === storyIdForLike
          ? {
              ...entry,
              is_liked: nextLiked,
              likes_count: optimisticLikesCount,
            }
          : entry
      )
    );
    setPendingLikeByStoryId((prev) => ({ ...prev, [storyIdForLike]: true }));

    void toggleStoryLike(storyIdForLike)
      .then((response) => {
        setLikedByStoryId((prev) => ({
          ...prev,
          [storyIdForLike]: response.liked,
        }));
        setStories((prev) =>
          prev.map((entry) =>
            entry.id === storyIdForLike
              ? {
                  ...entry,
                  is_liked: response.liked,
                  likes_count: response.likes_count,
                }
              : entry
          )
        );
      })
      .catch(() => {
        setLikedByStoryId((prev) => ({
          ...prev,
          [storyIdForLike]: previousLiked,
        }));
        setStories((prev) =>
          prev.map((entry) =>
            entry.id === storyIdForLike
              ? {
                  ...entry,
                  is_liked: previousLiked,
                  likes_count: previousLikesCount,
                }
              : entry
          )
        );
      })
      .finally(() => {
        setPendingLikeByStoryId((prev) => ({ ...prev, [storyIdForLike]: false }));
      });
  }, [currentStory, isOwner, likeScale, likedByStoryId, pendingLikeByStoryId]);

  const showReplyFeedback = useCallback((message: string) => {
    if (replyFeedbackTimerRef.current) {
      clearTimeout(replyFeedbackTimerRef.current);
      replyFeedbackTimerRef.current = null;
    }

    setReplyFeedback(message);
    feedbackOpacity.setValue(0);
    feedbackTranslateY.setValue(8);
    Animated.parallel([
      Animated.timing(feedbackOpacity, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.timing(feedbackTranslateY, { toValue: 0, duration: 180, useNativeDriver: true }),
    ]).start();

    replyFeedbackTimerRef.current = setTimeout(() => {
      Animated.parallel([
        Animated.timing(feedbackOpacity, { toValue: 0, duration: 180, useNativeDriver: true }),
        Animated.timing(feedbackTranslateY, { toValue: 8, duration: 180, useNativeDriver: true }),
      ]).start(() => {
        setReplyFeedback(null);
      });
    }, 1800);
  }, [feedbackOpacity, feedbackTranslateY]);

  const handleSendReply = useCallback(() => {
    const trimmed = replyText.trim();
    if (!trimmed || !currentStory || sendingReply || isOwner) return;

    const storyIdForReply = currentStory.id;
    setSendingReply(true);

    void replyToStory(storyIdForReply, trimmed)
      .then((result) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setReplyText("");
        Keyboard.dismiss();
        setStories((prev) =>
          prev.map((entry) =>
            entry.id === storyIdForReply
              ? {
                  ...entry,
                  replies_count: (entry.replies_count ?? 0) + 1,
                }
              : entry
          )
        );
        showReplyFeedback(
          result.flow === "request" ? "Reply sent as request" : "Reply sent in chat"
        );
        resumeFor("reply");
      })
      .catch((error: any) => {
        const responseData = error?.response?.data || {};
        const detail =
          String(responseData?.detail || responseData?.error || "").trim() ||
          "Could not send. Try again.";
        const action = String(responseData?.action || "").trim().toLowerCase();
        const upgradeRequired = Boolean(responseData?.upgrade_required);
        const primaryCta =
          String(responseData?.primary_cta || "").trim() || "Upgrade to Premium";

        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        showReplyFeedback("Reply not sent");

        if (action === "review_incoming_request") {
          Alert.alert("Reply not sent", detail, [
            { text: "Not now", style: "cancel" },
            {
              text: "Open Requests",
              onPress: () => {
                router.push("/chat/requests" as any);
              },
            },
          ]);
          return;
        }

        if (action === "open_sent_requests") {
          Alert.alert("Reply not sent", detail, [
            { text: "Close", style: "cancel" },
            {
              text: "Open Chat",
              onPress: () => {
                router.push("/(tabs)/chat" as any);
              },
            },
          ]);
          return;
        }

        if (upgradeRequired) {
          Alert.alert("Reply not sent", detail, [
            { text: "Not now", style: "cancel" },
            {
              text: primaryCta,
              onPress: () => {
                router.push("/premium" as any);
              },
            },
          ]);
          return;
        }

        Alert.alert("Reply not sent", detail);
      })
      .finally(() => {
        setSendingReply(false);
      });
  }, [currentStory, isOwner, resumeFor, replyText, sendingReply, showReplyFeedback]);

  const handleReplyChange = useCallback((value: string) => {
    setReplyText(value);
  }, []);

  const handleReplyFocus = useCallback(() => { pauseFor("reply"); }, [pauseFor]);
  const handleReplyBlur = useCallback(() => { resumeFor("reply"); }, [resumeFor]);

  // ─── Hold pause/resume ────────────────────────────────────────────────────────
  const handleLongPress = useCallback(() => {
    isHoldActiveRef.current = true;
    pauseFor("hold");
  }, [pauseFor]);

  const handlePressOut = useCallback(() => {
    if (isHoldActiveRef.current) {
      isHoldActiveRef.current = false;
      resumeFor("hold");
    }
  }, [resumeFor]);

  // ─── Viewers sheet ────────────────────────────────────────────────────────────
  const openViewersSheet = useCallback(async () => {
    if (!currentStoryId || !currentStory) return;
    const startedAt = Date.now();
    const requestToken = viewersRequestTokenRef.current + 1;
    viewersRequestTokenRef.current = requestToken;
    viewersAbortControllerRef.current?.abort();
    const controller = new AbortController();
    viewersAbortControllerRef.current = controller;
    prefetchedViewersPageRef.current.clear();
    prefetchInFlightRef.current.clear();

    pauseFor("sheet");
    setShowViewersSheet(true);
    Animated.spring(sheetAnim, {
      toValue: 1,
      damping: 22,
      stiffness: 260,
      mass: 1,
      useNativeDriver: true,
    }).start();
    setLoadingViewers(true);
    setLoadingMoreViewers(false);

    const prefetchNextPage = async (nextCursor: string | null) => {
      if (!nextCursor || prefetchInFlightRef.current.has(nextCursor)) {
        return;
      }

      prefetchInFlightRef.current.add(nextCursor);
      const prefetchStartedAt = Date.now();
      try {
        const prefetched = await getStoryViewersPage(currentStoryId, {
          cursor: nextCursor,
          pageSize: STORY_VIEWERS_PAGE_SIZE,
        });

        if (viewersRequestTokenRef.current !== requestToken) {
          return;
        }

        prefetchedViewersPageRef.current.set(nextCursor, prefetched);
        trackStoryViewersPerfEvent("story_viewers_page_prefetched", {
          story_id: currentStoryId,
          phase: "prefetch",
          duration_ms: Date.now() - prefetchStartedAt,
          results_count: prefetched.results.length,
          audience_count: prefetched.count,
          has_next_cursor: Boolean(prefetched.next_cursor),
        });
      } catch {
        // Best-effort prefetch; ignore failures.
      } finally {
        prefetchInFlightRef.current.delete(nextCursor);
      }
    };

    try {
      const data = await getStoryViewersPage(currentStoryId, {
        pageSize: STORY_VIEWERS_PAGE_SIZE,
        signal: controller.signal,
      });

      if (viewersRequestTokenRef.current !== requestToken) {
        return;
      }

      const nextViewers = sortStoryViewers(
        sanitizeStoryViewers(data.results, currentStory.author_id)
      );
      setViewers(nextViewers);
      setViewersNextCursor(data.next_cursor);
      setStories((prev) =>
        prev.map((story) =>
          story.id === currentStoryId
            ? {
                ...story,
                views_count: Math.max(story.views_count ?? 0, data.count, nextViewers.length),
              }
            : story
        )
      );

      trackStoryViewersPerfEvent("story_viewers_sheet_opened", {
        story_id: currentStoryId,
        phase: "initial",
        duration_ms: Date.now() - startedAt,
        results_count: nextViewers.length,
        audience_count: data.count,
        has_next_cursor: Boolean(data.next_cursor),
      });

      void prefetchNextPage(data.next_cursor);
    } catch {
      if (viewersRequestTokenRef.current !== requestToken) {
        return;
      }
      setViewers([]);
      setViewersNextCursor(null);
      trackStoryViewersPerfEvent("story_viewers_sheet_error", {
        story_id: currentStoryId,
        phase: "initial",
      });
    } finally {
      if (viewersRequestTokenRef.current === requestToken) {
        setLoadingViewers(false);
      }
    }
  }, [currentStory, currentStoryId, pauseFor, sheetAnim]);

  const loadMoreViewers = useCallback(async () => {
    if (!currentStoryId || !currentStory || !viewersNextCursor || loadingMoreViewers) {
      return;
    }

    const requestToken = viewersRequestTokenRef.current;
    const cursorToLoad = viewersNextCursor;
    const prefetchedPage = prefetchedViewersPageRef.current.get(cursorToLoad) || null;
    const startedAt = Date.now();

    setLoadingMoreViewers(true);
    try {
      const data =
        prefetchedPage ||
        (await getStoryViewersPage(currentStoryId, {
          cursor: cursorToLoad,
          pageSize: STORY_VIEWERS_PAGE_SIZE,
          signal: viewersAbortControllerRef.current?.signal,
        }));

      if (viewersRequestTokenRef.current !== requestToken) {
        return;
      }

      prefetchedViewersPageRef.current.delete(cursorToLoad);

      setViewers((prev) =>
        appendUniqueStoryViewers(prev, data.results, currentStory.author_id)
      );
      setViewersNextCursor(data.next_cursor);
      setStories((prev) =>
        prev.map((story) =>
          story.id === currentStoryId
            ? {
                ...story,
                views_count: Math.max(story.views_count ?? 0, data.count),
              }
            : story
        )
      );

      trackStoryViewersPerfEvent("story_viewers_page_loaded", {
        story_id: currentStoryId,
        phase: "load_more",
        duration_ms: Date.now() - startedAt,
        results_count: data.results.length,
        audience_count: data.count,
        has_next_cursor: Boolean(data.next_cursor),
        source: prefetchedPage ? "prefetch_cache" : "network",
      });

      if (data.next_cursor && !prefetchInFlightRef.current.has(data.next_cursor)) {
        prefetchInFlightRef.current.add(data.next_cursor);
        void getStoryViewersPage(currentStoryId, {
          cursor: data.next_cursor,
          pageSize: STORY_VIEWERS_PAGE_SIZE,
        })
          .then((prefetched) => {
            if (viewersRequestTokenRef.current !== requestToken) {
              return;
            }
            prefetchedViewersPageRef.current.set(data.next_cursor as string, prefetched);
            trackStoryViewersPerfEvent("story_viewers_page_prefetched", {
              story_id: currentStoryId,
              phase: "prefetch",
              results_count: prefetched.results.length,
              audience_count: prefetched.count,
              has_next_cursor: Boolean(prefetched.next_cursor),
            });
          })
          .catch(() => {
            // Ignore prefetch failures.
          })
          .finally(() => {
            if (data.next_cursor) {
              prefetchInFlightRef.current.delete(data.next_cursor);
            }
          });
      }
    } catch {
      if (viewersRequestTokenRef.current !== requestToken) {
        return;
      }
      setViewersNextCursor(null);
      trackStoryViewersPerfEvent("story_viewers_sheet_error", {
        story_id: currentStoryId,
        phase: "load_more",
      });
    } finally {
      if (viewersRequestTokenRef.current === requestToken) {
        setLoadingMoreViewers(false);
      }
    }
  }, [currentStory, currentStoryId, loadingMoreViewers, viewersNextCursor]);

  const closeViewersSheet = useCallback(() => {
    viewersAbortControllerRef.current?.abort();
    viewersAbortControllerRef.current = null;
    viewersRequestTokenRef.current += 1;
    prefetchedViewersPageRef.current.clear();
    prefetchInFlightRef.current.clear();
    Animated.timing(sheetAnim, { toValue: 0, duration: 260, useNativeDriver: true }).start(() => {
      setShowViewersSheet(false);
      setViewers([]);
      setViewersNextCursor(null);
      setLoadingMoreViewers(false);
    });
    resumeFor("sheet");
  }, [resumeFor, sheetAnim]);

  const openOwnerActionsSheet = useCallback(() => {
    if (!isOwner) return;
    pauseFor("owner-actions");
    setShowOwnerActionsSheet(true);
    Animated.spring(ownerSheetAnim, {
      toValue: 1,
      damping: 22,
      stiffness: 260,
      mass: 1,
      useNativeDriver: true,
    }).start();
  }, [isOwner, ownerSheetAnim, pauseFor]);

  const closeOwnerActionsSheet = useCallback(() => {
    Animated.timing(ownerSheetAnim, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => {
      setShowOwnerActionsSheet(false);
    });
    resumeFor("owner-actions");
  }, [ownerSheetAnim, resumeFor]);

  const removeStoryFromState = useCallback((targetStoryId: string) => {
    const nextStories = stories.filter((entry) => entry.id !== targetStoryId);
    if (nextStories.length === stories.length) {
      return;
    }

    setLikedByStoryId((prev) => {
      const next = { ...prev };
      delete next[targetStoryId];
      return next;
    });
    setPendingLikeByStoryId((prev) => {
      const next = { ...prev };
      delete next[targetStoryId];
      return next;
    });

    if (nextStories.length === 0) {
      goBackOrFallback({
        signedInFallback: "/(tabs)/chat",
        signedOutFallback: "/login",
      });
      return;
    }

    const removedIndex = stories.findIndex((entry) => entry.id === targetStoryId);
    const nextIndex =
      removedIndex >= 0 && currentIndex > removedIndex
        ? currentIndex - 1
        : Math.min(currentIndex, nextStories.length - 1);

    setStories(nextStories);
    setCurrentIndex(nextIndex);
    requestAnimationFrame(() => {
      listRef.current?.scrollToIndex({ index: nextIndex, animated: false });
    });
  }, [currentIndex, stories]);

  const confirmDeleteCurrentStory = useCallback(() => {
    if (!currentStoryId || deletingStory) return;

    Alert.alert("Delete this status?", "This will remove it for everyone.", [
      {
        text: "Cancel",
        style: "cancel",
      },
      {
        text: "Delete status",
        style: "destructive",
        onPress: () => {
          const targetStoryId = currentStoryId;
          setDeletingStory(true);
          closeOwnerActionsSheet();

          void deleteStory(targetStoryId)
            .then(() => {
              invalidateStories();
              removeStoryFromState(targetStoryId);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            })
            .catch(() => {
              Alert.alert("Delete failed", "Could not delete this status right now.");
            })
            .finally(() => {
              setDeletingStory(false);
            });
        },
      },
    ]);
  }, [closeOwnerActionsSheet, currentStoryId, deletingStory, invalidateStories, removeStoryFromState]);

  const handleChatWithViewer = useCallback(async (viewerId: string) => {
    if (chatBusyForUserId) return;
    setChatBusyForUserId(viewerId);
    try {
      const result = await startOrOpenConversation(viewerId);
      closeViewersSheet();
      router.push(`/chat-thread/${encodeURIComponent(String(result.match_id || ""))}` as any);
    } catch {
      // silently ignore network errors
    } finally {
      setChatBusyForUserId(null);
    }
  }, [chatBusyForUserId, closeViewersSheet]);

  const liked = currentStory ? !!likedByStoryId[currentStory.id] : false;
  const likeDisabled = currentStory ? !!pendingLikeByStoryId[currentStory.id] : false;
  const segmentGap = 5;
  const segmentHorizontalPadding = 18;
  const segmentWidth =
    currentAuthorStories.length > 0
      ? Math.max(
          8,
          (width - segmentHorizontalPadding * 2 - segmentGap * Math.max(currentAuthorStories.length - 1, 0)) /
            currentAuthorStories.length
        )
      : 0;

  const sheetTranslateY = sheetAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [height, 0],
  });
  const ownerSheetTranslateY = ownerSheetAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [height, 0],
  });

  if (loading) {
    return (
      <View style={styles.center}>
        <StatusBar style="light" translucent backgroundColor="transparent" />
        <ActivityIndicator size="large" color="#FFFFFF" />
      </View>
    );
  }

  if (!currentStory) {
    return (
      <View style={styles.center}>
        <StatusBar style="light" translucent backgroundColor="transparent" />
        <SolidSurface intensity={40} tint="dark" style={styles.unavailableCard}>
          <Text style={styles.unavailableTitle}>This status is no longer available</Text>
          <Text style={styles.unavailableText}>It may have expired or been removed.</Text>
          <View style={styles.unavailableActions}>
            <Pressable
              style={styles.unavailableButton}
              onPress={() =>
                goBackOrFallback({
                  signedInFallback: "/(tabs)/chat",
                  signedOutFallback: "/login",
                })
              }
            >
              <Text style={styles.unavailableButtonText}>Go back</Text>
            </Pressable>
            {statusOwnerId ? (
              <Pressable
                style={[styles.unavailableButton, styles.unavailableButtonSecondary]}
                onPress={() => {
                  void preloadProfileTimelinePosts(String(statusOwnerId), 1, 8, "posts");
                  router.push({
                    pathname: "/profile/[userId]",
                    params: { userId: String(statusOwnerId) },
                  } as any);
                }}
              >
                <Text style={[styles.unavailableButtonText, styles.unavailableButtonSecondaryText]}>
                  Open profile
                </Text>
              </Pressable>
            ) : null}
          </View>
        </SolidSurface>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" translucent backgroundColor="transparent" />

      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <FlatList
          ref={listRef}
          data={stories}
          horizontal
          pagingEnabled
          initialScrollIndex={currentIndex}
          keyExtractor={(item) => item.id}
          showsHorizontalScrollIndicator={false}
          renderItem={({ item, index }) => (
            <StorySlide item={item} width={width} active={index === currentIndex} paused={isVideoPaused} />
          )}
          getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
          onMomentumScrollEnd={handleMomentumScrollEnd}
          decelerationRate="fast"
          bounces={false}
        />

        <LinearGradient
          colors={["rgba(5,3,8,0.72)", "rgba(5,3,8,0.24)", "rgba(5,3,8,0)"]}
          style={[styles.topGradient, { height: insets.top + 180 }]}
          pointerEvents="none"
        />
        <LinearGradient
          colors={["rgba(5,3,8,0)", "rgba(5,3,8,0.18)", "rgba(5,3,8,0.74)"]}
          style={[styles.bottomGradient, { height: 250 + insets.bottom }]}
          pointerEvents="none"
        />

        <View style={[styles.topChrome, { paddingTop: insets.top + 10 }]}> 
          <View style={styles.progressRow}>
            {currentAuthorStories.length <= 1 ? (
              <View style={styles.progressSingleIndicator} />
            ) : (
              currentAuthorStories.map((story, index) => {
                const isPast = index < currentAuthorStoryIndex;
                const isCurrent = index === currentAuthorStoryIndex;
                return (
                  <View key={story.id} style={[styles.progressTrack, { width: segmentWidth, marginRight: index === currentAuthorStories.length - 1 ? 0 : segmentGap }]}>
                    {isPast ? <View style={[styles.progressFillStatic, { width: segmentWidth }]} /> : null}
                    {isCurrent ? (
                      <Animated.View
                        style={[
                          styles.progressFillAnimated,
                          {
                            width: progressAnim.interpolate({
                              inputRange: [0, 1],
                              outputRange: [0, segmentWidth],
                            }),
                          },
                        ]}
                      />
                    ) : null}
                  </View>
                );
              })
            )}
          </View>

          <View style={styles.identityRow}>
            <SolidSurface intensity={24} tint="dark" style={styles.identityCard}>
              <View style={styles.identityLeft}>
                <AppAvatar
                  uri={currentStory.author_photo}
                  name={currentStoryAuthorLabel}
                  size={38}
                  imageStyle={styles.avatar}
                  fallbackStyle={styles.avatarFallback}
                  initialsStyle={styles.avatarInitial}
                  logKey={`story-author:${currentStory.author_id}`}
                />
                <View style={styles.identityMeta}>
                  <View style={styles.authorNameRow}>
                    <Text style={styles.authorName} numberOfLines={1}>{currentStoryAuthorLabel}</Text>
                    {currentStory.author_is_verified ? <VerifiedBadge variant="campus" size={14} /> : null}
                  </View>
                  <Text style={styles.authorTime}>{formatRelativeStoryTime(currentStory.created_at)}</Text>
                </View>
              </View>

              <View style={styles.identityActions}>
                {isOwner ? (
                  <Pressable style={styles.iconButton} onPress={openOwnerActionsSheet}>
                    <MaterialIcons name="more-horiz" size={20} color="#FFFFFF" />
                  </Pressable>
                ) : null}
                <Pressable
                  style={styles.iconButton}
                  onPress={() =>
                    goBackOrFallback({
                      signedInFallback: "/(tabs)/chat",
                      signedOutFallback: "/login",
                    })
                  }
                >
                  <MaterialIcons name="close" size={20} color="#FFFFFF" />
                </Pressable>
              </View>
            </SolidSurface>
          </View>
        </View>

        <View style={[styles.tapLayer, { top: insets.top + 92, bottom: 132 + insets.bottom }]}> 
          <Pressable
            style={styles.tapZone}
            onPress={goPrev}
            onLongPress={handleLongPress}
            onPressOut={handlePressOut}
            delayLongPress={180}
          />
          <Pressable
            style={styles.tapZone}
            onPress={goNext}
            onLongPress={handleLongPress}
            onPressOut={handlePressOut}
            delayLongPress={180}
          />
        </View>

        <Animated.View
          style={[
            styles.bottomChrome,
            {
              paddingBottom: Math.max(10, insets.bottom + 6),
              bottom: isOwner ? 0 : replyKeyboardOffsetAnim,
            },
          ]}
        > 
          {!!currentStory.caption ? (
            <SolidSurface intensity={18} tint="dark" style={styles.captionPill}>
              <Text style={styles.captionText} numberOfLines={2}>{currentStory.caption}</Text>
            </SolidSurface>
          ) : null}

          {replyFeedback ? (
            <Animated.View
              style={[
                styles.replyFeedbackWrap,
                {
                  opacity: feedbackOpacity,
                  transform: [{ translateY: feedbackTranslateY }],
                },
              ]}
            >
              <SolidSurface intensity={18} tint="dark" style={styles.replyFeedbackPill}>
                <Text style={styles.replyFeedbackText}>{replyFeedback}</Text>
              </SolidSurface>
            </Animated.View>
          ) : null}

          <Animated.View style={{ opacity: replyBarOpacity }}>
          {isOwner ? (
            /* ── Owner mode: tap to see viewers ── */
            <Pressable onPress={openViewersSheet}>
              <SolidSurface intensity={26} tint="dark" style={styles.viewersBar}>
                <View style={styles.viewersBarContent}>
                  <MaterialIcons name="visibility" size={17} color={COLORS.lightText} />
                  <Text style={styles.viewersBarText}>{ownerAudienceCount} views</Text>
                  {(currentStory.likes_count ?? 0) > 0 ? (
                    <>
                      <MaterialIcons name="favorite" size={15} color={ACCENT_DEEP} />
                      <Text style={styles.viewersBarText}>{currentStory.likes_count}</Text>
                    </>
                  ) : null}
                </View>
                <Text style={styles.viewersBarCta}>Tap to see viewers</Text>
              </SolidSurface>
            </Pressable>
          ) : (
            /* ── Viewer mode: reply bar ── */
            <SolidSurface intensity={26} tint="dark" style={styles.replyBar}>
              <ComposerTextField
                value={replyText}
                onChangeText={handleReplyChange}
                onFocus={handleReplyFocus}
                onBlur={handleReplyBlur}
                placeholder="Reply to status..."
                placeholderTextColor="rgba(255,255,255,0.55)"
                containerStyle={styles.replyInputWrap}
                inputStyle={styles.replyInput}
                leftAccessory={
                  <MaterialIcons
                    name="chat-bubble-outline"
                    size={16}
                    color="rgba(255,255,255,0.66)"
                  />
                }
                autoCorrect={false}
                showSoftInputOnFocus
                returnKeyType="send"
                onSubmitEditing={handleSendReply}
              />

            <View style={styles.replyActionSlot}>
              <Animated.View
                pointerEvents={hasReplyText ? "none" : "auto"}
                style={[
                  styles.actionLayer,
                  {
                    opacity: actionAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
                    transform: [
                      {
                        scale: Animated.multiply(
                          likeScale,
                          actionAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] })
                        ),
                      },
                    ],
                  },
                ]}
              >
                <Pressable
                  style={[styles.likeButton, liked ? styles.likeButtonActive : styles.likeButtonIdle]}
                  onPress={handleLikePress}
                  disabled={likeDisabled}
                >
                  <MaterialIcons
                    name={liked ? "favorite" : "favorite-border"}
                    size={20}
                    color="#FFFFFF"
                  />
                </Pressable>
              </Animated.View>

              <Animated.View
                pointerEvents={hasReplyText ? "auto" : "none"}
                style={[
                  styles.actionLayer,
                  {
                    opacity: actionAnim,
                    transform: [
                      {
                        scale: actionAnim.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }),
                      },
                    ],
                  },
                ]}
              >
                <Pressable style={styles.sendButton} onPress={handleSendReply} disabled={sendingReply}>
                  <LinearGradient
                    colors={[ACCENT, ACCENT_DEEP]}
                    start={{ x: 0, y: 0.2 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.sendButtonGradient}
                  >
                    <Text style={styles.sendButtonText}>Send</Text>
                  </LinearGradient>
                </Pressable>
              </Animated.View>
            </View>
          </SolidSurface>
          )}
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>

      {/* ── Viewers Sheet Modal ─────────────────────────────────────────── */}
      <Modal
        visible={showViewersSheet}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={closeViewersSheet}
      >
        <Pressable style={styles.sheetBackdrop} onPress={closeViewersSheet} />
        <Animated.View
          style={[
            styles.sheetContainer,
            { paddingBottom: insets.bottom + 12, transform: [{ translateY: sheetTranslateY }] },
          ]}
        >
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Viewers</Text>
            <View style={styles.sheetHeaderStats}>
              <MaterialIcons name="visibility" size={15} color={COLORS.lightText} />
              <Text style={styles.sheetStatText}>{ownerAudienceCount}</Text>
              {(currentStory.likes_count ?? 0) > 0 ? (
                <>
                  <MaterialIcons name="favorite" size={13} color={ACCENT_DEEP} />
                  <Text style={styles.sheetStatText}>{currentStory.likes_count}</Text>
                </>
              ) : null}
            </View>
          </View>
          {loadingViewers ? (
            <View style={styles.sheetLoader}>
              <ActivityIndicator color={ACCENT} />
            </View>
          ) : viewers.length === 0 ? (
            <View style={styles.sheetEmpty}>
              <Text style={styles.sheetEmptyText}>No viewers yet</Text>
            </View>
          ) : (
            <FlatList
              style={styles.sheetScroll}
              contentContainerStyle={styles.sheetScrollContent}
              data={viewers}
              keyExtractor={(viewer) => viewer.viewer_id}
              renderItem={({ item }) => (
                <ViewerRow
                  viewer={item}
                  chatBusy={chatBusyForUserId === item.viewer_id}
                  onChatPress={handleChatWithViewer}
                />
              )}
              onEndReached={loadMoreViewers}
              onEndReachedThreshold={0.4}
              showsVerticalScrollIndicator={false}
              initialNumToRender={12}
              maxToRenderPerBatch={12}
              updateCellsBatchingPeriod={16}
              windowSize={8}
              removeClippedSubviews
              ListFooterComponent={
                loadingMoreViewers ? (
                  <View style={styles.sheetListFooter}>
                    <ActivityIndicator color={ACCENT} />
                  </View>
                ) : null
              }
            />
          )}
        </Animated.View>
      </Modal>

      <Modal
        visible={showOwnerActionsSheet}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={closeOwnerActionsSheet}
      >
        <Pressable style={styles.sheetBackdrop} onPress={closeOwnerActionsSheet} />
        <Animated.View
          style={[
            styles.ownerSheetContainer,
            { paddingBottom: insets.bottom + 12, transform: [{ translateY: ownerSheetTranslateY }] },
          ]}
        >
          <View style={styles.sheetHandle} />
          <View style={styles.ownerSheetHeader}>
            <Text style={styles.ownerSheetTitle}>Status actions</Text>
          </View>
          <Pressable
            style={[styles.ownerSheetAction, deletingStory && styles.ownerSheetActionDisabled]}
            onPress={confirmDeleteCurrentStory}
            disabled={deletingStory}
          >
            <View style={styles.ownerSheetActionLeft}>
              <View style={styles.ownerSheetDeleteIconWrap}>
                {deletingStory ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <MaterialIcons name="delete-outline" size={20} color="#FFFFFF" />
                )}
              </View>
              <View>
                <Text style={styles.ownerSheetDeleteText}>Delete status</Text>
                <Text style={styles.ownerSheetActionHint}>Remove this status from CampusMatch</Text>
              </View>
            </View>
          </Pressable>
          <Pressable style={styles.ownerSheetCancelButton} onPress={closeOwnerActionsSheet}>
            <Text style={styles.ownerSheetCancelText}>Cancel</Text>
          </Pressable>
        </Animated.View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  center: {
    flex: 1,
    backgroundColor: COLORS.background,
    justifyContent: "center",
    alignItems: "center",
  },
  unavailableText: {
    color: COLORS.lightText,
    fontSize: 13,
    textAlign: "center",
    marginTop: 4,
  },
  unavailableCard: {
    width: "84%",
    maxWidth: 360,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    backgroundColor: "rgba(33, 22, 48, 0.5)",
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  unavailableTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "800",
    textAlign: "center",
  },
  unavailableActions: {
    marginTop: 14,
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  unavailableButton: {
    borderRadius: 999,
    backgroundColor: "rgba(244,95,162,0.24)",
    borderWidth: 1,
    borderColor: "rgba(255,172,218,0.58)",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  unavailableButtonSecondary: {
    backgroundColor: "rgba(255,255,255,0.12)",
    borderColor: "rgba(255,255,255,0.28)",
  },
  unavailableButtonText: {
    color: "#FFE8F7",
    fontSize: 12,
    fontWeight: "800",
  },
  unavailableButtonSecondaryText: {
    color: COLORS.text,
  },
  slide: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  media: {
    width: "100%",
    height: "100%",
  },
  topGradient: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
  bottomGradient: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
  },
  topChrome: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 18,
  },
  progressRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  progressSingleIndicator: {
    width: 28,
    height: 4,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.38)",
  },
  progressTrack: {
    height: 4,
    borderRadius: 999,
    backgroundColor: COLORS.trackFuture,
    overflow: "hidden",
  },
  progressFillStatic: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.82)",
  },
  progressFillAnimated: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
  },
  identityRow: {
    marginTop: 12,
  },
  identityCard: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
    backgroundColor: "rgba(18,12,26,0.38)",
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    overflow: "hidden",
  },
  identityLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  avatarFallback: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  avatarInitial: {
    color: COLORS.text,
    fontWeight: "800",
    fontSize: 16,
  },
  identityMeta: {
    flex: 1,
    minWidth: 0,
  },
  authorName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "800",
  },
  authorTime: {
    marginTop: 2,
    color: COLORS.lightText,
    fontSize: 12,
    fontWeight: "600",
  },
  identityActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  tapLayer: {
    position: "absolute",
    left: 0,
    right: 0,
    flexDirection: "row",
  },
  tapZone: {
    flex: 1,
  },
  bottomChrome: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
  },
  captionPill: {
    alignSelf: "flex-start",
    maxWidth: "86%",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(15,11,22,0.3)",
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 10,
    overflow: "hidden",
  },
  captionText: {
    color: COLORS.text,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  replyFeedbackWrap: {
    alignSelf: "center",
    marginBottom: 10,
  },
  replyFeedbackPill: {
    borderRadius: 999,
    backgroundColor: "rgba(21,14,28,0.5)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    overflow: "hidden",
  },
  replyFeedbackText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "700",
  },
  replyBar: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    backgroundColor: COLORS.glassDark,
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    overflow: "hidden",
  },
  replyInputWrap: {
    minHeight: 48,
    flex: 1,
    borderColor: COLORS.inputBorder,
    backgroundColor: COLORS.inputBg,
  },
  replyInput: {
    color: COLORS.text,
    fontSize: 14,
    backgroundColor: "transparent",
  },
  replyActionSlot: {
    width: 84,
    height: 48,
    position: "relative",
    justifyContent: "center",
    alignItems: "center",
  },
  actionLayer: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
  },
  likeButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
  },
  likeButtonIdle: {
    backgroundColor: "rgba(255,255,255,0.06)",
    borderColor: "rgba(255,255,255,0.36)",
  },
  likeButtonActive: {
    backgroundColor: ACCENT_DEEP,
    borderColor: "rgba(255,255,255,0.3)",
  },
  sendButton: {
    width: "100%",
    height: "100%",
    borderRadius: 18,
    overflow: "hidden",
  },
  sendButtonGradient: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
  },
  sendButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  // ── Header badge ──
  authorNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 1,
  },
  // ── Owner mode viewers bar ──
  viewersBar: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    backgroundColor: COLORS.glassDark,
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignItems: "center",
    overflow: "hidden",
  },
  viewersBarContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  viewersBarText: {
    color: COLORS.lightText,
    fontSize: 13,
    fontWeight: "700",
  },
  viewersBarCta: {
    marginTop: 4,
    color: "rgba(255,255,255,0.4)",
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.3,
  },
  ownerSheetContainer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: COLORS.sheetBg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  ownerSheetHeader: {
    paddingHorizontal: 4,
    paddingTop: 12,
    paddingBottom: 10,
  },
  ownerSheetTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "800",
  },
  ownerSheetAction: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(255,255,255,0.06)",
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  ownerSheetActionDisabled: {
    opacity: 0.72,
  },
  ownerSheetActionLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  ownerSheetDeleteIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(244,95,122,0.88)",
    alignItems: "center",
    justifyContent: "center",
  },
  ownerSheetDeleteText: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "800",
  },
  ownerSheetActionHint: {
    marginTop: 2,
    color: COLORS.lightText,
    fontSize: 12,
  },
  ownerSheetCancelButton: {
    marginTop: 12,
    marginBottom: 4,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 15,
  },
  ownerSheetCancelText: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "800",
  },
  // ── Viewers sheet ──
  sheetBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  sheetContainer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    maxHeight: "80%",
    backgroundColor: COLORS.sheetBg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignSelf: "center",
    marginTop: 12,
    marginBottom: 4,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.08)",
  },
  sheetTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "800",
  },
  sheetHeaderStats: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  sheetStatText: {
    color: COLORS.lightText,
    fontSize: 13,
    fontWeight: "700",
  },
  sheetLoader: {
    paddingVertical: 36,
    alignItems: "center",
  },
  sheetEmpty: {
    paddingVertical: 36,
    alignItems: "center",
  },
  sheetEmptyText: {
    color: COLORS.lightText,
    fontSize: 14,
  },
  sheetScroll: {
    flex: 1,
  },
  sheetScrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    backgroundColor: THEME_BG,
  },
  sheetListFooter: {
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 8,
    paddingBottom: 2,
  },
  // ── Viewer row ──
  viewerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    paddingHorizontal: 10,
    marginHorizontal: -2,
    borderRadius: 18,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.06)",
  },
  viewerRowLiked: {
    backgroundColor: "rgba(209,91,251,0.08)",
    borderColor: "rgba(209,91,251,0.16)",
    borderWidth: 1,
  },
  viewerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
    minWidth: 0,
  },
  viewerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  viewerAvatarFallback: {
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  viewerAvatarInitial: {
    color: COLORS.text,
    fontWeight: "800",
    fontSize: 16,
  },
  viewerInfo: {
    flex: 1,
    minWidth: 0,
  },
  viewerNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  viewerName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
    flexShrink: 1,
  },
  viewerMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 5,
    flexWrap: "wrap",
  },
  viewerInteractionPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
  },
  viewerInteractionPillLiked: {
    backgroundColor: "rgba(209,91,251,0.16)",
    borderColor: "rgba(209,91,251,0.34)",
  },
  viewerInteractionPillViewed: {
    backgroundColor: "rgba(255,255,255,0.06)",
    borderColor: "rgba(255,255,255,0.12)",
  },
  viewerInteractionText: {
    fontSize: 11,
    fontWeight: "800",
  },
  viewerInteractionTextLiked: {
    color: "#F3D9FF",
  },
  viewerInteractionTextViewed: {
    color: "#D2C4DB",
  },
  viewerTime: {
    color: COLORS.lightText,
    fontSize: 12,
  },
  viewerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  viewerChatBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(244,95,162,0.12)",
    borderWidth: 1,
    borderColor: "rgba(244,95,162,0.25)",
  },
  viewerChatBtnBusy: {
    opacity: 0.5,
  },
});
