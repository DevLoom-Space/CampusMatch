import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "expo-image";
import { MaterialIcons } from "@expo/vector-icons";
import Ionicons from "@expo/vector-icons/Ionicons";
import { VideoView, useVideoPlayer } from "expo-video";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Slider from "@react-native-community/slider";
import AnimatedRe, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { AppAvatar } from "@/components/ui/app-avatar";
import { ComposerTextField } from "@/components/ui/composer-text-field";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { AppPalette } from "@/constants/palette";
import type { Comment, Post } from "@/src/api/posts";

type Props = {
  post: Post;
  initialIndex: number;
  onClose: () => void;
  onLike: () => void;
  onOpenComments: () => void;
  onShare: () => void;
  onOpenProfile: () => void;
  onOpenMoreActions: () => void;
  onSave: () => void;
  commentText?: string;
  onCommentTextChange?: (text: string) => void;
  onCommentSubmit?: () => void;
  commentSubmitting?: boolean;
  replyingToComment?: Comment | null;
  onClearReply?: () => void;
  onCommentLike?: (commentId: string) => void;
  onCommentDislike?: (comment: Comment) => void;
  onCommentReply?: (comment: Comment) => void;
  commentLikeBusyById?: Record<string, boolean>;
  commentDislikesById?: Record<string, boolean>;
  currentUserName?: string;
  currentUserAvatar?: string | null;
  commentInputRef?: React.RefObject<TextInput | null>;
  keyboardOffset?: number;
};

type SnapName = "PEEK" | "HALF" | "FULL";

const HEADER_HEIGHT = 64;
const SPRING = { damping: 20, stiffness: 200 };

function formatPostTime(isoDate: string) {
  const created = new Date(isoDate).getTime();
  if (!Number.isFinite(created)) return "";
  const diff = Math.max(0, Date.now() - created);
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < hour) return `${Math.max(1, Math.floor(diff / minute))}m`;
  if (diff < day) return `${Math.floor(diff / hour)}h`;
  if (diff < day * 7) return `${Math.floor(diff / day)}d`;
  return new Date(isoDate).toLocaleDateString();
}

function formatDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function extractReplyHandle(comment: Comment) {
  const handle = (comment.author_name || "student")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.|\.$/g, "");
  return handle ? `@${handle}` : "@student";
}

function FullscreenVideo({
  uri,
  visible,
  immersive,
}: {
  uri: string;
  visible: boolean;
  immersive: boolean;
}) {
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [status, setStatus] = useState("loading");
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [scrubberActive, setScrubberActive] = useState(false);
  const [scrubberWidth, setScrubberWidth] = useState(1);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [volume, setVolume] = useState(1);

  const player = useVideoPlayer(uri, (videoPlayer) => {
    videoPlayer.muted = true;
    videoPlayer.loop = true;
    videoPlayer.timeUpdateEventInterval = 0.25;
    videoPlayer.play();
  });

  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);

  useEffect(() => {
    player.volume = volume;
  }, [player, volume]);

  useEffect(() => {
    player.playbackRate = playbackRate;
  }, [player, playbackRate]);

  useEffect(() => {
    if (!controlsVisible || immersive) return;
    const timeout = setTimeout(() => setControlsVisible(false), 3500);
    return () => clearTimeout(timeout);
  }, [controlsVisible, immersive, playing, currentTime]);

  useEffect(() => {
    const statusSubscription = player.addListener("statusChange", (event) =>
      setStatus(event.status)
    );
    const timeSubscription = player.addListener("timeUpdate", (event) =>
      setCurrentTime(Number(event.currentTime || 0))
    );
    return () => {
      statusSubscription.remove();
      timeSubscription.remove();
    };
  }, [player]);

  useEffect(() => {
    if (!visible) {
      player.pause();
      setPlaying(false);
    }
  }, [player, visible]);

  useEffect(() => {
    const interval = setInterval(() => {
      const nextDuration = Number(player.duration || 0);
      const nextTime = Number(player.currentTime || 0);
      if (Number.isFinite(nextDuration)) setDuration(nextDuration);
      if (Number.isFinite(nextTime)) setCurrentTime(nextTime);
    }, 250);
    return () => clearInterval(interval);
  }, [player]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        player.pause();
        setPlaying(false);
      }
    });
    return () => subscription.remove();
  }, [player]);

  const togglePlayback = () => {
    if (playing) {
      player.pause();
      setPlaying(false);
    } else {
      player.play();
      setPlaying(true);
    }
  };

  const seekToProgress = (progress: number) => {
    if (duration <= 0) return;
    const nextTime = clamp(progress, 0, 1) * duration;
    if (typeof player.seekBy === "function") {
      player.seekBy(nextTime - currentTime);
    } else if (typeof (player as any).seekTo === "function") {
      (player as any).seekTo(nextTime);
    }
  };

  const progress = duration > 0 ? clamp(currentTime / duration, 0, 1) : 0;

  return (
    <View style={styles.videoWrap}>
      {status === "loading" ? (
        <ActivityIndicator
          style={styles.loader}
          size="large"
          color={AppPalette.brand.primary}
        />
      ) : null}
      {status === "error" ? (
        <View style={styles.errorState}>
          <MaterialIcons name="error-outline" size={38} color="#FFFFFF" />
          <Text style={styles.errorText}>This video could not be played.</Text>
          <Pressable
            style={styles.retryButton}
            onPress={() => {
              setStatus("loading");
              player.replay();
              setPlaying(true);
            }}
          >
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          nativeControls={false}
          allowsFullscreen={false}
        />
      )}

      {!immersive && status !== "error" ? (
        <Pressable
          accessibilityLabel="Toggle video controls"
          onPress={() => setControlsVisible((current) => !current)}
          style={StyleSheet.absoluteFill}
        />
      ) : null}

      {!immersive && controlsVisible && status !== "error" ? (
        <>
          <Pressable
            accessibilityLabel={muted ? "Turn video sound on" : "Mute video"}
            onPress={(event) => {
              event.stopPropagation();
              setMuted((current) => !current);
            }}
            style={styles.soundButton}
          >
            <MaterialIcons
              name={muted ? "volume-off" : "volume-up"}
              size={20}
              color="#FFFFFF"
            />
          </Pressable>
          <View style={styles.centerControls}>
            <Pressable
              accessibilityLabel="Skip backward 10 seconds"
              onPress={() => player.seekBy(-10)}
              style={styles.centerControlButton}
            >
              <MaterialIcons name="replay-10" size={26} color="#FFFFFF" />
            </Pressable>
            <Pressable
              accessibilityLabel={playing ? "Pause video" : "Play video"}
              onPress={togglePlayback}
              style={styles.videoPlayButton}
            >
              <Ionicons
                name={playing ? "pause" : "play"}
                size={22}
                color="#FFFFFF"
              />
            </Pressable>
            <Pressable
              accessibilityLabel="Skip forward 10 seconds"
              onPress={() => player.seekBy(10)}
              style={styles.centerControlButton}
            >
              <MaterialIcons name="forward-10" size={26} color="#FFFFFF" />
            </Pressable>
          </View>
          <View style={styles.videoControlPanel}>
            <Slider
              value={progress}
              minimumValue={0}
              maximumValue={1}
              onValueChange={(nextProgress) => seekToProgress(nextProgress)}
              onSlidingStart={() => setScrubberActive(true)}
              onSlidingComplete={() => setScrubberActive(false)}
              minimumTrackTintColor="#5F4FEC"
              maximumTrackTintColor="rgba(255,255,255,0.35)"
              thumbTintColor="#FFFFFF"
              style={scrubberActive ? styles.progressSliderActive : styles.progressSlider}
            />
            <View style={styles.videoControlMeta}>
              <Text style={styles.videoDurationInline}>
                {formatDuration(currentTime)} / {formatDuration(duration)}
              </Text>
              <View style={styles.speedControls}>
                {[0.5, 1, 1.5, 2].map((rate) => (
                  <Pressable
                    key={rate}
                    onPress={() => setPlaybackRate(rate)}
                    style={[
                      styles.speedButton,
                      playbackRate === rate && styles.speedButtonActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.speedText,
                        playbackRate === rate && styles.speedTextActive,
                      ]}
                    >
                      {rate}x
                    </Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.volumeControl}>
                <Ionicons name="volume-high" size={16} color="#FFFFFF" />
                <Slider
                  value={volume}
                  minimumValue={0}
                  maximumValue={1}
                  onValueChange={setVolume}
                  minimumTrackTintColor="#5F4FEC"
                  maximumTrackTintColor="rgba(255,255,255,0.35)"
                  thumbTintColor="#FFFFFF"
                  style={styles.volumeSlider}
                />
              </View>
            </View>
          </View>
        </>
      ) : null}

      <View
        onLayout={(event) => setScrubberWidth(event.nativeEvent.layout.width)}
        onTouchStart={(event) => {
          setScrubberActive(true);
          seekToProgress(clamp(event.nativeEvent.locationX / Math.max(scrubberWidth, 1), 0, 1));
        }}
        onTouchMove={(event) => {
          seekToProgress(clamp(event.nativeEvent.locationX / Math.max(scrubberWidth, 1), 0, 1));
        }}
        onTouchEnd={() => setScrubberActive(false)}
        onTouchCancel={() => setScrubberActive(false)}
          style={[
            styles.scrubber,
            scrubberActive && styles.scrubberActive,
          ]}
      >
        <View
          style={[
            styles.scrubberProgress,
            {
              width: `${progress * 100}%`,
            },
          ]}
        />
      </View>

    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0B0A12" },
  header: {
    position: "absolute",
    left: 12,
    right: 12,
    zIndex: 30,
    height: 64,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  authorButton: {
    minHeight: 44,
    maxWidth: "70%",
    flexDirection: "row",
    alignItems: "center",
  },
  authorText: { marginLeft: 9 },
  authorNameRow: { flexDirection: "row", alignItems: "center" },
  authorName: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  timestamp: { color: "rgba(255,255,255,0.72)", fontSize: 12, marginTop: 1 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(11,10,18,0.72)",
  },
  mediaArea: { position: "absolute", left: 0, right: 0, zIndex: 10 },
  emptyMedia: { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyMediaText: { color: "#FFFFFF", marginTop: 8 },
  counter: {
    position: "absolute",
    alignSelf: "center",
    zIndex: 16,
    color: "#FFFFFF",
    fontWeight: "800",
    backgroundColor: "rgba(11,10,18,0.82)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 14,
  },
  tray: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 20,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
  },
  dragHandleArea: { height: 74, alignItems: "center" },
  dragHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    marginTop: 8,
    backgroundColor: "#D8D4E1",
  },
  trayActions: {
    width: "100%",
    height: 44,
    marginTop: 6,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
  },
  trayAction: {
    height: 44,
    minWidth: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  trayCount: { color: AppPalette.text.primary, fontSize: 13, fontWeight: "800" },
  traySpacer: { flex: 1 },
  trayIcon: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  peekComments: { paddingHorizontal: 16 },
  peekComment: {
    height: 21,
    color: AppPalette.text.secondary,
    fontSize: 13,
  },
  peekCommentName: { color: AppPalette.text.primary, fontWeight: "800" },
  commentListContent: { paddingHorizontal: 16, paddingBottom: 8 },
  commentRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingVertical: 7,
  },
  commentBody: { flex: 1 },
  commentNameRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  commentName: {
    color: AppPalette.text.primary,
    fontSize: 14,
    fontWeight: "600",
  },
  commentText: {
    color: AppPalette.text.primary,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 2,
  },
  commentActions: {
    height: 30,
    flexDirection: "row",
    alignItems: "center",
  },
  commentAction: {
    height: 30,
    minWidth: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  commentActionText: { color: AppPalette.text.secondary, fontSize: 12 },
  replyAction: { height: 30, justifyContent: "center" },
  replyActionText: {
    color: AppPalette.text.secondary,
    fontSize: 12,
    fontWeight: "700",
  },
  emptyComments: {
    color: AppPalette.text.secondary,
    textAlign: "center",
    paddingVertical: 20,
  },
  replyBanner: {
    minHeight: 42,
    marginHorizontal: 12,
    borderRadius: 12,
    backgroundColor: AppPalette.background.surfaceSoft,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
  },
  replyBannerText: {
    color: AppPalette.brand.primary,
    fontSize: 12,
    fontWeight: "700",
  },
  composer: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
  },
  composerInput: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
    backgroundColor: AppPalette.background.surfaceSoft,
    paddingHorizontal: 14,
  },
  composerText: { color: AppPalette.text.primary, fontSize: 14 },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#5F4FEC",
  },
  sendButtonDisabled: { opacity: 0.45 },
  immersiveBar: {
    position: "absolute",
    left: 10,
    right: 10,
    zIndex: 30,
    height: 72,
    borderRadius: 28,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
  },
  immersiveAction: {
    height: 44,
    minWidth: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  immersiveCount: { color: AppPalette.text.primary, fontWeight: "800" },
  immersiveCommentPill: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    backgroundColor: AppPalette.background.surfaceSoft,
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  immersiveCommentText: { color: AppPalette.text.secondary },
  videoWrap: { flex: 1, backgroundColor: "#000000" },
  loader: { position: "absolute", alignSelf: "center", zIndex: 10 },
  errorState: { flex: 1, alignItems: "center", justifyContent: "center" },
  errorText: { color: "#FFFFFF", marginVertical: 10 },
  retryButton: {
    height: 44,
    borderRadius: 22,
    backgroundColor: "#5F4FEC",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  retryText: { color: "#FFFFFF", fontWeight: "800" },
  soundButton: {
    position: "absolute",
    right: 12,
    top: 12,
    zIndex: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(11,10,18,0.72)",
  },
  videoPlayButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(11,10,18,0.72)",
  },
  centerControls: {
    position: "absolute",
    left: 0,
    right: 0,
    top: "50%",
    marginTop: -22,
    zIndex: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 18,
  },
  centerControlButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(11,10,18,0.72)",
  },
  videoControlPanel: {
    position: "absolute",
    left: 10,
    right: 10,
    bottom: 10,
    zIndex: 15,
    borderRadius: 16,
    backgroundColor: "rgba(11,10,18,0.82)",
    paddingHorizontal: 10,
    paddingBottom: 8,
  },
  progressSlider: {
    width: "100%",
    height: 28,
  },
  progressSliderActive: {
    width: "100%",
    height: 36,
  },
  videoControlMeta: {
    flexDirection: "row",
    alignItems: "center",
  },
  videoDurationInline: {
    color: "#FFFFFF",
    fontSize: 11,
  },
  speedControls: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  speedButton: {
    height: 28,
    minWidth: 38,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  speedButtonActive: {
    backgroundColor: "#5F4FEC",
  },
  speedText: {
    color: "rgba(255,255,255,0.78)",
    fontSize: 11,
  },
  speedTextActive: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  volumeControl: {
    width: 86,
    marginLeft: 6,
    flexDirection: "row",
    alignItems: "center",
  },
  volumeSlider: {
    flex: 1,
    height: 28,
  },
  scrubber: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 14,
    height: 2,
    backgroundColor: "rgba(255,255,255,0.28)",
  },
  scrubberActive: { height: 4 },
  scrubberProgress: { height: "100%", backgroundColor: "#5F4FEC" },
  videoDuration: {
    position: "absolute",
    right: 12,
    bottom: 10,
    zIndex: 13,
    color: "#FFFFFF",
    fontSize: 11,
  },
});

export function PostMediaViewer({
  post,
  initialIndex,
  onClose,
  onLike,
  onOpenComments,
  onShare,
  onOpenProfile,
  onOpenMoreActions,
  onSave,
  commentText = "",
  onCommentTextChange,
  onCommentSubmit,
  commentSubmitting = false,
  replyingToComment,
  onClearReply,
  onCommentLike,
  onCommentDislike,
  onCommentReply,
  commentLikeBusyById = {},
  commentDislikesById = {},
  currentUserName,
  currentUserAvatar,
  commentInputRef,
  keyboardOffset,
}: Props) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const photos = Array.isArray(post.photos) ? post.photos : [];
  const isVideo = Boolean(post.video_url);
  const [index, setIndex] = useState(Math.max(0, initialIndex));
  const carouselRef = useRef<ScrollView>(null);
  const [naturalPhotoSize, setNaturalPhotoSize] = useState<{ width: number; height: number } | null>(null);
  const [snap, setSnap] = useState<SnapName>("PEEK");
  const [immersive, setImmersive] = useState(false);
  const [trayVisible, setTrayVisible] = useState(true);

  const initialRatio = isVideo ? 16 / 9 : naturalPhotoSize
    ? naturalPhotoSize.width / naturalPhotoSize.height
    : 1;
  const mediaWidth = width;
  const containedMediaHeight = clamp(
    mediaWidth / Math.max(initialRatio, 0.1),
    180,
    height
  );

  const peekHeight = clamp(
    height - insets.top - HEADER_HEIGHT - containedMediaHeight - 12,
    240,
    height * 0.45
  );
  const halfHeight = height * 0.55;
  const fullHeight = height * 0.92;

  const trayTranslateY = useSharedValue(0);
  const trayGestureOrigin = useSharedValue(0);
  const dismissY = useSharedValue(0);
  const dismissScale = useSharedValue(1);
  const backdropOpacity = useSharedValue(1);
  const pinchScale = useSharedValue(1);
  const pinchSavedScale = useSharedValue(1);
  const immersiveOpacity = useSharedValue(1);

  const snapLabelToTranslate = (name: SnapName) => {
    if (name === "HALF") return -(halfHeight - peekHeight);
    if (name === "FULL") return -(fullHeight - peekHeight);
    return 0;
  };

  const hapticSnap = (name: SnapName) => {
    Haptics.selectionAsync().catch(() => undefined);
    setSnap(name);
  };

  const snapTray = (name: SnapName) => {
    trayTranslateY.value = withSpring(snapLabelToTranslate(name), SPRING);
    runOnJS(hapticSnap)(name);
  };

  const closeViewer = () => {
    dismissScale.value = withTiming(0.85, { duration: 220 });
    dismissY.value = withTiming(height * 0.18, { duration: 220 });
    backdropOpacity.value = withTiming(0, { duration: 220 });
    setTimeout(onClose, 220);
  };

  const collapseOrClose = () => {
    if (immersive) {
      setImmersive(false);
      immersiveOpacity.value = withTiming(1, { duration: 180 });
      return;
    }
    if (snap === "FULL") {
      snapTray("HALF");
      return;
    }
    if (snap === "HALF") {
      snapTray("PEEK");
      return;
    }
    closeViewer();
  };

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      collapseOrClose();
      return true;
    });
    return () => subscription.remove();
  });

  useEffect(() => {
    if (!isVideo && carouselRef.current) {
      requestAnimationFrame(() => {
        carouselRef.current?.scrollTo({
          x: width * index,
          y: 0,
          animated: false,
        });
      });
    }
  }, [isVideo, width, index]);

  useEffect(() => {
    setTrayVisible(!immersive);
  }, [immersive]);

  const trayHeightStyle = useAnimatedStyle(() => ({
    height: interpolate(
      trayTranslateY.value,
      [-(fullHeight - peekHeight), -(halfHeight - peekHeight), 0],
      [fullHeight, halfHeight, peekHeight],
      "clamp"
    ),
  }));

  const trayTranslateStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: trayTranslateY.value }],
  }));

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const mediaAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: dismissY.value },
      { scale: pinchScale.value * dismissScale.value },
    ],
  }));

  const immersiveStyle = useAnimatedStyle(() => ({
    opacity: immersiveOpacity.value,
  }));

  const trayGesture = Gesture.Pan()
    .onStart(() => {
      trayGestureOrigin.value = trayTranslateY.value;
    })
    .onUpdate((event) => {
      const next = clamp(
        trayGestureOrigin.value + event.translationY,
        -(fullHeight - peekHeight),
        0
      );
      trayTranslateY.value = next;
    })
    .onEnd((event) => {
      const currentY = trayTranslateY.value;
      const fullDistance = fullHeight - peekHeight;
      const halfDistance = halfHeight - peekHeight;
      let target: SnapName = "PEEK";
      if (currentY <= -fullDistance * 0.72) target = "FULL";
      else if (currentY <= -halfDistance * 0.52) target = "HALF";
      runOnJS(snapTray)(target);
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onStart(() => {
      runOnJS(onLike)();
    });

  const singleTap = Gesture.Tap()
    .numberOfTaps(1)
    .onStart(() => {
      const nextImmersive = !immersive;
      runOnJS(setImmersive)(nextImmersive);
      runOnJS(setTrayVisible)(!nextImmersive);
      immersiveOpacity.value = withTiming(nextImmersive ? 0 : 1, { duration: 180 });
    });

  const pinchGesture = Gesture.Pinch()
    .onStart(() => {
      pinchSavedScale.value = pinchScale.value;
    })
    .onUpdate((event) => {
      pinchScale.value = clamp(pinchSavedScale.value * event.scale, 1, 3);
    })
    .onEnd(() => {
      if (pinchScale.value < 1.08) pinchScale.value = withSpring(1, SPRING);
    });

  const mediaDownGesture = Gesture.Pan()
    .enabled(snap === "PEEK" && !immersive && pinchScale.value <= 1.02)
    .onUpdate((event) => {
      if (event.translationY > 0) {
        dismissY.value = event.translationY;
        dismissScale.value = interpolate(
          event.translationY,
          [0, height * 0.35],
          [1, 0.85],
          "clamp"
        );
        backdropOpacity.value = interpolate(
          event.translationY,
          [0, height * 0.35],
          [1, 0],
          "clamp"
        );
      }


    })
    .onEnd((event) => {
      if (event.translationY > 140 || event.velocityY > 900) {
        runOnJS(closeViewer)();
      } else {
        dismissY.value = withSpring(0, SPRING);
        dismissScale.value = withSpring(1, SPRING);
        backdropOpacity.value = withTiming(1, { duration: 180 });
      }
    });

  const mediaGesture = Gesture.Race(
    Gesture.Exclusive(doubleTap, singleTap),
    pinchGesture,
    mediaDownGesture
  );

  const comments = useMemo(() => post.comments || [], [post.comments]);

  const renderComment = ({ item: comment }: { item: Comment }) => {
    const isLiked = !!comment.is_liked;
    const likeBusy = !!commentLikeBusyById[comment.id];
    return (
      <View style={styles.commentRow}>
        <AppAvatar
          uri={comment.author_photo || null}
          name={comment.author_name}
          size={38}
          logKey={`media-viewer-comment:${comment.id}`}
        />
        <View style={styles.commentBody}>
          <View style={styles.commentNameRow}>
            <Text style={styles.commentName}>{comment.author_name}</Text>
            {comment.author_is_verified ? (
              <VerifiedBadge variant="campus" size={12} />
            ) : null}
          </View>
          <Text style={styles.commentText}>{comment.text}</Text>
          <View style={styles.commentActions}>
            <Pressable
              disabled={likeBusy}
              onPress={() => onCommentLike?.(comment.id)}
              style={styles.commentAction}
            >
              <Ionicons
                name={isLiked ? "heart" : "heart-outline"}
                size={16}
                color={isLiked ? "#FF4D6D" : AppPalette.text.secondary}
              />
              {(comment.likes_count || 0) > 0 ? (
                <Text style={styles.commentActionText}>{comment.likes_count}</Text>
              ) : null}
            </Pressable>
            <Pressable
              onPress={() => onCommentReply?.(comment)}
              style={styles.replyAction}
            >
              <Text style={styles.replyActionText}>Reply</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  };

  return (
    <Modal
      visible
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={collapseOrClose}
    >
      <AnimatedRe.View style={[styles.root, backdropStyle]}>
        <AnimatedRe.View style={[styles.header, immersiveStyle, { top: Math.max(insets.top, 8) }]}>
          <Pressable style={styles.authorButton} onPress={onOpenProfile} hitSlop={6}>
            <AppAvatar
              uri={post.author_photo}
              name={post.author_name}
              size={44}
              logKey={`media-viewer:${post.author_id}`}
            />
            <View style={styles.authorText}>
              <View style={styles.authorNameRow}>
                <Text style={styles.authorName} numberOfLines={1}>
                  {post.author_name}
                </Text>
              </View>
              {formatPostTime(post.created_at) ? (
                <Text style={styles.timestamp}>{formatPostTime(post.created_at)}</Text>
              ) : null}
            </View>
          </Pressable>
          <View style={styles.headerActions}>
            <Pressable accessibilityLabel="Post options" onPress={onOpenMoreActions} style={styles.headerButton}>
              <MaterialIcons name="more-vert" size={24} color="#FFFFFF" />
            </Pressable>
            <Pressable accessibilityLabel="Close media viewer" onPress={closeViewer} style={styles.headerButton}>
              <MaterialIcons name="close" size={26} color="#FFFFFF" />
            </Pressable>
          </View>
        </AnimatedRe.View>

        <GestureDetector gesture={mediaGesture}>
          <AnimatedRe.View
            style={[
              styles.mediaArea,
              mediaAnimatedStyle,
              {
                top: insets.top + HEADER_HEIGHT,
                height: snap === "FULL"
                  ? 170
                  : snap === "HALF"
                    ? clamp(height - insets.top - HEADER_HEIGHT - halfHeight, 200, 320)
                    : clamp(height - insets.top - HEADER_HEIGHT - peekHeight - 12, 240, height),
              },
            ]}
          >
            {isVideo ? (
              <FullscreenVideo
                uri={post.video_url as string}
                visible
                immersive={immersive}
              />
            ) : photos.length > 0 ? (
              <ScrollView
                ref={carouselRef}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={(event) => {
                  setIndex(
                    clamp(
                      Math.round(event.nativeEvent.contentOffset.x / Math.max(width, 1)),
                      0,
                      photos.length - 1
                    )
                  );
                }}
              >
                {photos.map((photo) => (
                  <View key={photo.id} style={{ width, height: "100%" }}>
                    <Image
                      source={{ uri: photo.image_url }}
                      style={StyleSheet.absoluteFill}
                      contentFit="contain"
                      cachePolicy="memory-disk"
                      onLoad={(event) => {
                        const source = event.source;
                        if (source.width > 0 && source.height > 0) {
                          setNaturalPhotoSize({
                            width: source.width,
                            height: source.height,
                          });
                        }
                      }}
                    />
                  </View>
                ))}
              </ScrollView>
            ) : (
              <View style={styles.emptyMedia}>
                <MaterialIcons name="photo-library" size={42} color="#FFFFFF" />
                <Text style={styles.emptyMediaText}>Media is unavailable</Text>
              </View>
            )}
          </AnimatedRe.View>
        </GestureDetector>

        {trayVisible ? (
          <AnimatedRe.View
            style={[
              styles.tray,
              trayHeightStyle,
              trayTranslateStyle,
              keyboardOffset ? { marginBottom: keyboardOffset } : null,
            ]}
          >
            <GestureDetector gesture={trayGesture}>
              <View style={styles.dragHandleArea}>
                <View style={styles.dragHandle} />
                <View style={styles.trayActions}>
                  <Pressable onPress={onLike} style={styles.trayAction}>
                    <Ionicons
                      name={post.is_liked ? "heart" : "heart-outline"}
                      size={26}
                      color={post.is_liked ? "#FF4D6D" : AppPalette.text.primary}
                    />
                    <Text style={styles.trayCount}>{post.likes_count}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      snapTray(snap === "PEEK" ? "HALF" : snap);
                      onOpenComments();
                    }}
                    style={styles.trayAction}
                  >
                    <Ionicons name="chatbubble-outline" size={24} color={AppPalette.text.primary} />
                    <Text style={styles.trayCount}>{post.comments_count}</Text>
                  </Pressable>
                  <View style={styles.traySpacer} />
                  <Pressable onPress={onShare} style={styles.trayIcon}>
                    <Ionicons name="paper-plane-outline" size={24} color={AppPalette.text.primary} />
                  </Pressable>
                  <Pressable onPress={onSave} style={styles.trayIcon}>
                    <Ionicons
                      name={post.is_saved ? "bookmark" : "bookmark-outline"}
                      size={24}
                      color={post.is_saved ? "#5F4FEC" : AppPalette.text.primary}
                    />
                  </Pressable>
                </View>
              </View>
            </GestureDetector>

            {snap !== "PEEK" ? (
              <FlatList
                data={comments}
                keyExtractor={(comment) => comment.id}
                renderItem={renderComment}
                style={{ flex: 1 }}
                ListEmptyComponent={
                  <Text style={styles.emptyComments}>No comments yet.</Text>
                }
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
                contentContainerStyle={styles.commentListContent}
              />
            ) : (
              <View style={styles.peekComments}>
                {comments.slice(-3).map((comment) => (
                  <Text key={comment.id} style={styles.peekComment} numberOfLines={1}>
                    <Text style={styles.peekCommentName}>{comment.author_name} </Text>
                    {comment.text}
                  </Text>
                ))}
                {comments.length === 0 ? (
                  <Text style={styles.peekComment}>Add a comment</Text>
                ) : null}
              </View>
            )}

            {replyingToComment ? (
              <View style={styles.replyBanner}>
                <Text style={styles.replyBannerText}>
                  Replying to {extractReplyHandle(replyingToComment)}
                </Text>
                <Pressable onPress={onClearReply} hitSlop={8}>
                  <MaterialIcons name="close" size={18} color={AppPalette.text.secondary} />
                </Pressable>
              </View>
            ) : null}

            <View style={[styles.composer, { paddingBottom: Math.max(8, insets.bottom + 4) }]}>
              <ComposerTextField
                ref={commentInputRef}
                containerStyle={styles.composerInput}
                inputStyle={styles.composerText}
                placeholder={
                  replyingToComment
                    ? `Reply to ${extractReplyHandle(replyingToComment)}...`
                    : "Add a comment..."
                }
                value={commentText}
                onChangeText={onCommentTextChange}
                placeholderTextColor={AppPalette.text.secondary}
                autoCorrect={false}
                showSoftInputOnFocus
                selectionColor="#5F4FEC"
                returnKeyType="send"
                onSubmitEditing={onCommentSubmit}
              />
              <Pressable
                onPress={onCommentSubmit}
                disabled={commentSubmitting || !commentText.trim()}
                style={[
                  styles.sendButton,
                  (commentSubmitting || !commentText.trim()) && styles.sendButtonDisabled,
                ]}
              >
                {commentSubmitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="paper-plane" size={20} color="#FFFFFF" />
                )}
              </Pressable>
            </View>
          </AnimatedRe.View>
        ) : (
          <AnimatedRe.View style={[styles.immersiveBar, { bottom: Math.max(insets.bottom, 10) }]}>
            <Pressable onPress={onLike} style={styles.immersiveAction}>
              <Ionicons
                name={post.is_liked ? "heart" : "heart-outline"}
                size={24}
                color={post.is_liked ? "#FF4D6D" : AppPalette.text.primary}
              />
              <Text style={styles.immersiveCount}>{post.likes_count}</Text>
            </Pressable>
            <Pressable onPress={() => setImmersive(false)} style={styles.immersiveCommentPill}>
              <Text style={styles.immersiveCommentText}>Add a comment</Text>
            </Pressable>
          </AnimatedRe.View>
        )}

        {!isVideo && photos.length > 1 ? (
          <Text style={[styles.counter, { top: Math.max(insets.top + 64, 76) }]}>
            {index + 1}/{photos.length}
          </Text>
        ) : null}
      </AnimatedRe.View>
    </Modal>
  );
}
