
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, AppState, View, Text, StyleSheet, FlatList, TextInput, Pressable, ActivityIndicator, Image, PanResponder, type NativeSyntheticEvent, type TextInputSelectionChangeEventData, Modal, Keyboard, KeyboardAvoidingView, Platform, StyleProp, ViewStyle, InteractionManager, Easing, Dimensions, type GestureResponderEvent } from "react-native";


import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import { MaterialCommunityIcons , MaterialIcons } from "@expo/vector-icons";
import { SolidSurface } from "@/components/ui/solid-surface";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path } from "react-native-svg";
import { fetch } from "expo/fetch";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as Notifications from "expo-notifications";
import * as ImageManipulator from "expo-image-manipulator";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useShallow } from "zustand/react/shallow";
import {
  RecordingPresets,
  createAudioPlayer,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type AudioPlayer,
  type AudioStatus,
} from "expo-audio";
import * as Haptics from "expo-haptics";
import { VideoView, useVideoPlayer } from "expo-video";
import * as VideoThumbnails from "expo-video-thumbnails";
import ChatImageViewer from "@/components/chat/chat-image-viewer";
import {
  getMessages,
  getMatches,
  normalizeMatchesResponse,
  sendMessage,
  sendFileMessage,
  setTypingStatus,
  uploadChatFile,
  setMessageReaction,
  removeMessageReaction,
  deleteMessage,
  markMatchMessagesRead,
  Message,
  Match,
} from "../../src/api/chat";
import { getActiveStories, Story } from "../../src/api/stories";
import { api, createAuthenticatedWebSocket, getChatWebSocketUrl } from "../../src/api/client";
import { getMe } from "../../src/api/auth";
import {
  REPORT_REASON_OPTIONS,
  type ReportReason,
  reportUser,
} from "../../src/api/moderation";
import { useAuthStore } from "../../src/api/store/authStore";
import { useChatUnreadStore } from "@/src/chat/chat-unread-store";
import { AppAvatar } from "@/components/ui/app-avatar";
import { formatHandle } from "@/src/profile/format-handle";
import { ComposerTextField } from "@/components/ui/composer-text-field";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { AppFonts } from "@/constants/fonts";
import { ChatWallpaper } from "@/components/chat/chat-wallpaper";
import { EmojiKeyboard, type EmojiType } from "rn-emoji-keyboard";
import { AppPalette, THEME_BG } from "@/constants/palette";
import { ChatAccessRestrictionModal } from "@/components/chat/chat-access-restriction-modal";
import { StoryReplyPreview } from "@/components/chat/story-reply-preview";
import { PremiumUpsellModal } from "@/components/premium/premium-upsell-modal";
import {
  ChatRestrictionModalContent,
  getChatRestrictionErrorPayload,
  getComposerRestrictionHint,
  isUpgradeRequiredChatError,
  mapChatRestrictionContextToModalContent,
  mapChatRestrictionErrorToModalContent,
} from "@/src/chat/chat-access-restrictions";
import {
  ActionSheetOption,
  DestructiveActionSheet,
} from "@/components/delete/destructive-action-sheet";
import { ConfirmDeleteModal } from "@/components/delete/confirm-delete-modal";
import {
  EMPTY_INBOX_PREFERENCES,
  useChatInboxPreferencesStore,
} from "@/src/chat/chat-inbox-preferences-store";
import { useKeyboardOffset } from "@/src/keyboard/use-keyboard-offset";
import { goBackOrFallback } from "@/src/navigation/go-back";
import {
  formatLastSeenLabel,
  resolvePresenceLabel,
} from "@/src/chat/presence-labels";
// Replace GlassCard with a lightweight View wrapper to remove translucent glass visuals in chat
const GlassCard = ({ children, style }: { children?: any; style?: any; intensity?: number }) => {
  return <View style={style}>{children}</View>;
};


// Palette + layout for the inline emoji keyboard, kept next to the other chat
// constants so the picker matches the composer rather than the library default.
const EMOJI_KEYBOARD_THEME = {
  backdrop: "transparent",
  knob: "#D8CEEC",
  container: "#FFFFFF",
  header: "#6B5C7D",
  skinTonesContainer: "#F3EEFC",
  category: {
    icon: "#9A8CB0",
    iconActive: "#FFFFFF",
    container: "#F3EEFC",
    containerActive: "#6D5DF6",
  },
  search: {
    text: "#2E1E36",
    placeholder: "#9A8CB0",
    icon: "#9A8CB0",
    background: "#F5F1FD",
    border: "#E6DEF4",
  },
} as const;

const EMOJI_KEYBOARD_STYLES = {
  container: {
    backgroundColor: "#FFFFFF",
    borderWidth: 0,
    paddingHorizontal: 4,
  },
  searchBar: {
    container: {
      borderRadius: 12,
      marginHorizontal: 8,
    },
  },
} as const;

const REACTION_TRAY_EMOJIS = ["❤️", "👍", "😂", "🔥", "😍", "😮", "😢", "👀"];
const WS_RECONNECT_MAX_DELAY_MS = 15000;
const MIN_VOICE_NOTE_DURATION_MS = 700;
const COMPOSER_BAR_HEIGHT = 52;
const VOICE_TRAY_BOTTOM_OFFSET = COMPOSER_BAR_HEIGHT + 10;
const SWITCH_CHAT_ITEM_WIDTH = 72;
const SWITCH_CHAT_ITEM_GAP = 10;
const SWITCH_CHAT_SNAP_INTERVAL = SWITCH_CHAT_ITEM_WIDTH + SWITCH_CHAT_ITEM_GAP;
const WAVEFORM_CACHE_LIMIT = 240;
const MESSAGE_TIME_CACHE_LIMIT = 320;
const ATTACH_MENU_ACTION_DELAY_MS = 90;
const TYPING_TRUE_THROTTLE_MS = 450;
const TYPING_STOP_DEBOUNCE_MS = 450;
const OTHER_USER_TYPING_EXPIRY_MS = 2600;
const MEDIA_RETRY_DELAY_MS = 180;
const MEDIA_UPLOAD_QUEUE_STORAGE_KEY = "campusmatch:chat:media-upload-queue:v1";
const MEDIA_UPLOAD_MAX_RETRY_ATTEMPTS = 4;
const MEDIA_UPLOAD_RETRY_BASE_DELAY_MS = 1000;
const MAX_VIDEO_DURATION_MS = 60_000;
const PRESENCE_PING_INTERVAL_MS = 18000;
const CALL_SCREEN_DEDUPE_WINDOW_MS = 3000;
const READ_SYNC_THROTTLE_MS = 1200;
const ENABLE_VERBOSE_CHAT_DEBUG = __DEV__ && (globalThis as any).__CM_CHAT_DEBUG__ === true;

type TickProps = { status: "sent" | "delivered" | "read" };

function Tick({ status }: TickProps) {
  const color = status === "read" ? "#8CF5E0" : "#EDEAFF";

  return (
    <Svg
      width={20}
      height={13}
      viewBox="0.5 4.5 23 15"
      fill="none"
      stroke={color}
      strokeWidth={2.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {status === "sent" ? (
        <Path d="M4 12.5l5 5l11 -11" />
      ) : (
        <>
          <Path d="M7 12l5 5l10 -10" />
          <Path d="M2 12l5 5m5 -5l5 -5" />
        </>
      )}
    </Svg>
  );
}

type ConnectivityStateSnapshot = {
  isConnected?: boolean | null;
  isInternetReachable?: boolean | null;
};

type VideoThumbnailsLikeModule = {
  getThumbnailAsync: (
    uri: string,
    options?: { time?: number; quality?: number }
  ) => Promise<{ uri: string }>;
};

let videoThumbnailsModuleCache: VideoThumbnailsLikeModule | null | undefined;

const hasUsableNetwork = (state?: ConnectivityStateSnapshot | null) =>
  !!state?.isConnected && state?.isInternetReachable !== false;

const fetchConnectivitySnapshot = async (): Promise<ConnectivityStateSnapshot> => {
  return { isConnected: true, isInternetReachable: true };
};

const subscribeConnectivity = (
  listener: (state: ConnectivityStateSnapshot) => void
): (() => void) => {
  listener({ isConnected: true, isInternetReachable: true });
  return () => {};
};

const resolveVideoThumbnailsModule = (): VideoThumbnailsLikeModule | null => {
  if (videoThumbnailsModuleCache !== undefined) {
    return videoThumbnailsModuleCache;
  }

  try {
    const resolved = (VideoThumbnails as any)?.default ?? VideoThumbnails;
    if (resolved && typeof resolved.getThumbnailAsync === "function") {
      videoThumbnailsModuleCache = resolved as VideoThumbnailsLikeModule;
      return resolved as VideoThumbnailsLikeModule;
    }
  } catch {
    // Module is unavailable in this dev client build.
  }

  videoThumbnailsModuleCache = null;
  return null;
};

const waveformCache = new Map<string, number[]>();
const messageTimeCache = new Map<string, string>();

type ReactionSummaryItem = {
  emoji: string;
  count: number;
  includesCurrentUser: boolean;
};

type MessageReactionEntry = NonNullable<Message["reactions"]>[number];

type CallType = "voice" | "video";

type FeedbackNoticeTone = "info" | "success" | "error";

type FeedbackNotice = {
  title: string;
  message: string;
  tone: FeedbackNoticeTone;
};

type PremiumUpsellRequest = {
  toolName: string;
  title?: string;
  subtitle?: string;
  ctaLabel?: string;
  triggerSource?: "chat_restriction" | "chat_tools";
};

type LocalUploadPayload = {
  uri: string;
  name: string;
  type: "image" | "video" | "audio" | "file";
  mimeType?: string;
  size?: number | null;
  durationMs?: number;
  viewOnce?: boolean;
  thumbnailUri?: string | null;
};

type LocalTextRetryPayload = {
  type: "text";
  content: string;
  replyToId?: string;
  retryCount: number;
  queuedAt: string;
};

type LocalMediaRetryPayload = LocalUploadPayload & {
  replyToId?: string;
  retryCount: number;
  queuedAt: string;
};

type LocalRetryPayload = LocalTextRetryPayload | LocalMediaRetryPayload;

type OfflineQueuedTextMessage = {
  messageId: string;
  matchId: string;
  content: string;
  replyToId?: string;
  retryCount: number;
  queuedAt: string;
};

type OfflineQueuedMediaMessage = {
  messageId: string;
  matchId: string;
  payload: LocalMediaRetryPayload;
};

type MediaSendResult = "sent" | "queued" | "blocked";

type ChatMessage = Message & {
  local_status?: "sending" | "failed";
  local_upload?: LocalUploadPayload | null;
  local_upload_state?: "uploading" | "retrying" | "failed" | "sent";
  local_upload_progress?: number;
  local_upload_error?: string | null;
  local_retry?: LocalRetryPayload | null;
};

type MediaUploadQueueItem = {
  id: string;
  matchId: string;
  tempId: string;
  fileUri: string;
  fileSize: number | null;
  thumbnailUri?: string | null;
  attempt: number;
  payload: LocalMediaRetryPayload;
  status: "queued" | "uploading" | "retrying" | "failed" | "sent";
  progress: number;
  uploadStartedAt?: number;
  uploadEndedAt?: number;
  lastError?: string | null;
};

type ChatRow =
  | { id: string; type: "separator"; label: string }
  | { id: string; type: "message"; message: ChatMessage };

type ReplyPanHandlers = ReturnType<typeof PanResponder.create>["panHandlers"];
type MessageGroupPosition = "single" | "start" | "middle" | "end";
type MessagePresentationMeta = {
  groupPosition: MessageGroupPosition;
  showAvatar: boolean;
};

type HistoryPaginationMode = "none" | "cursor" | "fallback";
type PendingPrependAdjustment = {
  previousContentHeight: number;
  previousOffsetY: number;
};

const MESSAGE_GROUP_WINDOW_MS = 5 * 60 * 1000;
const NEW_MESSAGES_DIVIDER_LABEL = "New messages";
const MESSAGE_HISTORY_PAGE_SIZE = 40;
const LOAD_OLDER_HISTORY_TOP_THRESHOLD = 96;

const getChatRowMessage = (row?: ChatRow | null) =>
  row?.type === "message" ? row.message : null;

const canGroupChatMessages = (
  currentMessage?: ChatMessage | null,
  adjacentMessage?: ChatMessage | null
) => {
  if (!currentMessage || !adjacentMessage) return false;
  if (
    (currentMessage.message_type === "call" || currentMessage.message_type === "call_log") ||
    (adjacentMessage.message_type === "call" || adjacentMessage.message_type === "call_log")
  ) {
    return false;
  }

  if (!!currentMessage.is_mine !== !!adjacentMessage.is_mine) {
    return false;
  }

  if (String(currentMessage.sender_id || "") !== String(adjacentMessage.sender_id || "")) {
    return false;
  }

  const currentTime = new Date(currentMessage.created_at).getTime();
  const adjacentTime = new Date(adjacentMessage.created_at).getTime();

  if (!Number.isFinite(currentTime) || !Number.isFinite(adjacentTime)) {
    return false;
  }

  return Math.abs(currentTime - adjacentTime) <= MESSAGE_GROUP_WINDOW_MS;
};

const getChatMessageTimestamp = (message: Pick<ChatMessage, "created_at">) => {
  const timestamp = new Date(message.created_at).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
};

const sortChatMessagesChronologically = (messages: ChatMessage[]) =>
  [...messages].sort((left, right) => {
    const timestampDelta =
      getChatMessageTimestamp(left) - getChatMessageTimestamp(right);
    if (timestampDelta !== 0) {
      return timestampDelta;
    }

    return String(left.id).localeCompare(String(right.id));
  });

const mergeUniqueChatMessages = (...collections: ChatMessage[][]) => {
  const messagesById = new Map<string, ChatMessage>();

  collections.flat().forEach((message) => {
    messagesById.set(message.id, message);
  });

  return sortChatMessagesChronologically(Array.from(messagesById.values()));
};

const isLocalOnlyChatMessage = (message: ChatMessage) =>
  !!message.local_status || !!message.local_upload || !!message.local_retry;

const mergeServerMessagesWithLocal = (
  serverMessages: ChatMessage[],
  existingMessages: ChatMessage[]
) => {
  const serverIds = new Set(serverMessages.map((message) => message.id));
  const localOnlyMessages = existingMessages.filter(
    (message) => isLocalOnlyChatMessage(message) && !serverIds.has(message.id)
  );

  return mergeUniqueChatMessages(serverMessages, localOnlyMessages);
};

const splitMessagesForIncrementalHistory = (
  allMessages: ChatMessage[],
  visibleCount: number
) => {
  const nextVisibleCount = Math.max(
    0,
    Math.min(visibleCount, allMessages.length)
  );

  return {
    backlog: allMessages.slice(0, Math.max(0, allMessages.length - nextVisibleCount)),
    visible: allMessages.slice(-nextVisibleCount),
  };
};

const buildLocalTextRetryPayload = (
  content: string,
  replyToId?: string,
  retryCount = 0
): LocalTextRetryPayload => ({
  type: "text",
  content,
  replyToId,
  retryCount,
  queuedAt: new Date().toISOString(),
});

const buildLocalMediaRetryPayload = (
  upload: LocalUploadPayload,
  replyToId?: string,
  retryCount = 0
): LocalMediaRetryPayload => ({
  ...upload,
  replyToId,
  retryCount,
  queuedAt: new Date().toISOString(),
});

const toLocalUploadPayload = (
  payload: Pick<
    LocalMediaRetryPayload,
    "uri" | "name" | "type" | "mimeType" | "size" | "durationMs" | "viewOnce" | "thumbnailUri"
  >
): LocalUploadPayload => ({
  uri: payload.uri,
  name: payload.name,
  type: payload.type,
  mimeType: payload.mimeType,
  size: payload.size,
  durationMs: payload.durationMs,
  viewOnce: payload.viewOnce,
  thumbnailUri: payload.thumbnailUri,
});

const isLocalTextRetryPayload = (
  payload?: LocalRetryPayload | null
): payload is LocalTextRetryPayload => payload?.type === "text";

const isLocalMediaRetryPayload = (
  payload?: LocalRetryPayload | null
): payload is LocalMediaRetryPayload =>
  !!payload &&
  payload.type !== "text" &&
  typeof payload.uri === "string" &&
  payload.uri.length > 0;

const isNetworkSendError = (error: any) => {
  const code = String(error?.code || "").toLowerCase();
  const message = String(error?.message || "").toLowerCase();

  return (
    !error?.response ||
    code === "err_network" ||
    code === "econnaborted" ||
    message.includes("network error") ||
    message.includes("network request failed") ||
    message.includes("socket hang up") ||
    message.includes("timeout") ||
    message.includes("timed out")
  );
};

const isUploadCanceledError = (error: any) => {
  const code = String(error?.code || "").toLowerCase();
  const name = String(error?.name || "").toLowerCase();
  const message = String(error?.message || "").toLowerCase();

  return (
    code === "err_canceled" ||
    name === "cancelederror" ||
    message.includes("canceled") ||
    message.includes("aborted")
  );
};

const COLORS = {
  primary: AppPalette.brand.primary,
  primaryDark: AppPalette.brand.primaryDark,
  background: "#FAFAFB",
  headerBg: AppPalette.background.surfaceSoft,
  text: AppPalette.text.primary,
  lightText: AppPalette.text.secondary,
  border: AppPalette.neutral.borderSubtle,
  mineBubble: "#5B6EF5",
  theirsBubble: "#FFFFFF",
  online: AppPalette.state.success,
  campusChip: AppPalette.brand.primarySoft,
  campusChipText: AppPalette.brand.primaryDark,
  attachSheet: AppPalette.background.surfaceSoft,
};

// ─── Animated typing indicator ───────────────────────────────────────────────
function TypingDots() {
  const dot1 = useRef(new Animated.Value(0)).current;
  const dot2 = useRef(new Animated.Value(0)).current;
  const dot3 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const makeAnim = (val: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, { toValue: -5, duration: 220, useNativeDriver: true }),
          Animated.timing(val, { toValue: 0, duration: 220, useNativeDriver: true }),
          Animated.delay(360),
        ])
      );

    const anims = [makeAnim(dot1, 0), makeAnim(dot2, 160), makeAnim(dot3, 320)];
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, [dot1, dot2, dot3]);

  return (
    <View style={dotStyles.wrap}>
      <View style={dotStyles.bubble}>
        {[dot1, dot2, dot3].map((dot, i) => (
          <Animated.View
            key={i}
            style={[dotStyles.dot, { transform: [{ translateY: dot }] }]}
          />
        ))}
      </View>
    </View>
  );
}

function ChatInlineVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (videoPlayer) => {
    videoPlayer.loop = false;
  });

  return (
    <VideoView
      player={player}
      style={styles.chatInlineMedia}
      contentFit="cover"
      nativeControls
    />
  );
}

const ChatBubbleImage = React.memo(function ChatBubbleImage({
  uri,
  thumbnailUri,
  onPress,
  disabled = false,
  uploading = false,
  retrying = false,
  uploadProgress = 0,
  failed = false,
  onRetry,
  onCancel,
  // new props for overlay metadata
  timestamp,
  isMine,
  tickNode,
}: {
  uri: string;
  thumbnailUri?: string | null;
  onPress: () => void;
  disabled?: boolean;
  uploading?: boolean;
  retrying?: boolean;
  uploadProgress?: number;
  failed?: boolean;
  onRetry?: () => void;
  onCancel?: () => void;
  timestamp?: string | null;
  isMine?: boolean;
  tickNode?: React.ReactNode;
}) {
  const [loading, setLoading] = useState(true);
  const sourceUri = (thumbnailUri || uri || "").trim();
  const normalizedProgress = Math.max(0, Math.min(100, Math.round(uploadProgress || 0)));
  const [aspectRatio, setAspectRatio] = useState<number | undefined>(undefined);
  const MAX_IMAGE_WIDTH = Math.round(Dimensions.get("window").width * 0.75);
  if (!sourceUri) return null;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.chatInlineMediaPressable,
        pressed && !disabled && styles.chatInlineMediaPressed,
      ]}
    >
      <Image
        source={{ uri: sourceUri }}
        style={[
          styles.chatInlineMedia,
          { width: MAX_IMAGE_WIDTH, aspectRatio: aspectRatio ?? 1, borderRadius: 15 },
        ]}
        resizeMode="cover"
        onLoadStart={() => setLoading(true)}
        onLoadEnd={() => setLoading(false)}
        onError={() => setLoading(false)}
        onLoad={(evt) => {
          try {
            const w = evt.nativeEvent.source?.width;
            const h = evt.nativeEvent.source?.height;
            if (w && h) setAspectRatio(w / h);
          } catch {
            /* ignore */
          }
        }}
      />

      {/* overlay timestamp + ticks */}
      {(timestamp || tickNode) && (
        <LinearGradient
          colors={["rgba(0,0,0,0.42)", "rgba(0,0,0,0.06)"]}
          start={{ x: 1, y: 1 }}
          end={{ x: 1, y: 0 }}
          style={styles.chatInlineMediaOverlay}
        >
          <View style={styles.chatInlineMediaOverlayInner} pointerEvents="none">
            <Text style={styles.chatInlineMediaTimestamp}>{timestamp}</Text>
            {isMine && tickNode ? <View style={styles.chatInlineMediaTickWrap}>{tickNode}</View> : null}
          </View>
        </LinearGradient>
      )}
      {loading && !uploading && !failed ? (
        <View style={styles.chatInlineMediaLoader} pointerEvents="none">
          <ActivityIndicator size="small" color="#FFFFFF" />
        </View>
      ) : null}
      {uploading || retrying ? (
        <View style={styles.chatInlineMediaUploadOverlay}>
          {!retrying ? (
            <Pressable
              style={({ pressed }) => [
                styles.chatInlineMediaCancelBtn,
                pressed && styles.chatInlineMediaCancelBtnPressed,
              ]}
              onPress={onCancel}
              hitSlop={8}
            >
              <MaterialIcons name="close" size={12} color="#FFFFFF" />
            </Pressable>
          ) : null}
          <ActivityIndicator size="small" color="#FFFFFF" />
          {retrying ? (
            <Text style={styles.chatInlineMediaUploadProgressText}>Retrying...</Text>
          ) : (
            <Text style={styles.chatInlineMediaUploadProgressText}>
              {normalizedProgress}%
            </Text>
          )}
        </View>
      ) : null}
      {failed ? (
        <View style={styles.chatInlineMediaUploadOverlay}>
          <Text style={styles.chatInlineMediaUploadFailedText}>Failed to send</Text>
          <Pressable
            style={({ pressed }) => [
              styles.chatInlineMediaRetryBtn,
              pressed && styles.chatInlineMediaRetryBtnPressed,
            ]}
            onPress={onRetry}
            hitSlop={8}
          >
            <MaterialIcons name="refresh" size={13} color="#FFFFFF" />
            <Text style={styles.chatInlineMediaRetryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}
    </Pressable>
  );
});

function AnimatedReactionBubble({
  children,
  style,
  animationKey,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  animationKey: string;
}) {
  const scale = useRef(new Animated.Value(0.84)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const hasMountedRef = useRef(false);

  useEffect(() => {
    scale.stopAnimation();
    opacity.stopAnimation();
    const isFirstMount = !hasMountedRef.current;
    hasMountedRef.current = true;

    scale.setValue(isFirstMount ? 0.9 : 0.95);
    opacity.setValue(isFirstMount ? 0 : 0.72);
    Animated.parallel([
      Animated.sequence([
        Animated.spring(scale, {
          toValue: 1.03,
          damping: 14,
          stiffness: 250,
          mass: 0.82,
          useNativeDriver: true,
        }),
        Animated.spring(scale, {
          toValue: 1,
          damping: 15,
          stiffness: 240,
          mass: 0.84,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(opacity, {
        toValue: 1,
        duration: isFirstMount ? 180 : 140,
        useNativeDriver: true,
      }),
    ]).start();
  }, [animationKey, opacity, scale]);

  return (
    <Animated.View
      style={[
        style,
        {
          opacity,
          transform: [{ scale }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const dotStyles = StyleSheet.create({
  wrap: { paddingHorizontal: 14, paddingBottom: 6 },
  bubble: {
    flexDirection: "row",
    gap: 5,
    alignSelf: "flex-start",
    backgroundColor: COLORS.theirsBubble,
    borderRadius: 14,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: "#BBBBBB",
  },
});

type PendingAttachment = {
  uri: string;
  name: string;
  mimeType: string;
  size: number | null;
  durationMs?: number;
  type: "image" | "video";
  viewOnce: boolean;
};

type VoiceState = "idle" | "recording" | "preview" | "sending";

type VoiceDraft = {
  id: string;
  uri: string;
  name: string;
  mimeType: string;
  durationMs: number;
  size: number | null;
};

type ChatMessagesListProps = {
  listRef: React.RefObject<FlatList<ChatRow> | null>;
  rows: ChatRow[];
  showEmojiPicker: boolean;
  extraBottomPadding: number;
  onContentSizeChange: (width: number, height: number) => void;
  onScroll: (event: any) => void;
  otherUserTyping: boolean;
  searchQuery: string;
  renderRow: ({ item }: { item: ChatRow }) => React.ReactElement | null;
};

const ChatMessagesList = React.memo(function ChatMessagesList({
  listRef,
  rows,
  showEmojiPicker,
  extraBottomPadding,
  onContentSizeChange,
  onScroll,
  otherUserTyping,
  searchQuery,
  renderRow,
}: ChatMessagesListProps) {
  const messageRowCount = useMemo(
    () => rows.filter((row) => row.type === "message").length,
    [rows]
  );
  const isLowMessageDensity = !searchQuery && messageRowCount <= 2;
  const showConversationHint = !searchQuery && messageRowCount <= 1;

  return (
    <View style={styles.chatStage}>
      <FlatList
        ref={listRef}
        style={styles.messagesList}
        data={rows}
        keyExtractor={(item) => item.id}
        renderItem={renderRow}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        updateCellsBatchingPeriod={50}
        windowSize={5}
        removeClippedSubviews={true}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        contentContainerStyle={[
          styles.messagesContent,
          {
            paddingTop: isLowMessageDensity ? 44 : 16,
            paddingBottom: (showEmojiPicker ? 56 : 10) + extraBottomPadding,
          },
        ]}
        onContentSizeChange={onContentSizeChange}
        onScroll={onScroll}
        scrollEventThrottle={32}
        ListFooterComponent={otherUserTyping && !searchQuery ? <TypingDots /> : null}
        ListHeaderComponent={
          showConversationHint ? (
            <View style={styles.lowConversationHintWrap}>
              <Text style={styles.lowConversationHintTitle}>Start a conversation 👋</Text>
              <Text style={styles.lowConversationHintText}>Say something to break the ice</Text>
            </View>
          ) : null
        }
        ListEmptyComponent={
          searchQuery ? (
            <View style={styles.emptySearchWrap}>
              <Text style={styles.emptySearchText}>{`No messages for "${searchQuery}"`}</Text>
            </View>
          ) : null
        }
      />
    </View>
  );
});

type ChatComposerProps = {
  inputRef: React.RefObject<TextInput | null>;
  pendingReply: ChatMessage | null;
  composerRestrictionHint: string;
  showEmojiPicker: boolean;
  isInputFocused: boolean;
  input: string;
  pendingAttachment: PendingAttachment | null;
  sending: boolean;
  voiceState: VoiceState;
  isRecorderTrayVisible: boolean;
  isRecorderPreparing: boolean;
  voiceDraft: VoiceDraft | null;
  isVoiceDraftPlaying: boolean;
  voiceDraftPlaybackMs: number;
  recordingSeconds: number;
  onToggleEmojiPanel: () => void;
  onPressInputShell: () => void;
  onInputChange: (value: string) => void;
  onSelectionChange: (event: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => void;
  onFocus: () => void;
  onBlur: () => void;
  onToggleAttachMenu: () => void;
  onSendPendingAttachment: () => void;
  onSendText: () => void;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onCancelRecording: () => void;
  onDiscardVoiceDraft: () => void;
  onSendVoiceDraft: () => void;
  onToggleVoiceDraftPlayback: () => void;
  onClearPendingReply: () => void;
};

type AttachMenuOverlayProps = {
  visible: boolean;
  backdropOpacity: Animated.Value;
  menuOpacity: Animated.Value;
  menuScale: Animated.Value;
  menuTranslateY: Animated.Value;
  bottomOffset: number;
  onDismiss: () => void;
  onOpenCamera: () => void;
  onOpenGallery: () => void;
  onPickAudioFile: () => void;
  onPickFile: () => void;
};

const ATTACH_MENU_ITEMS: {
  key: string;
  title: string;
  subtitle: string;
  icon: keyof typeof MaterialIcons.glyphMap;
  colors: readonly [string, string];
  actionProp: "onOpenCamera" | "onOpenGallery" | "onPickAudioFile" | "onPickFile";
}[] = [
  {
    key: "camera",
    title: "Camera",
    subtitle: "Capture now",
    icon: "photo-camera",
    colors: ["#F472B6", "#C084FC"],
    actionProp: "onOpenCamera",
  },
  {
    key: "gallery",
    title: "Gallery",
    subtitle: "Choose media",
    icon: "photo-library",
    colors: ["#8B5CF6", "#6366F1"],
    actionProp: "onOpenGallery",
  },
  {
    key: "audio",
    title: "Audio",
    subtitle: "Share sound",
    icon: "graphic-eq",
    colors: ["#F59E0B", "#FB7185"],
    actionProp: "onPickAudioFile",
  },
  {
    key: "document",
    title: "Document",
    subtitle: "Send file",
    icon: "description",
    colors: ["#60A5FA", "#8B5CF6"],
    actionProp: "onPickFile",
  },
];

function AnimatedReactionCluster({
  children,
  style,
  animationKey,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  animationKey: string;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const hasMountedRef = useRef(false);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    scale.stopAnimation();
    opacity.stopAnimation();
    scale.setValue(0.985);
    opacity.setValue(0.84);
    Animated.parallel([
      Animated.spring(scale, {
        toValue: 1,
        damping: 15,
        stiffness: 220,
        mass: 0.9,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }),
    ]).start();
  }, [animationKey, opacity, scale]);

  return (
    <Animated.View
      style={[
        style,
        {
          opacity,
          transform: [{ scale }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

function AnimatedTickIndicator({
  children,
  animationKey,
  shouldAnimate,
}: {
  children: React.ReactNode;
  animationKey: string;
  shouldAnimate: boolean;
}) {
  const opacity = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const hasMountedRef = useRef(false);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      opacity.setValue(1);
      scale.setValue(1);
      return;
    }

    if (!shouldAnimate) {
      opacity.setValue(1);
      scale.setValue(1);
      return;
    }

    opacity.setValue(0.42);
    scale.setValue(0.84);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 170,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        damping: 12,
        stiffness: 260,
        mass: 0.82,
        useNativeDriver: true,
      }),
    ]).start();
  }, [animationKey, opacity, scale, shouldAnimate]);

  return (
    <Animated.View
      style={{
        opacity,
        transform: [{ scale }],
      }}
    >
      {children}
    </Animated.View>
  );
}

const AttachMenuOverlay = React.memo(function AttachMenuOverlay({
  visible,
  backdropOpacity,
  menuOpacity,
  menuScale,
  menuTranslateY,
  bottomOffset,
  onDismiss,
  onOpenCamera,
  onOpenGallery,
  onPickAudioFile,
  onPickFile,
}: AttachMenuOverlayProps) {
  if (!visible) {
    return null;
  }

  const actionMap = {
    onOpenCamera,
    onOpenGallery,
    onPickAudioFile,
    onPickFile,
  };

  return (
    <View style={styles.attachMenuOverlayRoot} pointerEvents="box-none">
      <Pressable style={styles.attachMenuBackdropPressable} onPress={onDismiss}>
        <Animated.View
          style={[
            styles.attachMenuBackdropTint,
            {
              opacity: backdropOpacity,
            },
          ]}
        >
          <LinearGradient
            colors={[
              "rgba(68,31,102,0.04)",
              "rgba(68,31,102,0.12)",
              "rgba(22,10,35,0.1)",
            ]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={styles.attachMenuBackdropGradient}
          />
        </Animated.View>
      </Pressable>

      <View style={[styles.attachMenuPositioner, { bottom: bottomOffset }]}>
        <Animated.View
          style={[
            styles.attachMenuAnimatedWrap,
            {
              opacity: menuOpacity,
              transform: [{ translateY: menuTranslateY }, { scale: menuScale }],
            },
          ]}
        >
          <GlassCard style={styles.attachMenu} intensity={42}>
            <LinearGradient
              colors={["rgba(255,255,255,0.4)", "rgba(255,255,255,0.08)"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.attachMenuGlow}
            />
            <View style={styles.attachMenuHeaderRow}>
              <Text style={styles.attachMenuTitle}>Send something</Text>
              <View style={styles.attachMenuHeaderAccent}>
                <View style={styles.attachMenuHeaderDotPrimary} />
                <View style={styles.attachMenuHeaderDotSecondary} />
              </View>
            </View>
            <View style={styles.attachMenuGrid}>
              {ATTACH_MENU_ITEMS.map((item) => (
                <Pressable
                  key={item.key}
                  onPress={actionMap[item.actionProp]}
                  style={({ pressed }) => [
                    styles.attachMenuItem,
                    pressed && styles.attachMenuItemPressed,
                  ]}
                >
                  <View style={styles.attachMenuItemCard}>
                    <LinearGradient
                      colors={item.colors as [string, string]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.attachMenuIconBg}
                    >
                      <MaterialIcons name={item.icon} size={20} color="#FFFFFF" />
                    </LinearGradient>
                    <View style={styles.attachMenuCopyWrap}>
                      <Text style={styles.attachMenuText} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.attachMenuSubtext} numberOfLines={1}>
                        {item.subtitle}
                      </Text>
                    </View>
                    <MaterialIcons
                      name="chevron-right"
                      size={18}
                      color="rgba(110,88,135,0.66)"
                      style={styles.attachMenuChevron}
                    />
                  </View>
                </Pressable>
              ))}
            </View>
          </GlassCard>
        </Animated.View>
      </View>
    </View>
  );
});

const ChatComposer = React.memo(function ChatComposer({
  inputRef,
  pendingReply,
  composerRestrictionHint,
  showEmojiPicker,
  isInputFocused,
  input,
  pendingAttachment,
  sending,
  voiceState,
  isRecorderTrayVisible,
  isRecorderPreparing,
  voiceDraft,
  isVoiceDraftPlaying,
  voiceDraftPlaybackMs,
  recordingSeconds,
  onToggleEmojiPanel,
  onPressInputShell,
  onInputChange,
  onSelectionChange,
  onFocus,
  onBlur,
  onToggleAttachMenu,
  onSendPendingAttachment,
  onSendText,
  onStartRecording,
  onStopRecording,
  onCancelRecording,
  onDiscardVoiceDraft,
  onSendVoiceDraft,
  onToggleVoiceDraftPlayback,
  onClearPendingReply,
}: ChatComposerProps) {
  const hasTypedText = input.trim().length > 0;
  const isRecording = voiceState === "recording" || isRecorderTrayVisible;
  const composerLocked = isRecording || sending;
  const recordingTimerText = `${String(Math.floor(recordingSeconds / 60)).padStart(2, "0")}:${String(
    recordingSeconds % 60
  ).padStart(2, "0")}`;
  const micStartXRef = useRef<number | null>(null);
  const micCancelTriggeredRef = useRef(false);
  const slideHintAnim = useRef(new Animated.Value(0)).current;
  const micPulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!isRecording) {
      slideHintAnim.stopAnimation();
      slideHintAnim.setValue(0);
      micPulseAnim.stopAnimation();
      micPulseAnim.setValue(1);
      micStartXRef.current = null;
      return;
    }

    const slideLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(slideHintAnim, {
          toValue: 1,
          duration: 780,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(slideHintAnim, {
          toValue: 0,
          duration: 780,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(micPulseAnim, {
          toValue: 1.08,
          duration: 520,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(micPulseAnim, {
          toValue: 1,
          duration: 520,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );

    slideLoop.start();
    pulseLoop.start();
    return () => {
      slideLoop.stop();
      pulseLoop.stop();
    };
  }, [isRecording, micPulseAnim, slideHintAnim]);

  const handleMicPressIn = useCallback(
    (event: GestureResponderEvent) => {
      micStartXRef.current = event.nativeEvent.pageX;
      micCancelTriggeredRef.current = false;
      onStartRecording();
    },
    [onStartRecording]
  );

  const handleMicMove = useCallback(
    (event: GestureResponderEvent) => {
      if (micCancelTriggeredRef.current || micStartXRef.current == null) {
        return;
      }

      const deltaX = event.nativeEvent.pageX - micStartXRef.current;
      if (deltaX <= -50) {
        micCancelTriggeredRef.current = true;
        onCancelRecording();
      }
    },
    [onCancelRecording]
  );

  const handleMicPressOut = useCallback(() => {
    const wasCancelled = micCancelTriggeredRef.current;
    micStartXRef.current = null;
    micCancelTriggeredRef.current = false;
    if (wasCancelled) {
      return;
    }

    onStopRecording();
  }, [onStopRecording]);

  return (
    <View style={styles.composerWrap}>
      {pendingReply ? (
        <View style={styles.replyComposerBar}>
          <View style={styles.replyComposerAccent} />
          <View style={styles.replyComposerTextWrap}>
            <Text style={styles.replyComposerTitle}>Replying to message</Text>
            <Text style={styles.replyComposerSnippet} numberOfLines={1}>
              {getReplySnippet(pendingReply)}
            </Text>
          </View>
          <Pressable style={styles.replyComposerClose} onPress={onClearPendingReply}>
            <MaterialIcons name="close" size={18} color={COLORS.lightText} />
          </Pressable>
        </View>
      ) : null}

      {composerRestrictionHint ? (
        <View style={styles.composerRestrictionHintBar}>
          <MaterialIcons name="lock-outline" size={14} color="#8B4CB7" />
          <Text style={styles.composerRestrictionHintText}>{composerRestrictionHint}</Text>
        </View>
      ) : null}

      <View style={styles.composerStack}>
        <SolidSurface intensity={22} tint="light" style={styles.inputBarBlur}>
          <View style={styles.inputBar}>
            <Pressable
              style={[styles.inlineIconButton, composerLocked && styles.inlineIconButtonDisabled]}
              onPress={onToggleEmojiPanel}
              disabled={composerLocked}
            >
              <MaterialIcons
                name={showEmojiPicker ? "keyboard" : "emoji-emotions"}
                size={22}
                color={composerLocked ? "#B5A6C4" : COLORS.primary}
              />
            </Pressable>

            {isRecording ? (
              <View style={styles.recordingInlineShell}>
                <View style={styles.recordingTimerWrap}>
                  <View style={styles.recordingLiveDot} />
                  <Text style={styles.recordingTimerText}>{recordingTimerText}</Text>
                </View>
                <Animated.View
                  style={[
                    styles.slideCancelHint,
                    {
                      opacity: slideHintAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.62, 1],
                      }),
                      transform: [
                        {
                          translateX: slideHintAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: [8, -4],
                          }),
                        },
                      ],
                    },
                  ]}
                >
                  <MaterialIcons name="chevron-left" size={18} color="#7C8798" />
                  <Text style={styles.slideCancelText}>Slide to cancel</Text>
                </Animated.View>
              </View>
            ) : (
              <ComposerTextField
                ref={inputRef}
                containerStyle={styles.inputShell}
                focusedContainerStyle={styles.inputShellFocused}
                inputStyle={styles.input}
                onPressContainer={onPressInputShell}
                pressableDisabled={composerLocked}
                placeholder="Message"
                placeholderTextColor={COLORS.lightText}
                value={input}
                onChangeText={onInputChange}
                onSelectionChange={onSelectionChange}
                onFocus={onFocus}
                onBlur={onBlur}
                editable={!composerLocked}
                autoCorrect={false}
                showSoftInputOnFocus
                multiline
              />
            )}

            <Pressable
              style={[styles.inlineIconButton, composerLocked && styles.inlineIconButtonDisabled]}
              onPress={onToggleAttachMenu}
              disabled={composerLocked}
            >
              <MaterialIcons
                name="attach-file"
                size={20}
                color={composerLocked ? "#B5A6C4" : COLORS.primary}
              />
            </Pressable>

            {pendingAttachment ? (
              <Pressable
                style={styles.sendButton}
                onPress={onSendPendingAttachment}
                disabled={sending}
              >
                <MaterialIcons name="send" size={20} color="#FFFFFF" />
              </Pressable>
            ) : hasTypedText ? (
              <Pressable style={styles.sendButton} onPress={onSendText} disabled={sending}>
                <MaterialIcons name="send" size={20} color="#FFFFFF" />
              </Pressable>
            ) : (
              <Animated.View
                style={[
                  isRecording && {
                    transform: [{ scale: micPulseAnim }],
                  },
                ]}
              >
                <Pressable
                  style={[
                    styles.sendButton,
                    isRecording && styles.sendButtonRecording,
                    sending && styles.sendButtonRecordingPassive,
                  ]}
                  onPressIn={handleMicPressIn}
                  onPressOut={handleMicPressOut}
                  onTouchMove={handleMicMove}
                  disabled={sending}
                >
                  <MaterialIcons name="keyboard-voice" size={20} color="#FFFFFF" />
                </Pressable>
              </Animated.View>
            )}
          </View>
        </SolidSurface>
      </View>
    </View>
  );
});

type ChatMessageRowProps = {
  message: ChatMessage;
  currentUserId: string;
  findReplyMessage: (messageId: string) => ChatMessage | undefined;
  normalizedSearch: string;
  otherName: string;
  otherPhoto: string;
  matchId: string;
  groupPosition: MessageGroupPosition;
  showAvatar: boolean;
  isFocused: boolean;
  isPlaying: boolean;
  playbackPositionMs: number;
  waveformWidthRef: React.MutableRefObject<Record<string, number>>;
  getMessageEntryValue: (messageId: string) => Animated.Value;
  getSwipeValue: (messageId: string) => Animated.Value;
  getReplyPanHandlers: (message: ChatMessage) => ReplyPanHandlers;
  retryFailedMessage: (message: ChatMessage) => void;
  cancelMediaUpload: (message: ChatMessage) => void;
  toggleAudioPlayback: (message: ChatMessage) => Promise<void> | void;
  scrubAudioPlayback: (
    message: ChatMessage,
    locationX: number,
    shouldResume: boolean
  ) => Promise<void> | void;
  onOpenImageViewer: (uri: string) => void;
  onOpenMessageOptions: (message: ChatMessage) => void;
  onPromptCallAgain: (name: string) => void;
};

const ChatMessageRow = React.memo(function ChatMessageRow({
  message,
  currentUserId,
  findReplyMessage,
  normalizedSearch,
  otherName,
  otherPhoto,
  matchId,
  groupPosition,
  showAvatar,
  isFocused,
  isPlaying,
  playbackPositionMs,
  waveformWidthRef,
  getMessageEntryValue,
  getSwipeValue,
  getReplyPanHandlers,
  retryFailedMessage,
  cancelMediaUpload,
  toggleAudioPlayback,
  scrubAudioPlayback,
  onOpenImageViewer,
  onOpenMessageOptions,
  onPromptCallAgain,
}: ChatMessageRowProps) {
  const isMedia =
    message.message_type !== "text" && message.message_type !== "call" && message.message_type !== "call_log";
  const isMine = !!message.is_mine;
  const isGroupedWithPrevious =
    groupPosition === "middle" || groupPosition === "end";
  const isGroupedWithNext =
    groupPosition === "middle" || groupPosition === "start";
  const reactionSummary = useMemo(
    () => summarizeReactions(message.reactions || [], currentUserId),
    [currentUserId, message.reactions]
  );
  const visibleReactions = useMemo(() => reactionSummary.slice(0, 4), [reactionSummary]);
  const hiddenReactionCount = useMemo(
    () => reactionSummary.slice(4).reduce((sum, reaction) => sum + reaction.count, 0),
    [reactionSummary]
  );
  const reactionSummaryKey = useMemo(
    () =>
      reactionSummary
        .map(
          (reaction) =>
            `${reaction.emoji}:${reaction.count}:${reaction.includesCurrentUser ? "1" : "0"}`
        )
        .join("|"),
    [reactionSummary]
  );
  const parsedText = useMemo(
    () => (message.message_type === "text" ? parseReplyBody(message.content || "") : null),
    [message.content, message.message_type]
  );
  const replySnippet = message.reply_to?.snippet || parsedText?.reply || null;
  const replyMessage = message.reply_to
    ? findReplyMessage(message.reply_to.id)
    : undefined;
  const replySenderName =
    message.reply_to?.sender_id === currentUserId
      ? "You"
      : otherName;
  const replyIsVoice = message.reply_to?.message_type === "audio";
  const replyVoiceText = replyIsVoice
    ? `Voice message · ${formatDuration(replyMessage?.audio_duration)}`
    : null;
  const audioProgress = useMemo(
    () =>
      message.message_type === "audio" && message.audio_duration
        ? Math.min(1, (isPlaying ? playbackPositionMs : 0) / message.audio_duration)
        : 0,
    [isPlaying, message.audio_duration, message.message_type, playbackPositionMs]
  );
  const audioWaveform = useMemo(
    () =>
      message.message_type === "audio"
        ? createWaveformPeaks(`${message.id}:${message.audio_duration || 0}:${message.content || ""}`)
        : [],
    [message.audio_duration, message.content, message.id, message.message_type]
  );
  const entryProgress = useMemo(
    () => getMessageEntryValue(message.id),
    [getMessageEntryValue, message.id]
  );
  const formattedTime = useMemo(() => formatMessageTime(message.created_at), [message.created_at]);
  const canOpenStoryContext = useMemo(() => {
    const expiresAt = message.story_context?.expires_at;
    if (!expiresAt) return false;
    const expiresAtMs = new Date(expiresAt).getTime();
    return Number.isFinite(expiresAtMs) && expiresAtMs > Date.now();
  }, [message.story_context?.expires_at]);
  const tickStateKey = useMemo(() => {
    if (!isMine) return "none";
    if (message.local_status === "failed") return "failed";
    if (message.local_status === "sending") {
      return message.message_type === "text" ? "sending-text" : "sending-media";
    }
    if (message.is_read === true || !!message.read_at) return "read";
    if (!!message.delivered_at) return "delivered";
    return "sent";
  }, [
    isMine,
    message.delivered_at,
    message.is_read,
    message.local_status,
    message.message_type,
    message.read_at,
  ]);
  const groupedBubbleStyle = useMemo<StyleProp<ViewStyle>>(
    () =>
      isMine
        ? {
            borderTopLeftRadius: 16,
            borderBottomLeftRadius: 16,
            borderTopRightRadius: isGroupedWithPrevious ? 10 : 16,
            borderBottomRightRadius: isGroupedWithNext ? 10 : 6,
          }
        : {
            borderTopRightRadius: 16,
            borderBottomRightRadius: 16,
            borderTopLeftRadius: isGroupedWithPrevious ? 10 : 16,
            borderBottomLeftRadius: isGroupedWithNext ? 10 : 6,
          },
    [isGroupedWithNext, isGroupedWithPrevious, isMine]
  );

  const tickNode = useMemo(() => {
    if (!isMine) return null;

    if (message.local_status === "sending") {
      return message.message_type === "text" ? (
        <ActivityIndicator
          size="small"
          color="rgba(255,255,255,0.78)"
          style={styles.messageStatusSpinner}
        />
      ) : (
        <MaterialIcons name="schedule" size={12} color="rgba(255,255,255,0.78)" />
      );
    }

    if (message.local_status === "failed") {
      return <MaterialIcons name="error-outline" size={12} color={AppPalette.state.danger} />;
    }

    if (message.is_read === true || !!message.read_at) {
      return <Tick status="read" />;
    }

    if (!!message.delivered_at) {
      return <Tick status="delivered" />;
    }

    return <Tick status="sent" />;
  }, [
    isMine,
    message.delivered_at,
    message.is_read,
    message.local_status,
    message.message_type,
    message.read_at,
  ]);
  const canRetryFailedMessage = message.local_status === "failed";
  const isMediaUploadInFlight =
    (message.local_status === "sending" || message.local_upload_state === "uploading") &&
    (message.message_type === "image" || message.message_type === "video");
  const isMediaUploadRetrying =
    message.local_upload_state === "retrying" &&
    (message.message_type === "image" || message.message_type === "video");
  const isMediaUploadFailed =
    message.local_status === "failed" &&
    (message.message_type === "image" || message.message_type === "video");
  const mediaUploadProgress = Math.max(
    0,
    Math.min(100, Math.round(message.local_upload_progress || 0))
  );
  const resolvedMediaUrl = (message.file || message.file_url || "").trim();
  const thumbnailMediaUrl = useMemo(() => {
    const candidate =
      ((message as any)?.thumbnail_url ||
        (message as any)?.file_thumbnail ||
        (message as any)?.thumbnail ||
        "") as string;
    return String(candidate || "").trim() || null;
  }, [message]);

  const mediaLabel = useMemo(() => {
    const viewOnceTag = (message.file_name || "").toLowerCase().includes("view-once")
      ? " (view once)"
      : "";

    switch (message.message_type) {
      case "image":
        return `Photo${viewOnceTag}${message.file_name ? ` · ${message.file_name}` : ""}`;
      case "video":
        return `Video${message.file_name ? ` · ${message.file_name}` : ""}`;
      case "audio": {
        const secs = message.audio_duration ? Math.round(message.audio_duration / 1000) : null;
        const dur =
          secs != null
            ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`
            : "";
        return `Voice note${dur ? ` - ${dur}` : ""}`;
      }
      case "file":
        return message.file_name || "File";
      default:
        return message.file_name || "Attachment";
    }
  }, [message.audio_duration, message.file_name, message.message_type]);

  useEffect(() => {
    if (
      (message.message_type === "image" || message.message_type === "video") &&
      resolvedMediaUrl
    ) {
      console.log("[chat-media] render", {
        message_id: message.id,
        message_type: message.message_type,
        file: resolvedMediaUrl,
      });
    }
  }, [message.id, message.message_type, resolvedMediaUrl]);

  const renderHighlightedContent = useCallback(
    (content: string) => {
      if (!normalizedSearch) {
        return (
          <Text style={[styles.messageText, isMine && styles.mineMessageText]}>
            {content}
          </Text>
        );
      }

      const lower = content.toLowerCase();
      const query = normalizedSearch;
      const parts: { text: string; match: boolean }[] = [];
      let cursor = 0;

      while (cursor < content.length) {
        const found = lower.indexOf(query, cursor);
        if (found === -1) {
          parts.push({ text: content.slice(cursor), match: false });
          break;
        }
        if (found > cursor) {
          parts.push({ text: content.slice(cursor, found), match: false });
        }
        parts.push({ text: content.slice(found, found + query.length), match: true });
        cursor = found + query.length;
      }

      return (
        <Text style={[styles.messageText, isMine && styles.mineMessageText]}>
          {parts.map((part, index) => (
            <Text
              key={`${message.id}-part-${index}`}
              style={
                part.match
                  ? [
                      styles.highlightText,
                      isMine ? styles.highlightTextMine : styles.highlightTextTheirs,
                    ]
                  : undefined
              }
            >
              {part.text}
            </Text>
          ))}
        </Text>
      );
    },
    [isMine, message.id, normalizedSearch]
  );

  const handleRetryPress = useCallback(() => {
    retryFailedMessage(message);
  }, [message, retryFailedMessage]);

  const handleOpenMessageOptions = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onOpenMessageOptions(message);
  }, [message, onOpenMessageOptions]);

  const handleOpenStoryContext = useCallback(() => {
    if (!message.story_context || !canOpenStoryContext) return;
    Haptics.selectionAsync().catch(() => {});
    router.push({
      pathname: "/stories/[storyId]" as any,
      params: {
        storyId: message.story_context.story_id,
        statusOwnerId: message.story_context.author_id,
      },
    });
  }, [canOpenStoryContext, message.story_context]);

  const handleToggleAudio = useCallback(() => {
    void toggleAudioPlayback(message);
  }, [message, toggleAudioPlayback]);

  const handleAudioScrub = useCallback(
    (locationX: number, shouldResume: boolean) => {
      void scrubAudioPlayback(message, locationX, shouldResume);
    },
    [message, scrubAudioPlayback]
  );

  const swipeTranslate = useMemo(() => getSwipeValue(message.id), [getSwipeValue, message.id]);
  const panHandlers = useMemo(() => getReplyPanHandlers(message), [getReplyPanHandlers, message]);

  if (message.message_type === "call" || message.message_type === "call_log") {
    const callStatusLabel = formatCallLogLabel(message, isMine);
    return (
      <Animated.View
        style={{
          opacity: entryProgress,
          transform: [
            {
              translateY: entryProgress.interpolate({
                inputRange: [0, 1],
                outputRange: [12, 0],
              }),
            },
            {
              scale: entryProgress.interpolate({
                inputRange: [0, 1],
                outputRange: [0.98, 1],
              }),
            },
          ],
        }}
      >
        <Pressable
          style={styles.callLogLineWrap}
          onLongPress={handleOpenMessageOptions}
          delayLongPress={180}
        >
          <CallMessageBubble
            message={message}
            isMine={isMine}
            formattedTime={formattedTime}
            labelText={callStatusLabel}
            onCallBack={() => onPromptCallAgain(otherName)}
          />
        </Pressable>
      </Animated.View>
    );
  }

  return (
    <Animated.View
      style={{
        opacity: entryProgress,
        transform: [
          {
            translateY: entryProgress.interpolate({
              inputRange: [0, 1],
              outputRange: [14, 0],
            }),
          },
          {
            scale: entryProgress.interpolate({
              inputRange: [0, 1],
              outputRange: [0.98, 1],
            }),
          },
          { translateX: swipeTranslate },
        ],
      }}
      {...panHandlers}
    >
      <Pressable
        style={[
          styles.bubbleWrap,
          isMine ? styles.mineWrap : styles.theirsWrap,
          isGroupedWithNext && styles.bubbleWrapGroupedWithNext,
        ]}
        onPress={canRetryFailedMessage ? handleRetryPress : undefined}
        onLongPress={handleOpenMessageOptions}
        delayLongPress={180}
      >
        {!isMine && showAvatar ? (
          <View style={styles.avatarThumbWrap}>
            <AppAvatar
              uri={otherPhoto}
              name={otherName}
              size={22}
              imageStyle={styles.avatarThumb}
              fallbackStyle={styles.avatarThumbPlaceholder}
              initialsStyle={styles.avatarThumbInitial}
              logKey={`chat-thread-thumb:${matchId}`}
            />
          </View>
        ) : !isMine ? (
          <View style={[styles.avatarThumbWrap, styles.avatarThumbWrapGhost]} />
        ) : null}

        <View style={[styles.bubbleColumn, replySnippet ? styles.bubbleColumnWithQuote : null]}>
          <View
            style={[
              styles.bubble,
              isMine ? styles.mineBubble : styles.theirsBubble,
              message.deleted_for_everyone && styles.systemMessageBubble,
              groupedBubbleStyle,
              isMedia && styles.mediaBubble,
              replySnippet ? styles.bubbleWithQuote : null,
              message.local_status === "failed" && styles.failedBubble,
              isFocused && styles.focusedBubble,
            ]}
          >
            {message.story_context && !message.deleted_for_everyone ? (
              <Pressable
                style={[
                  styles.storyReplyPreviewWrap,
                  !canOpenStoryContext && styles.storyReplyPreviewWrapDisabled,
                ]}
                onPress={handleOpenStoryContext}
                disabled={!canOpenStoryContext}
              >
                <StoryReplyPreview
                  story={message.story_context}
                  tone={isMine ? "mine" : "theirs"}
                  label={canOpenStoryContext ? "Status reply • Tap to open" : "Status reply"}
                />
              </Pressable>
            ) : null}

            {replySnippet ? (
              <View
                style={[
                  styles.replyPreviewInBubble,
                  isMine ? styles.replyPreviewInBubbleMine : styles.replyPreviewInBubbleTheirs,
                ]}
              >
                <View
                  style={[
                    styles.replyPreviewAccent,
                    isMine ? styles.replyPreviewAccentMine : styles.replyPreviewAccentTheirs,
                  ]}
                />
                <View style={styles.replyPreviewContent}>
                  <Text
                    style={[
                      styles.replyPreviewSender,
                      isMine ? styles.replyPreviewSenderMine : styles.replyPreviewSenderTheirs,
                    ]}
                    numberOfLines={1}
                  >
                    {replySenderName}
                  </Text>
                  {replyIsVoice ? (
                    <View style={styles.replyVoiceRow}>
                      <MaterialIcons
                        name="mic"
                        size={13}
                        color={isMine ? "#FFFFFF" : "#3A3560"}
                      />
                      <Text
                        style={[
                          styles.replyPreviewInBubbleText,
                          isMine ? styles.replyPreviewTextMine : styles.replyPreviewTextTheirs,
                        ]}
                        numberOfLines={2}
                      >
                        {replyVoiceText}
                      </Text>
                    </View>
                  ) : (
                    <Text
                      style={[
                        styles.replyPreviewInBubbleText,
                        isMine ? styles.replyPreviewTextMine : styles.replyPreviewTextTheirs,
                      ]}
                      numberOfLines={2}
                    >
                      {replySnippet}
                    </Text>
                  )}
                </View>
              </View>
            ) : null}

            {message.deleted_for_everyone ? (
              <View style={styles.tombstoneRow}>
                <MaterialIcons
                  name="info-outline"
                  size={13}
                  color="#9AA3B2"
                />
                <Text style={styles.tombstoneText}>
                  This message was deleted
                </Text>
              </View>
            ) : message.message_type === "audio" ? (
              <View style={[styles.audioRow, isMine && styles.audioRowMine]}>
                <Pressable
                  style={[
                    styles.audioPlayButton,
                    isMine && styles.audioPlayButtonMine,
                    message.local_status === "failed" && styles.audioPlayButtonFailed,
                  ]}
                  onPress={handleToggleAudio}
                >
                  <MaterialIcons
                    name={isPlaying ? "pause" : "play-arrow"}
                    size={18}
                    color="#FFFFFF"
                  />
                </Pressable>
                <View style={styles.audioMetaWrap}>
                  <View style={styles.audioHeaderRow}>
                    <Text style={[styles.audioTitle, isMine && styles.mineMessageText]}>
                      Voice note
                    </Text>
                    {message.local_status === "sending" ? (
                      <View style={styles.audioStatusPill}>
                        <Text style={styles.audioStatusPillText}>Sending</Text>
                      </View>
                    ) : message.local_status === "failed" ? (
                      <View style={[styles.audioStatusPill, styles.audioStatusPillFailed]}>
                        <Text
                          style={[
                            styles.audioStatusPillText,
                            styles.audioStatusPillTextFailed,
                          ]}
                        >
                          Retry
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <View
                    style={styles.audioWaveform}
                    onLayout={(event) => {
                      waveformWidthRef.current[message.id] = event.nativeEvent.layout.width;
                    }}
                    onStartShouldSetResponder={() => true}
                    onMoveShouldSetResponder={() => true}
                    onResponderTerminationRequest={() => false}
                    onResponderGrant={(event) => {
                      Haptics.selectionAsync().catch(() => {});
                      handleAudioScrub(event.nativeEvent.locationX, true);
                    }}
                    onResponderMove={(event) => {
                      handleAudioScrub(event.nativeEvent.locationX, false);
                    }}
                    onResponderRelease={(event) => {
                      handleAudioScrub(event.nativeEvent.locationX, false);
                    }}
                  >
                    {audioWaveform.map((peak, index) => {
                      const isPlayed =
                        index / Math.max(audioWaveform.length - 1, 1) <= audioProgress;
                      return (
                        <View
                          key={`${message.id}-wave-${index}`}
                          style={[
                            styles.audioWaveBar,
                            { height: 6 + peak * 18 },
                            isMine && styles.audioWaveBarMine,
                            isPlayed
                              ? isMine
                                ? styles.audioWaveBarPlayedMine
                                : styles.audioWaveBarPlayed
                              : isMine
                                ? styles.audioWaveBarUnplayedMine
                                : styles.audioWaveBarUnplayed,
                          ]}
                        />
                      );
                    })}
                  </View>
                  <Text style={[styles.audioMetaText, isMine && styles.mineTimestamp]}>
                    {isPlaying
                      ? `${formatDuration(playbackPositionMs)} / ${formatDuration(message.audio_duration)}`
                      : formatDuration(message.audio_duration)}
                  </Text>
                  {message.local_status === "sending" ? (
                    <Text style={styles.audioStateText}>Uploading voice note...</Text>
                  ) : message.local_status === "failed" ? (
                    <Text style={styles.audioStateErrorText}>
                      Voice note not sent. Tap to retry.
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : message.message_type === "image" && resolvedMediaUrl ? (
              <ChatBubbleImage
                uri={resolvedMediaUrl}
                thumbnailUri={thumbnailMediaUrl}
                disabled={isMediaUploadInFlight || isMediaUploadRetrying || isMediaUploadFailed}
                uploading={isMediaUploadInFlight}
                retrying={isMediaUploadRetrying}
                uploadProgress={mediaUploadProgress}
                failed={isMediaUploadFailed}
                onRetry={isMediaUploadFailed ? handleRetryPress : undefined}
                onCancel={isMediaUploadInFlight ? () => cancelMediaUpload(message) : undefined}
                onPress={() => onOpenImageViewer(resolvedMediaUrl)}
                timestamp={formattedTime}
                isMine={isMine}
                tickNode={tickNode}
              />
            ) : message.message_type === "video" && resolvedMediaUrl ? (
              <View style={styles.chatInlineMediaVideoWrap}>
                <ChatInlineVideo uri={resolvedMediaUrl} />
                {isMediaUploadInFlight || isMediaUploadRetrying ? (
                  <View style={styles.chatInlineMediaUploadOverlay}>
                    {!isMediaUploadRetrying ? (
                      <Pressable
                        style={({ pressed }) => [
                          styles.chatInlineMediaCancelBtn,
                          pressed && styles.chatInlineMediaCancelBtnPressed,
                        ]}
                        onPress={() => cancelMediaUpload(message)}
                        hitSlop={8}
                      >
                        <MaterialIcons name="close" size={12} color="#FFFFFF" />
                      </Pressable>
                    ) : null}
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.chatInlineMediaUploadProgressText}>
                      {isMediaUploadRetrying ? "Retrying..." : `${mediaUploadProgress}%`}
                    </Text>
                  </View>
                ) : null}
                {isMediaUploadFailed ? (
                  <View style={styles.chatInlineMediaUploadOverlay}>
                    <Text style={styles.chatInlineMediaUploadFailedText}>Failed to send</Text>
                    <Pressable
                      style={({ pressed }) => [
                        styles.chatInlineMediaRetryBtn,
                        pressed && styles.chatInlineMediaRetryBtnPressed,
                      ]}
                      onPress={handleRetryPress}
                      hitSlop={8}
                    >
                      <MaterialIcons name="refresh" size={13} color="#FFFFFF" />
                      <Text style={styles.chatInlineMediaRetryText}>Retry</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : isMedia ? (
              <Text style={[styles.mediaLabel, isMine && styles.mineMessageText]}>
                {mediaLabel}
              </Text>
            ) : (
              renderHighlightedContent(parsedText?.body || message.content)
            )}

            {message.message_type === "text" && message.local_status === "failed" ? (
              <Pressable
                style={({ pressed }) => [
                  styles.textMessageRetryButton,
                  pressed && styles.textMessageRetryButtonPressed,
                ]}
                onPress={handleRetryPress}
                hitSlop={8}
              >
                <MaterialIcons name="refresh" size={13} color="#C3517A" />
                <Text style={styles.textMessageRetryText}>Retry</Text>
              </Pressable>
            ) : null}

            {/* For images we render timestamp inside the image overlay; skip the separate meta row */}
            {!(message.message_type === "image" && resolvedMediaUrl) ? (
              <View style={styles.metaRow}>
                <Text style={[styles.timestamp, isMine && styles.mineTimestamp]}>
                  {formattedTime}
                </Text>
                {isMine ? (
                  <View style={styles.tickWrap}>
                    <AnimatedTickIndicator
                      animationKey={tickStateKey}
                      shouldAnimate={tickStateKey !== "failed" && tickStateKey !== "none"}
                    >
                      {tickNode}
                    </AnimatedTickIndicator>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>

          {visibleReactions.length > 0 ? (
            <Pressable
              style={[
                styles.reactionClusterRow,
                isMine ? styles.reactionClusterMine : styles.reactionClusterTheirs,
              ]}
              onPress={handleOpenMessageOptions}
              hitSlop={6}
            >
              <AnimatedReactionCluster
                animationKey={`${message.id}:${reactionSummaryKey}:${hiddenReactionCount}`}
                style={styles.reactionClusterWrap}
              >
                {visibleReactions.map((reaction) => (
                  <AnimatedReactionBubble
                    key={`${message.id}-${reaction.emoji}`}
                    animationKey={`${reaction.emoji}-${reaction.count}-${reaction.includesCurrentUser ? "mine" : "other"}`}
                    style={styles.reactionEmojiWrap}
                  >
                    <Text
                      style={[
                        styles.reactionEmoji,
                        reaction.includesCurrentUser && styles.reactionEmojiMine,
                      ]}
                    >
                      {reaction.emoji}
                    </Text>
                  </AnimatedReactionBubble>
                ))}
              </AnimatedReactionCluster>
            </Pressable>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}, (prev, next) =>
  prev.message === next.message &&
  prev.currentUserId === next.currentUserId &&
  prev.normalizedSearch === next.normalizedSearch &&
  prev.otherName === next.otherName &&
  prev.otherPhoto === next.otherPhoto &&
  prev.matchId === next.matchId &&
  prev.groupPosition === next.groupPosition &&
  prev.showAvatar === next.showAvatar &&
  prev.isFocused === next.isFocused &&
  prev.isPlaying === next.isPlaying &&
  prev.playbackPositionMs === next.playbackPositionMs &&
  prev.onOpenImageViewer === next.onOpenImageViewer
);

const formatDuration = (ms?: number | null) => {
  if (!ms || ms <= 0) return "0:00";
  const secs = Math.round(ms / 1000);
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
};

const formatCallLogLabel = (message: ChatMessage, isMine: boolean) => {
  if (message.call_status === "missed") {
    return "Missed call";
  }
  if (message.call_status === "declined" || message.call_status === "canceled") {
    return "Call canceled";
  }
  if (message.call_status === "completed") {
    return "Call ended";
  }

  return isMine ? "Outgoing call" : "Incoming call";
};

function CallMessageBubble({
  message,
  isMine,
  formattedTime,
  labelText,
  onCallBack,
}: {
  message: ChatMessage;
  isMine: boolean;
  formattedTime: string;
  labelText: string;
  onCallBack?: () => void;
}) {
  const status = message.call_status;
  const isMissed = status === "missed";
  const isVideo = message.call_type === "video";

  // Use the labelText the caller already computed via formatCallLogLabel.
  // This component previously rebuilt its own label and ignored the prop,
  // which collapsed "Call canceled" and "Call ended" into "Incoming call",
  // and produced the mis-capitalised "Missed Video call" for video.
  const primaryLabel = labelText;
  const kindLabel = isVideo ? "Video" : "Voice";

  const iconName = isMissed
    ? (isVideo ? "video-off" : "phone-missed")
    : isVideo
    ? "video"
    : isMine
    ? "phone-outgoing"
    : "phone-incoming";

  const accentColor = isMissed ? "#F45F7A" : AppPalette.brand.primary;

  return (
    <View style={styles.callLogCard}>
      <View
        style={[
          styles.callLogIconChip,
          isMissed && styles.callLogIconChipMissed,
        ]}
      >
        <MaterialCommunityIcons
          name={iconName as any}
          size={15}
          color={accentColor}
        />
      </View>

      <View style={styles.callLogTextWrap}>
        <Text style={styles.callLogTitle} numberOfLines={1}>
          {primaryLabel}
        </Text>
        <Text style={styles.callLogMeta} numberOfLines={1}>
          {`${kindLabel} · ${formattedTime}`}
        </Text>
      </View>

      {onCallBack ? (
        <Pressable
          style={({ pressed }) => [
            styles.callLogAction,
            pressed && styles.callLogActionPressed,
          ]}
          onPress={onCallBack}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={isMissed ? "Call back" : "Call again"}
        >
          <Text style={styles.callLogActionText}>
            {isMissed ? "Call back" : "Call again"}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const formatMessageTime = (isoDate?: string | null) => {
  if (!isoDate) return "";

  const cached = messageTimeCache.get(isoDate);
  if (cached) {
    return cached;
  }

  const formatted = new Date(isoDate).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  if (messageTimeCache.size >= MESSAGE_TIME_CACHE_LIMIT) {
    const oldestKey = messageTimeCache.keys().next().value;
    if (oldestKey) {
      messageTimeCache.delete(oldestKey);
    }
  }
  messageTimeCache.set(isoDate, formatted);
  return formatted;
};

const getVoiceDraftPlaybackId = (draftId: string) => `voice-draft:${draftId}`;

const waitFor = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

const logVoiceNoteEvent = (
  event: string,
  details?: Record<string, unknown>
) => {
  const isHighValueEvent =
    event.includes("failed") ||
    event.includes("failure") ||
    event.includes("denied") ||
    event.includes("timeout");
  if (!ENABLE_VERBOSE_CHAT_DEBUG && !isHighValueEvent) return;
  console.log(`[voice-note] ${event}`, details || {});
};

const createWaveformPeaks = (seedText: string, count = 28) => {
  const cacheKey = `${count}:${seedText}`;
  const cached = waveformCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  let seed = 0;
  for (let index = 0; index < seedText.length; index += 1) {
    seed = (seed * 31 + seedText.charCodeAt(index)) >>> 0;
  }

  const peaks = Array.from({ length: count }, (_, index) => {
    seed = (seed * 1664525 + 1013904223 + index) >>> 0;
    const normalized = seed / 0xffffffff;
    const curve = Math.sin(((index + 1) / count) * Math.PI);
    const peak = 0.35 + normalized * 0.65;
    return Math.max(0.18, Math.min(1, peak * (0.55 + curve * 0.45)));
  });

  if (waveformCache.size >= WAVEFORM_CACHE_LIMIT) {
    const oldestKey = waveformCache.keys().next().value;
    if (oldestKey) {
      waveformCache.delete(oldestKey);
    }
  }
  waveformCache.set(cacheKey, peaks);
  return peaks;
};

const getReplySnippet = (message: ChatMessage) => {
  if (message.message_type === "text") {
    return (message.content || "").trim().slice(0, 70) || "Message";
  }
  if (message.message_type === "call" || message.message_type === "call_log") {
    const label =
      message.call_type === "video" ? "Video call" : "Voice call";
    return message.call_status === "missed"
      ? `Missed ${label.toLowerCase()}`
      : label;
  }
  if (message.message_type === "audio") {
    return `Voice note ${formatDuration(message.audio_duration)}`;
  }
  if (message.message_type === "image") return "Photo";
  if (message.message_type === "video") return "Video";
  return message.file_name || "Attachment";
};

const normalizeMessageReactions = (
  reactions?: NonNullable<Message["reactions"]> | null
): MessageReactionEntry[] => (Array.isArray(reactions) ? reactions : []);

const buildReactionListSignature = (
  reactions?: NonNullable<Message["reactions"]> | null
) =>
  normalizeMessageReactions(reactions)
    .map((reaction) => `${reaction.user_id}:${reaction.emoji}:${reaction.id}`)
    .sort()
    .join("|");

const areReactionListsEqual = (
  left?: NonNullable<Message["reactions"]> | null,
  right?: NonNullable<Message["reactions"]> | null
) => buildReactionListSignature(left) === buildReactionListSignature(right);

const getNextLocalReactionsForCurrentUser = (
  reactions: NonNullable<Message["reactions"]> | null | undefined,
  currentUserId: string,
  emoji: string,
  messageId: string
): MessageReactionEntry[] => {
  const existingReactions = normalizeMessageReactions(reactions);
  const mine = existingReactions.find(
    (reaction) => String(reaction.user_id) === String(currentUserId)
  );
  const others = existingReactions.filter(
    (reaction) => String(reaction.user_id) !== String(currentUserId)
  );

  if (mine?.emoji === emoji) {
    return others;
  }

  return [
    ...others,
    {
      id: mine?.id || `local-${messageId}-${currentUserId}-${emoji}`,
      emoji,
      user_id: currentUserId,
    },
  ];
};

const parseReplyBody = (content: string) => {
  if (!content.startsWith("↩ ")) return { reply: null as string | null, body: content };
  const splitIndex = content.indexOf("\n");
  if (splitIndex <= 0) return { reply: null as string | null, body: content };

  const reply = content.slice(2, splitIndex).trim();
  const body = content.slice(splitIndex + 1);
  return { reply: reply || null, body };
};

const copyToClipboardSafely = async (value: string): Promise<boolean> => {
  try {
    const clipboard = await import("expo-clipboard");
    await clipboard.setStringAsync(value);
    return true;
  } catch {
    return false;
  }
};

const summarizeReactions = (
  reactions: NonNullable<Message["reactions"]>,
  currentUserId: string
): ReactionSummaryItem[] => {
  if (!reactions?.length) return [];

  const byEmoji = new Map<
    string,
    { count: number; includesCurrentUser: boolean; firstIndex: number }
  >();

  reactions.forEach((reaction, index) => {
    const existing = byEmoji.get(reaction.emoji);
    if (existing) {
      existing.count += 1;
      if (reaction.user_id === currentUserId) {
        existing.includesCurrentUser = true;
      }
      return;
    }

    byEmoji.set(reaction.emoji, {
      count: 1,
      includesCurrentUser: reaction.user_id === currentUserId,
      firstIndex: index,
    });
  });

  return Array.from(byEmoji.entries())
    .map(([emoji, value]) => ({
      emoji,
      count: value.count,
      includesCurrentUser: value.includesCurrentUser,
      firstIndex: value.firstIndex,
    }))
    .sort((a, b) => {
      if (a.includesCurrentUser !== b.includesCurrentUser) {
        return a.includesCurrentUser ? -1 : 1;
      }
      if (a.count !== b.count) {
        return b.count - a.count;
      }
      return a.firstIndex - b.firstIndex;
    })
    .map(({ firstIndex: _firstIndex, ...item }) => item);
};

export default function MatchChatScreen() {
  // --- State and refs ---
  // Aggressive cleanup: only one set of state/hooks, all logic inside the component
  const isScreenFocused = useIsFocused();
  const { matchId, name, campus, photo, messageId } = useLocalSearchParams<{
    matchId: string;
    name?: string;
    campus?: string;
    photo?: string;
    messageId?: string;
  }>();
  const otherName = name || "Chat";
  const otherCampus = campus || "";
  const otherPhoto = photo || "";
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const messagesRef = useRef<ChatMessage[]>([]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);
  const accessToken = useAuthStore((state) => state.accessToken);
  const authUserId = useAuthStore((state) => state.authUserId);
  const currentUserId = authUserId || "";
  const incrementChatUnread = useChatUnreadStore((state) => state.incrementUnread);
  const clearChatUnread = useChatUnreadStore((state) => state.clearUnread);
  const refreshChatUnread = useChatUnreadStore((state) => state.refreshUnread);
  const markConversationRead = useChatUnreadStore((state) => state.markConversationRead);
  const inboxPreferences = useChatInboxPreferencesStore(
    useShallow((state) =>
      authUserId ? state.byUserId[authUserId] || EMPTY_INBOX_PREFERENCES : EMPTY_INBOX_PREFERENCES
    )
  );
  const {
    archiveMatch,
    unarchiveMatch,
    muteMatch,
    unmuteMatch,
    markMatchUnread,
    markMatchRead,
    deleteMatch,
  } = useChatInboxPreferencesStore(
    useShallow((state) => ({
      archiveMatch: state.archiveMatch,
      unarchiveMatch: state.unarchiveMatch,
      muteMatch: state.muteMatch,
      unmuteMatch: state.unmuteMatch,
      markMatchUnread: state.markMatchUnread,
      markMatchRead: state.markMatchRead,
      deleteMatch: state.deleteMatch,
    }))
  );
  const listRef = useRef<FlatList<ChatRow> | null>(null);
  const inputRef = useRef<TextInput | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState("");
  const [otherUserTyping, setOtherUserTyping] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [isAttachMenuMounted, setIsAttachMenuMounted] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showImageCropModal, setShowImageCropModal] = useState(false);
  const [isImageViewerVisible, setIsImageViewerVisible] = useState(false);
  const [imageViewerUri, setImageViewerUri] = useState<string | null>(null);
  const [imageForCrop, setImageForCrop] = useState<string | null>(null);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [firstUnseenIncomingMessageId, setFirstUnseenIncomingMessageId] = useState<string | null>(null);
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === "active");
  const [isOnline, setIsOnline] = useState(true);
  const [isLoadingOlderHistory, setIsLoadingOlderHistory] = useState(false);
  const [hasOlderHistory, setHasOlderHistory] = useState(false);
  const [olderHistoryCursor, setOlderHistoryCursor] = useState<string | null>(null);
  const [isComposerFocused, setIsComposerFocused] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<PendingAttachment | null>(null);
  const [mediaUploadQueue, setMediaUploadQueue] = useState<MediaUploadQueueItem[]>([]);
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [isRecorderTrayVisible, setIsRecorderTrayVisible] = useState(false);
  const [isRecorderPreparing, setIsRecorderPreparing] = useState(false);
  const [voiceDraft, setVoiceDraft] = useState<VoiceDraft | null>(null);
  const [pendingReply, setPendingReply] = useState<ChatMessage | null>(null);
  const [messageOptionsTarget, setMessageOptionsTarget] = useState<ChatMessage | null>(null);
  const mediaUploadQueueRef = useRef<MediaUploadQueueItem[]>([]);
  useEffect(() => {
    mediaUploadQueueRef.current = mediaUploadQueue;
  }, [mediaUploadQueue]);
  const activeMediaUploadQueueIdRef = useRef<string | null>(null);
  const mediaUploadControllersRef = useRef<
    Map<string, { cancel: () => Promise<void> | void }>
  >(new Map());
  const [showConversationMenu, setShowConversationMenu] = useState(false);
  const [showReportReasonMenu, setShowReportReasonMenu] = useState(false);
  const [showReportDetailsModal, setShowReportDetailsModal] = useState(false);
  const [pendingReportReason, setPendingReportReason] = useState<ReportReason | null>(null);
  const [reportDetailsInput, setReportDetailsInput] = useState("");
  const [showDeleteConversationConfirm, setShowDeleteConversationConfirm] = useState(false);
  const [showClearConversationConfirm, setShowClearConversationConfirm] = useState(false);
  const [submittingReportReason, setSubmittingReportReason] = useState<ReportReason | null>(null);
  const [focusedMessageId, setFocusedMessageId] = useState<string | null>(null);
  const [playingMessageId, setPlayingMessageId] = useState<string | null>(null);
  const [playbackPositionMs, setPlaybackPositionMs] = useState(0);
  const [sendingCallType, setSendingCallType] = useState<CallType | null>(null);
  const [showCallAgainMenu, setShowCallAgainMenu] = useState(false);
  const [callAgainPromptName, setCallAgainPromptName] = useState("");
  const [showProfileActions, setShowProfileActions] = useState(false);
  const [feedbackNotice, setFeedbackNotice] = useState<FeedbackNotice | null>(null);
  const [premiumUpsellState, setPremiumUpsellState] = useState<PremiumUpsellRequest | null>(null);
  const [isPremium, setIsPremium] = useState(false);
  const [isVerified, setIsVerified] = useState(false);
  const [chatRestrictionModalContent, setChatRestrictionModalContent] = useState<ChatRestrictionModalContent | null>(null);
  const [switchChats, setSwitchChats] = useState<Match[]>([]);
  const isNearBottomRef = useRef(true);
  const firstUnseenIncomingMessageIdRef = useRef<string | null>(null);
  const showJumpToLatestRef = useRef(false);
  const isLoadingOlderHistoryRef = useRef(false);
  const hasOlderHistoryRef = useRef(false);
  const olderHistoryCursorRef = useRef<string | null>(null);
  const olderHistoryBacklogRef = useRef<ChatMessage[]>([]);
  const historyPaginationModeRef = useRef<HistoryPaginationMode>("none");
  const visibleServerHistoryCountRef = useRef(MESSAGE_HISTORY_PAGE_SIZE);
  const pendingPrependAdjustmentRef = useRef<PendingPrependAdjustment | null>(null);
  const messagesContentHeightRef = useRef(0);
  const messagesScrollOffsetRef = useRef(0);
  const offlineTextQueueRef = useRef(new Map<string, OfflineQueuedTextMessage>());
  const offlineTextQueueOrderRef = useRef<string[]>([]);
  const flushingOfflineTextQueueRef = useRef(false);
  const inFlightTextRetryIdsRef = useRef(new Set<string>());
  const offlineMediaQueueRef = useRef(new Map<string, OfflineQueuedMediaMessage>());
  const offlineMediaQueueOrderRef = useRef<string[]>([]);
  const flushingOfflineMediaQueueRef = useRef(false);
  const inFlightMediaRetryIdsRef = useRef(new Set<string>());
  const reactionMutationSeqRef = useRef<Record<string, number>>({});
  const switchListRef = useRef<FlatList<Match> | null>(null);
  const switchScaleRef = useRef<Record<string, Animated.Value>>({});
  const messageSwipeRef = useRef<Record<string, Animated.Value>>({});
  const replyPanHandlersRef = useRef<Record<string, ReplyPanHandlers>>({});
  const replyTriggerRef = useRef<Record<string, boolean>>({});
  const messageByIdRef = useRef<Record<string, ChatMessage>>({});
  const waveformWidthRef = useRef<Record<string, number>>({});
  const playingMessageIdRef = useRef<string | null>(null);
  const soundRef = useRef<AudioPlayer | null>(null);
  const playbackSubscriptionRef = useRef<{ remove: () => void } | null>(null);
  const deleteRepeatTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deleteRepeatIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const presencePingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastReadSyncAtRef = useRef(0);
  const headerHeightRef = useRef(0);
  const pendingFocusMessageIdRef = useRef<string | null>(null);
  const focusAttemptRef = useRef(0);
  const reconnectAttemptRef = useRef(0);
  const typingResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSentAtRef = useRef(0);
  const typingStopTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTypingLocalRef = useRef(false);
  const otherUserIdRef = useRef<string | null>(null);
  const feedbackNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const voiceSendLockRef = useRef(false);
  const voiceRecordBusyRef = useRef(false);
  const voiceRecordingStartedAtRef = useRef<number | null>(null);
  const voiceReleaseAfterStartRef = useRef(false);
  const voiceCancelAfterStartRef = useRef(false);
  const finishVoiceRecordingRef = useRef<(() => Promise<void>) | null>(null);
  const voicePrepareSessionRef = useRef(0);
  const voicePrepareTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attachMenuOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attachMenuActionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastOpenedCallRef = useRef<{ callId: string; openedAt: number } | null>(null);
  const missedCallNotificationRef = useRef<Record<string, number>>({});
  const insets = useSafeAreaInsets();
  const {
    keyboardVisible,
    animatedKeyboardOffset: composerKeyboardOffsetAnim,
  } = useKeyboardOffset({
    bottomInset: insets.bottom,
  });
  const [wsConnected, setWsConnected] = useState(false);
  const emojiPanelAnim = useRef(new Animated.Value(0)).current;
  const switchHintAnim = useRef(new Animated.Value(0)).current;
  const attachMenuBackdropOpacity = useRef(new Animated.Value(0)).current;
  const attachMenuOpacity = useRef(new Animated.Value(0)).current;
  const attachMenuScale = useRef(new Animated.Value(0.95)).current;
  const attachMenuTranslateY = useRef(new Animated.Value(18)).current;
  const profileActionBackdropOpacity = useRef(new Animated.Value(0)).current;
  const profileActionOpacity = useRef(new Animated.Value(0)).current;
  const profileActionTranslateY = useRef(new Animated.Value(16)).current;
  const profileActionScale = useRef(new Animated.Value(0.95)).current;
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 500);
  const recordingSeconds = Math.floor((recorderState.durationMillis || 0) / 1000);
  // Taller than the old 300: the library adds a search bar and a category row.
  const EMOJI_PANEL_HEIGHT = 340;
  const isEmojiPanelActive =
    showEmojiPicker && voiceState === "idle" && !isRecorderTrayVisible;
  const isChatScreenActive = isScreenFocused && isAppActive;
  const isChatScreenActiveRef = useRef(isChatScreenActive);

  useEffect(() => {
    isChatScreenActiveRef.current = isChatScreenActive;
  }, [isChatScreenActive]);

  useEffect(() => {
    firstUnseenIncomingMessageIdRef.current = firstUnseenIncomingMessageId;
  }, [firstUnseenIncomingMessageId]);

  useEffect(() => {
    isLoadingOlderHistoryRef.current = isLoadingOlderHistory;
  }, [isLoadingOlderHistory]);

  useEffect(() => {
    hasOlderHistoryRef.current = hasOlderHistory;
  }, [hasOlderHistory]);

  useEffect(() => {
    olderHistoryCursorRef.current = olderHistoryCursor;
  }, [olderHistoryCursor]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      setIsAppActive(nextState === "active");
    });

    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    olderHistoryBacklogRef.current = [];
    historyPaginationModeRef.current = "none";
    visibleServerHistoryCountRef.current = MESSAGE_HISTORY_PAGE_SIZE;
    pendingPrependAdjustmentRef.current = null;
    messagesContentHeightRef.current = 0;
    messagesScrollOffsetRef.current = 0;
    offlineTextQueueRef.current.clear();
    offlineTextQueueOrderRef.current = [];
    flushingOfflineTextQueueRef.current = false;
    inFlightTextRetryIdsRef.current.clear();
    offlineMediaQueueRef.current.clear();
    offlineMediaQueueOrderRef.current = [];
    flushingOfflineMediaQueueRef.current = false;
    inFlightMediaRetryIdsRef.current.clear();
    reactionMutationSeqRef.current = {};
    setIsLoadingOlderHistory(false);
    setHasOlderHistory(false);
    setOlderHistoryCursor(null);
  }, [matchId]);

  const enqueueOfflineTextMessage = useCallback(
    (
      messageId: string,
      content: string,
      replyToId?: string,
      retryCount = 0,
      queuedAt = new Date().toISOString()
    ) => {
      if (!matchId) return;

      offlineTextQueueRef.current.set(messageId, {
        messageId,
        matchId: String(matchId),
        content,
        replyToId,
        retryCount,
        queuedAt,
      });

      if (!offlineTextQueueOrderRef.current.includes(messageId)) {
        offlineTextQueueOrderRef.current.push(messageId);
      }
    },
    [matchId]
  );

  const removeOfflineTextMessageFromQueue = useCallback((messageId: string) => {
    offlineTextQueueRef.current.delete(messageId);
    offlineTextQueueOrderRef.current = offlineTextQueueOrderRef.current.filter(
      (queuedId) => queuedId !== messageId
    );
  }, []);

  const upsertServerMessageReplacingTemp = useCallback(
    (tempId: string, serverMessage: ChatMessage) => {
      setMessages((prev) => {
        const normalizedServerMessage: ChatMessage = {
          ...serverMessage,
          is_mine: true,
        };

        let replacedTemp = false;
        const next = prev
          .filter(
            (message) =>
              message.id !== normalizedServerMessage.id || message.id === tempId
          )
          .map((message) => {
            if (message.id !== tempId) {
              return message;
            }
            replacedTemp = true;
            return normalizedServerMessage;
          });

        if (!replacedTemp && !next.some((message) => message.id === normalizedServerMessage.id)) {
          next.push(normalizedServerMessage);
        }

        const deduped: ChatMessage[] = [];
        const seenIds = new Set<string>();
        next.forEach((message) => {
          if (seenIds.has(message.id)) {
            return;
          }
          seenIds.add(message.id);
          deduped.push(message);
        });

        return deduped;
      });
    },
    []
  );

  const retryQueuedTextMessage = useCallback(
    async (messageId: string) => {
      if (!matchId || inFlightTextRetryIdsRef.current.has(messageId)) {
        return false;
      }

      const currentMessage = messagesRef.current.find(
        (message) => message.id === messageId
      );
      if (!currentMessage || currentMessage.message_type !== "text") {
        removeOfflineTextMessageFromQueue(messageId);
        return false;
      }

      const queuedMessage = offlineTextQueueRef.current.get(messageId);
      const localTextRetry = isLocalTextRetryPayload(currentMessage.local_retry)
        ? currentMessage.local_retry
        : null;
      const content =
        queuedMessage?.content ||
        localTextRetry?.content ||
        currentMessage.content;
      const replyToId =
        queuedMessage?.replyToId ??
        localTextRetry?.replyToId ??
        currentMessage.reply_to?.id;
      const retryCount =
        queuedMessage?.retryCount ??
        localTextRetry?.retryCount ??
        0;

      inFlightTextRetryIdsRef.current.add(messageId);
      setMessages((prev) =>
        prev.map((message) =>
          message.id === messageId
            ? {
                ...message,
                local_status: "sending",
                local_retry: {
                  ...buildLocalTextRetryPayload(content, replyToId, retryCount),
                  queuedAt:
                    queuedMessage?.queuedAt ||
                    (isLocalTextRetryPayload(message.local_retry)
                      ? message.local_retry.queuedAt
                      : null) ||
                    new Date().toISOString(),
                },
              }
            : message
        )
      );

      try {
        const resentMessage = await sendMessage(matchId, content, replyToId);
        removeOfflineTextMessageFromQueue(messageId);
        upsertServerMessageReplacingTemp(messageId, resentMessage);
        return true;
      } catch (err: any) {
        if (isNetworkSendError(err)) {
          const retryPayload = buildLocalTextRetryPayload(
            content,
            replyToId,
            retryCount + 1
          );
          enqueueOfflineTextMessage(
            messageId,
            content,
            replyToId,
            retryPayload.retryCount,
            retryPayload.queuedAt
          );
          setMessages((prev) =>
            prev.map((message) =>
              message.id === messageId
                ? {
                    ...message,
                    local_status: "failed",
                    local_retry: retryPayload,
                  }
                : message
            )
          );
          return false;
        }

        removeOfflineTextMessageFromQueue(messageId);
        setMessages((prev) =>
          prev.map((message) =>
            message.id === messageId
              ? {
                  ...message,
                  local_status: "failed",
                }
              : message
          )
        );
        throw err;
      } finally {
        inFlightTextRetryIdsRef.current.delete(messageId);
      }
    },
    [
      enqueueOfflineTextMessage,
      matchId,
      removeOfflineTextMessageFromQueue,
      upsertServerMessageReplacingTemp,
    ]
  );

  const flushOfflineQueuedTextMessages = useCallback(
    async (reason: string) => {
      if (!matchId || !isAppActive || flushingOfflineTextQueueRef.current) {
        return;
      }

      const queuedIds = offlineTextQueueOrderRef.current.filter(
        (messageId) =>
          offlineTextQueueRef.current.get(messageId)?.matchId === String(matchId)
      );

      if (!queuedIds.length) {
        return;
      }

      flushingOfflineTextQueueRef.current = true;

      try {
        for (const messageId of queuedIds) {
          try {
            const didSend = await retryQueuedTextMessage(messageId);
            if (!didSend && offlineTextQueueRef.current.has(messageId)) {
              break;
            }
            await new Promise((r) => setTimeout(r, 120));
          } catch (err: any) {
            console.log(
              `OFFLINE QUEUE RETRY ERROR (${reason}):`,
              err?.response?.data || err.message
            );
            break;
          }
        }
      } finally {
        flushingOfflineTextQueueRef.current = false;
      }
    },
    [isAppActive, matchId, retryQueuedTextMessage]
  );

  useEffect(() => {
    if (!isAppActive) {
      return;
    }

    if (!wsConnected && offlineTextQueueOrderRef.current.length === 0) {
      return;
    }

    void flushOfflineQueuedTextMessages(wsConnected ? "ws_reconnected" : "app_active");
  }, [flushOfflineQueuedTextMessages, isAppActive, wsConnected]);

  const uploadMediaMessageToServer = useCallback(
    async (
      payload: LocalMediaRetryPayload,
      options?: {
        onUploadProgress?: (percent: number) => void;
        signal?: AbortSignal;
      }
    ) => {
      if (!matchId) {
        throw new Error("Chat is not ready yet.");
      }

      const uploaded = await uploadChatFile({
        uri: payload.uri,
        name: payload.name,
        type: payload.mimeType || "application/octet-stream",
        onUploadProgress: (percent) => {
          options?.onUploadProgress?.(percent);
        },
        signal: options?.signal,
      });

      console.log("[chat-media] upload", {
        name: uploaded.name,
        message_type: uploaded.message_type,
        content_type: uploaded.content_type,
        url: uploaded.url,
      });

      const outgoingName = payload.viewOnce
        ? `${payload.name} (view-once)`
        : payload.name;

      return sendFileMessage(
        matchId,
        uploaded.url,
        outgoingName,
        payload.size ?? uploaded.size ?? null,
        payload.type,
        payload.durationMs,
        payload.replyToId,
        uploaded.content_type || undefined
      );
    },
    [matchId]
  );

  const enqueueOfflineMediaMessage = useCallback(
    (messageId: string, payload: LocalMediaRetryPayload) => {
      if (!matchId) return;

      offlineMediaQueueRef.current.set(messageId, {
        messageId,
        matchId: String(matchId),
        payload,
      });

      if (!offlineMediaQueueOrderRef.current.includes(messageId)) {
        offlineMediaQueueOrderRef.current.push(messageId);
      }
    },
    [matchId]
  );

  const removeOfflineMediaMessageFromQueue = useCallback((messageId: string) => {
    offlineMediaQueueRef.current.delete(messageId);
    offlineMediaQueueOrderRef.current = offlineMediaQueueOrderRef.current.filter(
      (queuedId) => queuedId !== messageId
    );
  }, []);

  const retryQueuedMediaMessage = useCallback(
    async (messageId: string) => {
      if (!matchId || inFlightMediaRetryIdsRef.current.has(messageId)) {
        return false;
      }

      const currentMessage = messagesRef.current.find(
        (message) => message.id === messageId
      );
      if (!currentMessage || currentMessage.message_type === "text") {
        removeOfflineMediaMessageFromQueue(messageId);
        return false;
      }

      const queuedMessage = offlineMediaQueueRef.current.get(messageId);
      const localMediaRetry = isLocalMediaRetryPayload(currentMessage.local_retry)
        ? currentMessage.local_retry
        : null;
      const fallbackUpload =
        currentMessage.local_upload?.uri && currentMessage.local_upload?.name
          ? buildLocalMediaRetryPayload(
              currentMessage.local_upload,
              currentMessage.reply_to?.id
            )
          : null;
      const retryPayload =
        queuedMessage?.payload || localMediaRetry || fallbackUpload;

      if (
        !retryPayload ||
        !retryPayload.uri ||
        !retryPayload.name ||
        !retryPayload.type
      ) {
        removeOfflineMediaMessageFromQueue(messageId);
        return false;
      }

      inFlightMediaRetryIdsRef.current.add(messageId);
      setMessages((prev) =>
        prev.map((message) =>
          message.id === messageId
            ? {
                ...message,
                local_status: "sending",
                local_upload_progress: 0,
                local_upload_error: null,
                local_upload: toLocalUploadPayload(retryPayload),
                local_retry: {
                  ...retryPayload,
                  queuedAt:
                    queuedMessage?.payload.queuedAt ||
                    localMediaRetry?.queuedAt ||
                    retryPayload.queuedAt ||
                    new Date().toISOString(),
                },
              }
            : message
        )
      );

      try {
        const resentMessage = await uploadMediaMessageToServer(retryPayload);
        removeOfflineMediaMessageFromQueue(messageId);
        upsertServerMessageReplacingTemp(messageId, resentMessage);
        return true;
      } catch (err: any) {
        if (isNetworkSendError(err)) {
          const updatedRetryPayload: LocalMediaRetryPayload = {
            ...retryPayload,
            retryCount: (retryPayload.retryCount || 0) + 1,
            queuedAt:
              queuedMessage?.payload.queuedAt ||
              localMediaRetry?.queuedAt ||
              retryPayload.queuedAt ||
              new Date().toISOString(),
          };
          enqueueOfflineMediaMessage(messageId, updatedRetryPayload);
          setMessages((prev) =>
            prev.map((message) =>
              message.id === messageId
                ? {
                    ...message,
                    local_status: "failed",
                    local_upload_error: "Upload failed",
                    local_upload: toLocalUploadPayload(updatedRetryPayload),
                    local_retry: updatedRetryPayload,
                  }
                : message
            )
          );
          return false;
        }

        removeOfflineMediaMessageFromQueue(messageId);
        setMessages((prev) =>
          prev.map((message) =>
            message.id === messageId
              ? {
                  ...message,
                  local_status: "failed",
                  local_upload_error: "Upload failed",
                }
              : message
          )
        );
        throw err;
      } finally {
        inFlightMediaRetryIdsRef.current.delete(messageId);
      }
    },
    [
      enqueueOfflineMediaMessage,
      matchId,
      removeOfflineMediaMessageFromQueue,
      upsertServerMessageReplacingTemp,
      uploadMediaMessageToServer,
    ]
  );

  const flushOfflineQueuedMediaMessages = useCallback(
    async (reason: string) => {
      if (!matchId || !isAppActive || flushingOfflineMediaQueueRef.current) {
        return;
      }

      const queuedIds = offlineMediaQueueOrderRef.current.filter(
        (messageId) =>
          offlineMediaQueueRef.current.get(messageId)?.matchId === String(matchId)
      );

      if (!queuedIds.length) {
        return;
      }

      flushingOfflineMediaQueueRef.current = true;

      try {
        for (const messageId of queuedIds) {
          try {
            const didSend = await retryQueuedMediaMessage(messageId);
            if (!didSend && offlineMediaQueueRef.current.has(messageId)) {
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, MEDIA_RETRY_DELAY_MS));
          } catch (err: any) {
            console.log(
              `OFFLINE MEDIA QUEUE RETRY ERROR (${reason}):`,
              err?.response?.data || err.message
            );
            break;
          }
        }
      } finally {
        flushingOfflineMediaQueueRef.current = false;
      }
    },
    [isAppActive, matchId, retryQueuedMediaMessage]
  );

  useEffect(() => {
    if (!isAppActive) {
      return;
    }

    if (!wsConnected && offlineMediaQueueOrderRef.current.length === 0) {
      return;
    }

    void flushOfflineQueuedMediaMessages(
      wsConnected ? "ws_reconnected" : "app_active"
    );
  }, [flushOfflineQueuedMediaMessages, isAppActive, wsConnected]);

  const patchMessageReactions = useCallback(
    (
      messageId: string,
      reactions: NonNullable<Message["reactions"]> | null | undefined
    ) => {
      const normalizedReactions = normalizeMessageReactions(reactions);

      setMessages((prev) => {
        let changed = false;
        const next = prev.map((message) => {
          if (message.id !== messageId) {
            return message;
          }
          if (areReactionListsEqual(message.reactions, normalizedReactions)) {
            return message;
          }
          changed = true;
          return { ...message, reactions: normalizedReactions };
        });
        return changed ? next : prev;
      });

      setMessageOptionsTarget((prev) => {
        if (!prev || prev.id !== messageId) {
          return prev;
        }
        if (areReactionListsEqual(prev.reactions, normalizedReactions)) {
          return prev;
        }
        return {
          ...prev,
          reactions: normalizedReactions,
        };
      });
    },
    []
  );

  const handleSetReaction = useCallback(
    async (message: ChatMessage, emoji: string) => {
      if (!matchId) return;
      const previousReactions = normalizeMessageReactions(message.reactions);
      const mine = previousReactions.find(
        (reaction) => String(reaction.user_id) === String(currentUserId)
      );
      const isRemoving = !!mine && mine.emoji === emoji;
      const optimisticReactions = getNextLocalReactionsForCurrentUser(
        previousReactions,
        currentUserId,
        emoji,
        message.id
      );
      const nextSequence =
        (reactionMutationSeqRef.current[message.id] || 0) + 1;
      reactionMutationSeqRef.current[message.id] = nextSequence;
      patchMessageReactions(message.id, optimisticReactions);

      try {
        if (isRemoving) {
          await removeMessageReaction(message.id);
          if (reactionMutationSeqRef.current[message.id] !== nextSequence) {
            return;
          }
          patchMessageReactions(message.id, optimisticReactions);
          return;
        }

        const response = await setMessageReaction(message.id, emoji);
        if (reactionMutationSeqRef.current[message.id] !== nextSequence) {
          return;
        }
        patchMessageReactions(
          message.id,
          Array.isArray(response?.reactions)
            ? response.reactions
            : optimisticReactions
        );
      } catch (err: any) {
        if (reactionMutationSeqRef.current[message.id] === nextSequence) {
          patchMessageReactions(message.id, previousReactions);
        }
        console.log("SET REACTION ERROR:", err?.response?.data || err.message);
      } finally {
        if (reactionMutationSeqRef.current[message.id] === nextSequence) {
          delete reactionMutationSeqRef.current[message.id];
        }
      }
    },
    [matchId, currentUserId, patchMessageReactions]
  );

  const loadMessages = useCallback(async (initial = false) => {
    if (!matchId) return false;
    try {
      if (initial) setLoading(true);
      if (isChatScreenActiveRef.current && isNearBottomRef.current) {
        markConversationRead(matchId);
      }
      const response = await getMessages(matchId, {
        limit: MESSAGE_HISTORY_PAGE_SIZE,
      });
      if (typeof response.other_user_typing === "boolean") {
        setOtherUserTyping(response.other_user_typing);
      }
      const incoming = sortChatMessagesChronologically(
        (response.results || []) as ChatMessage[]
      );

      if (response.olderCursor) {
        historyPaginationModeRef.current = "cursor";
        olderHistoryBacklogRef.current = [];
        visibleServerHistoryCountRef.current = initial
          ? incoming.length
          : Math.max(visibleServerHistoryCountRef.current, incoming.length);
        setOlderHistoryCursor(response.olderCursor);
        setHasOlderHistory(true);
        setMessages((prev) =>
          initial
            ? mergeServerMessagesWithLocal(incoming, prev)
            : mergeUniqueChatMessages(prev, incoming)
        );
      } else if (
        incoming.length > MESSAGE_HISTORY_PAGE_SIZE ||
        historyPaginationModeRef.current === "fallback"
      ) {
        historyPaginationModeRef.current = "fallback";
        const visibleCount = initial
          ? Math.min(incoming.length, MESSAGE_HISTORY_PAGE_SIZE)
          : Math.min(
              incoming.length,
              Math.max(
                visibleServerHistoryCountRef.current,
                MESSAGE_HISTORY_PAGE_SIZE
              )
            );
        const { backlog, visible } = splitMessagesForIncrementalHistory(
          incoming,
          visibleCount
        );

        olderHistoryBacklogRef.current = backlog;
        visibleServerHistoryCountRef.current = visibleCount;
        setOlderHistoryCursor(null);
        setHasOlderHistory(backlog.length > 0);
        setMessages((prev) => mergeServerMessagesWithLocal(visible, prev));
      } else {
        historyPaginationModeRef.current = "none";
        olderHistoryBacklogRef.current = [];
        visibleServerHistoryCountRef.current = incoming.length;
        setOlderHistoryCursor(null);
        setHasOlderHistory(false);
        setMessages((prev) => mergeServerMessagesWithLocal(incoming, prev));
      }

      if (authUserId && isChatScreenActiveRef.current && isNearBottomRef.current) {
        void refreshChatUnread(authUserId, "thread_messages_load");
      }
      return true;
    } catch (err: any) {
      console.log("LOAD MESSAGES ERROR:", err?.response?.data || err.message);
      return false;
    } finally {
      if (initial) setLoading(false);
    }
  }, [authUserId, markConversationRead, matchId, refreshChatUnread]);

  const loadOlderMessages = useCallback(async () => {
    if (
      !matchId ||
      isLoadingOlderHistoryRef.current ||
      !hasOlderHistoryRef.current
    ) {
      return;
    }

    const historyMode = historyPaginationModeRef.current;
    if (historyMode === "none") {
      setHasOlderHistory(false);
      return;
    }

    isLoadingOlderHistoryRef.current = true;
    setIsLoadingOlderHistory(true);

    try {
      if (historyMode === "fallback") {
        const backlog = olderHistoryBacklogRef.current;
        const nextOlderBatch = backlog.slice(-MESSAGE_HISTORY_PAGE_SIZE);

        if (!nextOlderBatch.length) {
          setHasOlderHistory(false);
          return;
        }

        pendingPrependAdjustmentRef.current = {
          previousContentHeight: messagesContentHeightRef.current,
          previousOffsetY: messagesScrollOffsetRef.current,
        };
        const existingIds = new Set(messagesRef.current.map((message) => message.id));
        const olderUniqueCount = nextOlderBatch.filter(
          (message) => !existingIds.has(message.id)
        ).length;
        olderHistoryBacklogRef.current = backlog.slice(
          0,
          Math.max(0, backlog.length - MESSAGE_HISTORY_PAGE_SIZE)
        );
        visibleServerHistoryCountRef.current += olderUniqueCount;
        setHasOlderHistory(olderHistoryBacklogRef.current.length > 0);
        setMessages((prev) => {
          const existingIds = new Set(prev.map((message) => message.id));
          const olderUnique = nextOlderBatch.filter(
            (message) => !existingIds.has(message.id)
          );

          if (!olderUnique.length) {
            pendingPrependAdjustmentRef.current = null;
            return prev;
          }

          return mergeUniqueChatMessages(olderUnique, prev);
        });
        return;
      }

      const olderCursor = olderHistoryCursorRef.current;
      if (historyMode === "cursor" && olderCursor) {
        const response = await getMessages(matchId, {
          limit: MESSAGE_HISTORY_PAGE_SIZE,
          cursor: olderCursor,
        });
        const incoming = sortChatMessagesChronologically(
          (response.results || []) as ChatMessage[]
        );

        if (!incoming.length) {
          setOlderHistoryCursor(response.olderCursor || null);
          setHasOlderHistory(Boolean(response.olderCursor));
          return;
        }

        pendingPrependAdjustmentRef.current = {
          previousContentHeight: messagesContentHeightRef.current,
          previousOffsetY: messagesScrollOffsetRef.current,
        };
        const existingIds = new Set(messagesRef.current.map((message) => message.id));
        const olderUniqueCount = incoming.filter(
          (message) => !existingIds.has(message.id)
        ).length;
        setOlderHistoryCursor(response.olderCursor || null);
        setHasOlderHistory(Boolean(response.olderCursor));
        visibleServerHistoryCountRef.current += olderUniqueCount;
        setMessages((prev) => {
          const existingIds = new Set(prev.map((message) => message.id));
          const olderUnique = incoming.filter(
            (message) => !existingIds.has(message.id)
          );

          if (!olderUnique.length) {
            pendingPrependAdjustmentRef.current = null;
            return prev;
          }

          return mergeUniqueChatMessages(olderUnique, prev);
        });
        return;
      }

      setHasOlderHistory(false);
    } catch (err: any) {
      pendingPrependAdjustmentRef.current = null;
      console.log(
        "LOAD OLDER MESSAGES ERROR:",
        err?.response?.data || err.message
      );
    } finally {
      isLoadingOlderHistoryRef.current = false;
      setIsLoadingOlderHistory(false);
    }
  }, [matchId]);

  const clearTypingStopTimeout = useCallback(() => {
    if (typingStopTimeoutRef.current) {
      clearTimeout(typingStopTimeoutRef.current);
      typingStopTimeoutRef.current = null;
    }
  }, []);

  const sendTypingSignal = useCallback(
    async (isTyping: boolean) => {
      if (!matchId) return;

      try {
        await setTypingStatus(matchId, isTyping);
      } catch (err: any) {
        if (__DEV__) {
          console.log("TYPING STATUS ERROR:", err?.response?.data || err.message);
        }
      }
    },
    [matchId]
  );

  const stopLocalTyping = useCallback(() => {
    clearTypingStopTimeout();
    if (!matchId) {
      return;
    }
    if (!isTypingLocalRef.current) {
      return;
    }

    isTypingLocalRef.current = false;
    void sendTypingSignal(false);
  }, [clearTypingStopTimeout, matchId, sendTypingSignal]);

  const syncConversationReadState = useCallback(
    (reason: string) => {
      if (!matchId || !isChatScreenActiveRef.current || !isNearBottomRef.current) {
        return;
      }

      clearChatUnread(matchId);
      const now = Date.now();
      if (now - lastReadSyncAtRef.current < READ_SYNC_THROTTLE_MS) {
        return;
      }

      lastReadSyncAtRef.current = now;
      void markMatchMessagesRead(matchId)
        .then(() => {
          if (authUserId) {
            void refreshChatUnread(authUserId, `thread_read:${reason}`);
          }
        })
        .catch((err: any) => {
          if (__DEV__) {
            console.log("MARK CHAT READ ERROR:", err?.response?.data || err.message);
          }
        });
    },
    [authUserId, clearChatUnread, matchId, refreshChatUnread]
  );

  const rows = useMemo(() => {
    const nextRows: ChatRow[] = [];
    const seen = new Set<string>();
    let hasInsertedNewMessagesDivider = false;

    for (const msg of messages) {
      if (!msg || !msg.id) continue;

      if (
        firstUnseenIncomingMessageId &&
        !hasInsertedNewMessagesDivider &&
        msg.id === firstUnseenIncomingMessageId
      ) {
        const sepId = `separator:new-messages:${msg.id}`;
        if (!seen.has(sepId)) {
          nextRows.push({ id: sepId, type: "separator", label: NEW_MESSAGES_DIVIDER_LABEL });
          seen.add(sepId);
        }
        hasInsertedNewMessagesDivider = true;
      }

      if (!seen.has(msg.id)) {
        nextRows.push({ id: msg.id, type: "message", message: msg });
        seen.add(msg.id);
      }
    }

    return nextRows;
  }, [firstUnseenIncomingMessageId, messages]);
  const messagePresentationById = useMemo(() => {
    const next = new Map<string, MessagePresentationMeta>();

    rows.forEach((row, index) => {
      const currentMessage = getChatRowMessage(row);
      if (!currentMessage) {
        return;
      }

      const previousMessage = getChatRowMessage(rows[index - 1]);
      const nextMessage = getChatRowMessage(rows[index + 1]);
      const groupedWithPrevious = canGroupChatMessages(currentMessage, previousMessage);
      const groupedWithNext = canGroupChatMessages(currentMessage, nextMessage);

      let groupPosition: MessageGroupPosition = "single";
      if (groupedWithPrevious && groupedWithNext) {
        groupPosition = "middle";
      } else if (groupedWithPrevious) {
        groupPosition = "end";
      } else if (groupedWithNext) {
        groupPosition = "start";
      }

      next.set(row.id, {
        groupPosition,
        showAvatar: !currentMessage.is_mine && !groupedWithNext,
      });
    });

    return next;
  }, [rows]);

  useEffect(() => {
    if (!firstUnseenIncomingMessageId) {
      return;
    }

    if (messages.some((message) => message.id === firstUnseenIncomingMessageId)) {
      return;
    }

    setFirstUnseenIncomingMessageId(null);
  }, [firstUnseenIncomingMessageId, messages]);

  const focusMessageById = useCallback((targetId: string) => {
    if (!targetId) return;
    setFocusedMessageId(targetId);
    if (highlightTimeoutRef.current) {
      clearTimeout(highlightTimeoutRef.current);
    }
    highlightTimeoutRef.current = setTimeout(() => {
      setFocusedMessageId((current) => (current === targetId ? null : current));
    }, 2400);
  }, []);

  useEffect(() => {
    const rawMessageId = Array.isArray(messageId) ? messageId[0] : messageId;
    const trimmed = (rawMessageId || "").trim();
    if (!trimmed) {
      pendingFocusMessageIdRef.current = null;
      focusAttemptRef.current = 0;
      return;
    }
    pendingFocusMessageIdRef.current = trimmed;
    focusAttemptRef.current = 0;
  }, [messageId, matchId]);

  const scrollToMessageIndex = useCallback((index: number) => {
    if (!listRef.current) return;
    try {
      listRef.current.scrollToIndex({
        index,
        animated: true,
        viewPosition: 0.55,
      });
    } catch {
      listRef.current.scrollToOffset({
        offset: Math.max(0, index * 72),
        animated: true,
      });
    }
  }, []);

  useEffect(() => {
    const targetId = pendingFocusMessageIdRef.current;
    if (!targetId) {
      return;
    }

    const targetIndex = rows.findIndex(
      (row) => row.type === "message" && row.id === targetId
    );
    if (targetIndex >= 0) {
      pendingFocusMessageIdRef.current = null;
      focusAttemptRef.current = 0;
      focusMessageById(targetId);
      const timer = setTimeout(() => {
        scrollToMessageIndex(targetIndex);
      }, 40);
      return () => clearTimeout(timer);
    }

    if (
      hasOlderHistoryRef.current &&
      !isLoadingOlderHistoryRef.current &&
      focusAttemptRef.current < 3
    ) {
      focusAttemptRef.current += 1;
      void loadOlderMessages();
    }
  }, [focusMessageById, loadOlderMessages, rows, scrollToMessageIndex]);

  useEffect(() => {
    if (!isChatScreenActive || !isNearBottomRef.current) {
      return;
    }

    if (firstUnseenIncomingMessageIdRef.current) {
      setFirstUnseenIncomingMessageId(null);
    }

    syncConversationReadState("thread_visible");
  }, [isChatScreenActive, syncConversationReadState]);

  useEffect(() => {
    if (!isAppActive || !isChatScreenActive || !matchId) {
      return;
    }

    void loadMessages(false);
    syncConversationReadState("app_active");
  }, [isAppActive, isChatScreenActive, loadMessages, matchId, syncConversationReadState]);

  useEffect(() => {
    return () => {
      if (highlightTimeoutRef.current) {
        clearTimeout(highlightTimeoutRef.current);
      }
    };
  }, []);

  const normalizedSearch = useMemo(() => searchQuery.trim().toLowerCase(), [searchQuery]);
  const messageEntryValuesRef = useRef(new Map<string, Animated.Value>());
  const animatedMessageIdsRef = useRef(new Set<string>());
  const hasPrimedMessageAnimationsRef = useRef(false);

  const getMessageEntryValue = useCallback((messageId: string) => {
    const existing = messageEntryValuesRef.current.get(messageId);
    if (existing) {
      return existing;
    }

    const next = new Animated.Value(1);
    messageEntryValuesRef.current.set(messageId, next);
    return next;
  }, []);

  useEffect(() => {
    const shouldAnimate = hasPrimedMessageAnimationsRef.current;

    rows.forEach((row) => {
      if (row.type !== "message" || animatedMessageIdsRef.current.has(row.id)) {
        return;
      }

      const progress = getMessageEntryValue(row.id);
      animatedMessageIdsRef.current.add(row.id);

      if (!shouldAnimate) {
        progress.setValue(1);
        return;
      }

      progress.setValue(0);
      Animated.parallel([
        Animated.timing(progress, {
          toValue: 1,
          duration: 240,
          useNativeDriver: true,
        }),
      ]).start();
    });

    if (!hasPrimedMessageAnimationsRef.current && rows.length > 0) {
      hasPrimedMessageAnimationsRef.current = true;
    }
  }, [getMessageEntryValue, rows]);

  const showFeedbackNotice = useCallback(
    (title: string, message: string, tone: FeedbackNoticeTone = "info") => {
      if (feedbackNoticeTimerRef.current) {
        clearTimeout(feedbackNoticeTimerRef.current);
      }

      setFeedbackNotice({ title, message, tone });
      feedbackNoticeTimerRef.current = setTimeout(() => {
        setFeedbackNotice(null);
        feedbackNoticeTimerRef.current = null;
      }, 2600);
    },
    []
  );

  const promptPremiumForChatTool = useCallback(
    (
      toolName: string,
      overrides: Omit<PremiumUpsellRequest, "toolName"> = {}
    ) => {
      setChatRestrictionModalContent(null);
      setPremiumUpsellState({
        toolName,
        ...overrides,
      });
    },
    []
  );

  const openChatRestrictionModal = useCallback((content: ChatRestrictionModalContent) => {
    setPremiumUpsellState(null);
    setChatRestrictionModalContent(content);
  }, []);

  const promptPremiumFromError = useCallback(
    (
      err: any,
      options: {
        toolName: string;
        triggerSource?: "chat_restriction" | "chat_tools";
        fallbackTitle?: string;
        fallbackSubtitle: string;
      }
    ) => {
      if (!isUpgradeRequiredChatError(err)) return false;

      const payload = getChatRestrictionErrorPayload(err);
      promptPremiumForChatTool(options.toolName, {
        title:
          options.fallbackTitle ||
          (options.toolName === "Unlimited chat"
            ? "Unlock unlimited chat"
            : `Unlock ${options.toolName}`),
        subtitle: payload.detail || options.fallbackSubtitle,
        ctaLabel: payload.primaryCta || "Upgrade to Premium",
        triggerSource: options.triggerSource || "chat_restriction",
      });
      return true;
    },
    [promptPremiumForChatTool]
  );

  const getSwipeValue = useCallback((messageId: string) => {
    if (!messageSwipeRef.current[messageId]) {
      messageSwipeRef.current[messageId] = new Animated.Value(0);
    }
    return messageSwipeRef.current[messageId];
  }, []);

  const stopPlayback = useCallback(async () => {
    try {
      if (playbackSubscriptionRef.current) {
        playbackSubscriptionRef.current.remove();
        playbackSubscriptionRef.current = null;
      }
      if (soundRef.current) {
        soundRef.current.pause();
        soundRef.current.remove();
      }
    } finally {
      soundRef.current = null;
      playingMessageIdRef.current = null;
      setPlayingMessageId(null);
      setPlaybackPositionMs(0);
    }
  }, []);

  const handleClearConversation = useCallback(async () => {
    setShowClearConversationConfirm(false);
    await stopPlayback().catch(() => null);
    messagesRef.current = [];
    setMessages([]);
    setPendingReply(null);
    setFocusedMessageId(null);
    setMessageOptionsTarget(null);
    setSearchQuery("");
    setShowSearch(false);
    setShowJumpToLatest(false);
    isNearBottomRef.current = true;
    showJumpToLatestRef.current = false;
    showFeedbackNotice("Chat cleared", "Messages were cleared locally until the thread syncs again.", "info");
  }, [showFeedbackNotice, stopPlayback]);

  const openCallScreen = useCallback(
    (callType: CallType, callId: string, direction: "incoming" | "outgoing", autoAnswer = false) => {
      const now = Date.now();
      if (
        lastOpenedCallRef.current?.callId === callId &&
        now - lastOpenedCallRef.current.openedAt < CALL_SCREEN_DEDUPE_WINDOW_MS
      ) {
        return;
      }

      lastOpenedCallRef.current = {
        callId,
        openedAt: now,
      };
      router.push({
        pathname: `/chat/call/${matchId}` as any,
        params: {
          callType,
          callId,
          direction,
          autoAnswer: autoAnswer ? "1" : "0",
          name: otherName,
          photo: otherPhoto,
        },
      });
    },
    [matchId, otherName, otherPhoto]
  );

  const notifyLocalMissedCall = useCallback(
    async (message: ChatMessage) => {
      if (Platform.OS === "web") return;
      if (!isAppActive) return;
      if (message.is_mine) return;
      if ((message.call_status || "") !== "missed") return;

      const dedupeKey = `${message.call_id || message.id}`;
      const now = Date.now();
      const lastShownAt = missedCallNotificationRef.current[dedupeKey] || 0;
      if (now - lastShownAt < 30_000) {
        return;
      }
      missedCallNotificationRef.current[dedupeKey] = now;

      const timeText = formatMessageTime(message.created_at) || new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });

      try {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: `Missed call from ${otherName || "CampusMatch user"} - ${timeText}`,
            body: "Tap to open chat",
            data: {
              type: "missed_call_local",
              match_id: String(matchId || ""),
              call_id: String(message.call_id || message.id),
              call_type: String(message.call_type || "voice"),
            },
          },
          trigger: null,
        });
      } catch {
        // Ignore local notification scheduling errors.
      }
    },
    [isAppActive, matchId, otherName]
  );

  const handleSocketEvent = useCallback((rawData: string) => {
    try {
      const data = JSON.parse(rawData);
      const eventType = String(data.type || "");
      const currentUserIdValue = String(currentUserId || "");

      const isOwnIncomingMessage = (message: ChatMessage) =>
        message.is_mine === true ||
        (!!currentUserIdValue &&
          String(message.sender_id || "") === currentUserIdValue);

      const patchIncomingMessage = (incomingMessage: ChatMessage) => {
        const normalizedIncoming = isOwnIncomingMessage(incomingMessage)
          ? {
              ...incomingMessage,
              is_mine: true,
            }
          : incomingMessage;
        const isExistingIncoming = messagesRef.current.some(
          (message) => message.id === normalizedIncoming.id
        );

        setMessages((prev) => {
          const optimisticIndex =
            normalizedIncoming.is_mine && normalizedIncoming.message_type === "text"
              ? prev.findIndex((message) => {
                  if (
                    message.local_status !== "sending" ||
                    !message.is_mine
                  ) {
                    return false;
                  }

                  if (
                    message.message_type !== normalizedIncoming.message_type ||
                    String(message.content || "") !==
                      String(normalizedIncoming.content || "") ||
                    String(message.sender_id || "") !==
                      String(normalizedIncoming.sender_id || "")
                  ) {
                    return false;
                  }

                  return true;
                })
              : -1;

          if (optimisticIndex !== -1) {
            const next = [...prev];
            next[optimisticIndex] = {
              ...normalizedIncoming,
              is_mine: true,
            };
            return next;
          }

          if (prev.some((message) => message.id === normalizedIncoming.id)) {
            return prev;
          }

          return [...prev, normalizedIncoming];
        });

        if (!normalizedIncoming.is_mine) {
          if (!isNearBottomRef.current && !isExistingIncoming) {
            setFirstUnseenIncomingMessageId((currentId) => currentId || normalizedIncoming.id);
          }

          if (isChatScreenActiveRef.current && isNearBottomRef.current) {
            syncConversationReadState("socket_incoming_message");
          } else if (
            isChatScreenActiveRef.current &&
            !isExistingIncoming &&
            matchId
          ) {
            incrementChatUnread(String(matchId));
          }
        }
      };

      const patchMessagesByIds = ({
        messageIds,
        isRead,
        fallbackReadAt,
        readAt,
        deliveredAt,
      }: {
        messageIds: unknown[];
        isRead?: boolean;
        fallbackReadAt?: string | null;
        readAt?: string | null;
        deliveredAt?: string | null;
      }) => {
        if (!messageIds.length) return;

        const targetIds = new Set(messageIds.map((id) => String(id)));
        setMessages((prev) => {
          let changed = false;
          const next = prev.map((message) => {
            if (!targetIds.has(message.id)) {
              return message;
            }

            const nextIsRead = isRead ? true : message.is_read;
            const nextReadAt = isRead
              ? readAt !== undefined
                ? readAt
                : message.read_at || fallbackReadAt || new Date().toISOString()
              : message.read_at;
            const nextDeliveredAt =
              deliveredAt !== undefined ? deliveredAt : message.delivered_at;

            if (
              nextIsRead === message.is_read &&
              nextReadAt === message.read_at &&
              nextDeliveredAt === message.delivered_at
            ) {
              return message;
            }

            changed = true;
            return {
              ...message,
              is_read: nextIsRead,
              read_at: nextReadAt,
              delivered_at: nextDeliveredAt,
            };
          });

          return changed ? next : prev;
        });
      };

      // --- YOUR PATCH: handle message_deleted ---
      if (data.type === "message_deleted" && data.message_id) {
        const targetId = String(data.message_id);

        setMessages((prev) => {
          let changed = false;
          const next = prev.map((msg) => {
            if (msg.id !== targetId || msg.deleted_for_everyone) {
              return msg;
            }
            changed = true;
            return {
              ...msg,
              deleted_for_everyone: true,
              content: "",
              reactions: [],
              file_url: undefined,
              file_name: undefined,
              file_size: undefined,
              audio_duration: undefined,
            };
          });
          return changed ? next : prev;
        });
        return;
      }
      // --- END PATCH ---

      if (
        (eventType === "chat.message" || eventType === "new_message") &&
        data.message
      ) {
        const incomingMessage = data.message as ChatMessage;
        patchIncomingMessage(incomingMessage);
        if (
          (incomingMessage.message_type === "call" || incomingMessage.message_type === "call_log") &&
          incomingMessage.call_status === "missed"
        ) {
          void notifyLocalMissedCall(incomingMessage);
        }
        return;
      }

      if (eventType === "chat.typing" || eventType === "typing") {
        const typingUserId = String(data.user_id || "");
        if (typingUserId && currentUserId && typingUserId === currentUserId) {
          return;
        }

        const isTyping = !!data.is_typing;

        if (typingResetTimerRef.current) {
          clearTimeout(typingResetTimerRef.current);
          typingResetTimerRef.current = null;
        }

        if (!isTyping) {
          setOtherUserTyping(false);
          return;
        }

        setOtherUserTyping(true);
        typingResetTimerRef.current = setTimeout(() => {
          setOtherUserTyping(false);
          typingResetTimerRef.current = null;
        }, OTHER_USER_TYPING_EXPIRY_MS);
        return;
      }

      if (
        (eventType === "chat.reaction" || eventType === "reaction") &&
        data.message_id
      ) {
        const targetId = String(data.message_id);
        if (reactionMutationSeqRef.current[targetId]) {
          return;
        }
        const reactions = Array.isArray(data.reactions) ? data.reactions : [];
        patchMessageReactions(targetId, reactions);
        return;
      }

      if (
        eventType === "chat.read" ||
        eventType === "read_receipt" ||
        eventType === "message_read"
      ) {
        const messageIds = Array.isArray(data.message_ids)
          ? data.message_ids
          : data.message_id != null
            ? [data.message_id]
            : [];

        patchMessagesByIds({
          messageIds,
          isRead: true,
          fallbackReadAt: new Date().toISOString(),
          readAt: Object.prototype.hasOwnProperty.call(data, "read_at")
            ? data.read_at ?? null
            : undefined,
          deliveredAt: Object.prototype.hasOwnProperty.call(data, "delivered_at")
            ? data.delivered_at ?? null
            : undefined,
        });
        if (matchId && isChatScreenActiveRef.current && isNearBottomRef.current) {
          clearChatUnread(String(matchId));
        }
        return;
      }

      if (eventType === "message_delivered" && Array.isArray(data.message_ids)) {
        patchMessagesByIds({
          messageIds: data.message_ids,
          deliveredAt: Object.prototype.hasOwnProperty.call(data, "delivered_at")
            ? data.delivered_at ?? null
            : new Date().toISOString(),
        });
        return;
      }

      if (data.type === "presence_online" || data.type === "presence_offline" || data.type === "last_seen_updated") {
        const userId = String(data.user_id || "");
        if (!userId) return;

        setSwitchChats((prev) => {
          let changed = false;
          const next = prev.map((chat) => {
            if (String(chat.other_user_profile?.user_id || "") !== userId) {
              return chat;
            }

            const profile = chat.other_user_profile;
            if (!profile) return chat;

            const isOnline = data.type === "presence_online";
            const lastSeenVisible =
              typeof data.last_seen_visible === "boolean"
                ? data.last_seen_visible
                : profile.last_seen_visible !== false;
            const nextLastSeen =
              !lastSeenVisible
                ? null
                : data.type === "presence_offline" || data.type === "last_seen_updated"
                  ? data.last_seen_at || profile.last_seen_at || profile.last_active_at || null
                  : profile.last_seen_at || profile.last_active_at || null;
            const nextLastSeenStatus = isOnline
              ? "Online"
              : lastSeenVisible
                ? formatLastSeenLabel(nextLastSeen)
                : null;
            const nextLastActiveStatus = isOnline
              ? "Online"
              : lastSeenVisible
                ? formatLastSeenLabel(nextLastSeen)
                : null;
            if (
              profile.is_online === isOnline &&
              profile.last_seen_at === nextLastSeen &&
              profile.last_seen_status === nextLastSeenStatus &&
              profile.last_active_status === nextLastActiveStatus &&
              profile.last_seen_visible === lastSeenVisible
            ) {
              return chat;
            }
            changed = true;

            return {
              ...chat,
              other_user_profile: {
                ...profile,
                is_online: isOnline,
                presence_state: isOnline ? ("online" as const) : ("offline" as const),
                last_seen_at: nextLastSeen,
                last_seen_visible: lastSeenVisible,
                last_active_at: lastSeenVisible ? nextLastSeen : null,
                last_seen_status: nextLastSeenStatus,
                last_active_status: nextLastActiveStatus,
              },
            };
          });
          return changed ? next : prev;
        });
        return;
      }

      if (data.type === "call") {
        const action = String(data.action || "").toLowerCase();
        const callType = String(data.call_type || "").toLowerCase() as CallType;
        const callId = String(data.call_id || "");
        const callerId = String(data.user_id || "");
        const otherUserId = otherUserIdRef.current;

        if (!callId || (callType !== "voice" && callType !== "video")) {
          return;
        }

        if (action === "invite") {
          if (!otherUserId || callerId !== String(otherUserId)) {
            return;
          }
          openCallScreen(callType, callId, "incoming");
          return;
        }

        return;
      }
    } catch {
      // Ignore malformed socket payloads.
    }
  }, [
    clearChatUnread,
    currentUserId,
    incrementChatUnread,
    matchId,
    notifyLocalMissedCall,
    openCallScreen,
    patchMessageReactions,
    syncConversationReadState,
  ]);

  useEffect(() => {
    if (matchId) {
      loadMessages(true);

      return () => {
        if (typingResetTimerRef.current) {
          clearTimeout(typingResetTimerRef.current);
          typingResetTimerRef.current = null;
        }
        stopLocalTyping();
      };
    }
  }, [loadMessages, matchId, stopLocalTyping]);

  useEffect(() => {
    if (!isScreenFocused) {
      stopLocalTyping();
    }
  }, [isScreenFocused, stopLocalTyping]);

  useEffect(() => {
    if (!isAppActive) {
      stopLocalTyping();
    }
  }, [isAppActive, stopLocalTyping]);

  useEffect(() => {
    return () => {
      if (typingResetTimerRef.current) {
        clearTimeout(typingResetTimerRef.current);
        typingResetTimerRef.current = null;
      }
      stopLocalTyping();
    };
  }, [stopLocalTyping]);

  useEffect(() => {
    if (!matchId || !accessToken || !isChatScreenActive) return;

    let isUnmounting = false;

    const clearReconnectTimer = () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };

    const scheduleReconnect = () => {
      if (isUnmounting || reconnectTimerRef.current) {
        return;
      }

      const attempt = reconnectAttemptRef.current + 1;
      reconnectAttemptRef.current = attempt;
      const delay = Math.min(1000 * Math.pow(2, attempt - 1), WS_RECONNECT_MAX_DELAY_MS);

      reconnectTimerRef.current = setTimeout(() => {
        reconnectTimerRef.current = null;
        connectSocket();
      }, delay);
    };

    const connectSocket = () => {
      if (isUnmounting) return;

      const existing = wsRef.current;
      if (
        existing &&
        (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }

      const socket = createAuthenticatedWebSocket(
        getChatWebSocketUrl(String(matchId)),
        accessToken
      );
      wsRef.current = socket;

      socket.onopen = () => {
        if (isUnmounting) return;
        reconnectAttemptRef.current = 0;
        setWsConnected(true);

        if (presencePingTimerRef.current) {
          clearInterval(presencePingTimerRef.current);
        }
        presencePingTimerRef.current = setInterval(() => {
          if (socket.readyState !== WebSocket.OPEN) return;
          socket.send(JSON.stringify({ type: "presence_ping" }));
        }, PRESENCE_PING_INTERVAL_MS);
      };

      socket.onmessage = (event) => {
        if (wsRef.current !== socket) {
          return;
        }

        if (typeof event.data === "string") {
          handleSocketEvent(event.data);
        }
      };

      socket.onerror = () => {
        if (wsRef.current !== socket) {
          return;
        }

        socket.close();
      };

      socket.onclose = () => {
        if (wsRef.current !== socket) {
          return;
        }

        wsRef.current = null;
        if (presencePingTimerRef.current) {
          clearInterval(presencePingTimerRef.current);
          presencePingTimerRef.current = null;
        }
        setWsConnected(false);
        scheduleReconnect();
      };
    };

    connectSocket();

    return () => {
      isUnmounting = true;
      clearReconnectTimer();
      reconnectAttemptRef.current = 0;
      setWsConnected(false);

      const socket = wsRef.current;
      wsRef.current = null;
      if (presencePingTimerRef.current) {
        clearInterval(presencePingTimerRef.current);
        presencePingTimerRef.current = null;
      }
      if (
        socket &&
        (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)
      ) {
        socket.close();
      }
    };
  }, [accessToken, handleSocketEvent, isChatScreenActive, matchId]);

  useEffect(() => {
    if (!matchId || wsConnected || !isChatScreenActive) return;

    const interval = setInterval(() => {
      loadMessages(false);
    }, 10000);

    return () => {
      clearInterval(interval);
    };
  }, [isChatScreenActive, loadMessages, matchId, wsConnected]);

  useEffect(() => {
    if (keyboardVisible) {
      // Keyboard and custom emoji panel are mutually exclusive to prevent overlap.
      setShowEmojiPicker(false);
    }
  }, [keyboardVisible]);

  useEffect(() => {
    if ((voiceState !== "idle" || isRecorderTrayVisible) && showEmojiPicker) {
      setShowEmojiPicker(false);
    }
  }, [isRecorderTrayVisible, showEmojiPicker, voiceState]);

  const clearVoicePrepareTimeout = useCallback(() => {
    if (voicePrepareTimeoutRef.current) {
      clearTimeout(voicePrepareTimeoutRef.current);
      voicePrepareTimeoutRef.current = null;
    }
  }, []);

  const deleteCachedAudioFile = useCallback(async (uri?: string | null) => {
    if (!uri) return;

    try {
      const file = new File(uri);
      if (file.exists) {
        file.delete();
      }
    } catch (err: any) {
      logVoiceNoteEvent("temp audio cleanup failed", {
        uri,
        error: err?.message || String(err),
      });
    }
  }, []);

  const resetVoiceTray = useCallback(
    async ({
      clearDraft = false,
      stopRecorder = false,
      stopDraftPlayback = false,
      deleteStoppedRecording = false,
    }: {
      clearDraft?: boolean;
      stopRecorder?: boolean;
      stopDraftPlayback?: boolean;
      deleteStoppedRecording?: boolean;
    } = {}) => {
      voicePrepareSessionRef.current += 1;
      clearVoicePrepareTimeout();
      if (stopRecorder && (recorderState.isRecording || voiceRecordingStartedAtRef.current)) {
        const uriBeforeStop = recorder.uri;
        await recorder.stop().catch(() => {});
        if (deleteStoppedRecording) {
          await deleteCachedAudioFile(recorder.uri || uriBeforeStop);
        }
      }
      if (
        stopDraftPlayback &&
        voiceDraft &&
        playingMessageId === getVoiceDraftPlaybackId(voiceDraft.id)
      ) {
        await stopPlayback().catch(() => {});
      }
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => {});

      voiceRecordingStartedAtRef.current = null;
      voiceReleaseAfterStartRef.current = false;
      voiceCancelAfterStartRef.current = false;
      voiceRecordBusyRef.current = false;
      setIsRecorderPreparing(false);
      setIsRecorderTrayVisible(false);
      setVoiceState("idle");
      setPlaybackPositionMs(0);
      if (clearDraft) {
        setVoiceDraft(null);
      }
    },
    [
      clearVoicePrepareTimeout,
      deleteCachedAudioFile,
      playingMessageId,
      recorder,
      recorderState.isRecording,
      stopPlayback,
      voiceDraft,
    ]
  );

  useEffect(() => {
    Animated.timing(emojiPanelAnim, {
      toValue: isEmojiPanelActive ? 1 : 0,
      duration: isEmojiPanelActive ? 240 : 180,
      useNativeDriver: false,
    }).start();
  }, [emojiPanelAnim, isEmojiPanelActive]);

  useEffect(() => {
    return () => {
      stopPlayback();
    };
  }, [stopPlayback]);

  useEffect(() => {
    const retryingIds = inFlightMediaRetryIdsRef.current;
    return () => {
      voicePrepareSessionRef.current += 1;
      clearVoicePrepareTimeout();
      voiceSendLockRef.current = false;
      retryingIds.clear();
      voiceRecordingStartedAtRef.current = null;
      voiceReleaseAfterStartRef.current = false;
      voiceCancelAfterStartRef.current = false;
      voiceRecordBusyRef.current = false;
      setIsRecorderPreparing(false);
      setIsRecorderTrayVisible(false);
      setVoiceState("idle");
      setVoiceDraft(null);
      setPlaybackPositionMs(0);
      if (recorderState.isRecording) {
        recorder.stop().catch(() => {});
      }
      setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => {});
    };
  }, [clearVoicePrepareTimeout, recorder, recorderState.isRecording]);

  useEffect(() => {
    return () => {
      if (feedbackNoticeTimerRef.current) {
        clearTimeout(feedbackNoticeTimerRef.current);
        feedbackNoticeTimerRef.current = null;
      }
      if (deleteRepeatTimeoutRef.current) {
        clearTimeout(deleteRepeatTimeoutRef.current);
        deleteRepeatTimeoutRef.current = null;
      }
      if (deleteRepeatIntervalRef.current) {
        clearInterval(deleteRepeatIntervalRef.current);
        deleteRepeatIntervalRef.current = null;
      }
    };
  }, []);

  const loadSwitchChats = useCallback(async () => {
    try {
      const response = await getMatches();
      const incoming = normalizeMatchesResponse(response).results;
      const sorted = [...incoming].sort((a: Match, b: Match) => {
        const aTime = new Date(a.last_message_time || a.created_at).getTime();
        const bTime = new Date(b.last_message_time || b.created_at).getTime();
        return bTime - aTime;
      });

      const currentThreadId = String(matchId || "");
      const topSwitchChats = sorted.slice(0, 12);

      if (
        currentThreadId &&
        !topSwitchChats.some((chat) => String(chat.id) === currentThreadId)
      ) {
        const currentThreadMatch = sorted.find(
          (chat) => String(chat.id) === currentThreadId
        );

        if (currentThreadMatch) {
          topSwitchChats.unshift(currentThreadMatch);
          if (topSwitchChats.length > 12) {
            topSwitchChats.pop();
          }
        }
      }

      setSwitchChats(topSwitchChats);
    } catch (err: any) {
      console.log("LOAD SWITCH CHATS ERROR:", err?.response?.data || err.message);
    }
  }, [matchId]);

  useEffect(() => {
    if (!matchId || !isChatScreenActive) {
      return;
    }

    let cancelled = false;
    const task = InteractionManager.runAfterInteractions(() => {
      if (!cancelled) {
        void loadSwitchChats();
      }
    });

    return () => {
      cancelled = true;
      task.cancel();
    };
  }, [isChatScreenActive, loadSwitchChats, matchId]);

  useEffect(() => {
    const loadPremiumStatus = async () => {
      try {
        const me = await getMe();
        const hasActivePremium = Boolean(
          me.is_premium &&
            me.subscription_ends_at &&
            new Date(me.subscription_ends_at).getTime() > Date.now()
        );
        setIsPremium(hasActivePremium);
        setIsVerified(!!me.is_verified);
      } catch {
        setIsPremium(false);
        setIsVerified(false);
      }
    };

    let cancelled = false;
    const task = InteractionManager.runAfterInteractions(() => {
      if (!cancelled) {
        void loadPremiumStatus();
      }
    });

    return () => {
      cancelled = true;
      task.cancel();
    };
  }, []);

  const currentMatchId = String(matchId || "");
  const archivedMatchIds = inboxPreferences.archivedMatchIds || EMPTY_INBOX_PREFERENCES.archivedMatchIds;
  const mutedMatchIds = inboxPreferences.mutedMatchIds || EMPTY_INBOX_PREFERENCES.mutedMatchIds;
  const markedUnreadMatchIds =
    inboxPreferences.markedUnreadMatchIds || EMPTY_INBOX_PREFERENCES.markedUnreadMatchIds;
  const isConversationArchived = currentMatchId ? !!archivedMatchIds[currentMatchId] : false;
  const isConversationMuted = currentMatchId ? !!mutedMatchIds[currentMatchId] : false;
  const isConversationMarkedUnread = currentMatchId
    ? !!markedUnreadMatchIds[currentMatchId]
    : false;

  const currentMatch = useMemo(
    () => switchChats.find((item) => item.id === currentMatchId) || null,
    [switchChats, currentMatchId]
  );
  const headerProfile = currentMatch?.other_user_profile;
  const displayOtherName = headerProfile?.full_name || otherName;
  const displayOtherCampus = headerProfile?.campus || otherCampus;
  const displayOtherPhoto = headerProfile?.primary_photo || otherPhoto;
  // Avoid false pre-blocks before the current thread metadata finishes loading.
  const isCurrentChatMatched = currentMatch ? !!currentMatch.is_active : true;
  const otherUserVerified = currentMatch ? !!headerProfile?.is_verified : true;

  const composerRestrictionContent = useMemo(
    () =>
      mapChatRestrictionContextToModalContent({
        isPremium,
        isVerified,
        isMatched: isCurrentChatMatched,
        otherUserVerified,
      }),
    [isCurrentChatMatched, isPremium, isVerified, otherUserVerified]
  );

  const composerRestrictionHint = useMemo(
    () => getComposerRestrictionHint(composerRestrictionContent),
    [composerRestrictionContent]
  );

  const closeProfileActions = useCallback(() => {
    Animated.parallel([
      Animated.timing(profileActionBackdropOpacity, {
        toValue: 0,
        duration: 170,
        useNativeDriver: true,
      }),
      Animated.timing(profileActionOpacity, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
      Animated.timing(profileActionTranslateY, {
        toValue: 12,
        duration: 160,
        useNativeDriver: true,
      }),
      Animated.timing(profileActionScale, {
        toValue: 0.97,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setShowProfileActions(false);
    });
  }, [profileActionBackdropOpacity, profileActionOpacity, profileActionScale, profileActionTranslateY]);

  useEffect(() => {
    if (!showProfileActions) return;

    profileActionBackdropOpacity.setValue(0);
    profileActionOpacity.setValue(0);
    profileActionTranslateY.setValue(14);
    profileActionScale.setValue(0.95);

    Animated.parallel([
      Animated.timing(profileActionBackdropOpacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.timing(profileActionOpacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.spring(profileActionTranslateY, {
        toValue: 0,
        damping: 16,
        stiffness: 240,
        mass: 0.92,
        useNativeDriver: true,
      }),
      Animated.spring(profileActionScale, {
        toValue: 1,
        damping: 17,
        stiffness: 240,
        mass: 0.9,
        useNativeDriver: true,
      }),
    ]).start();
  }, [
    profileActionBackdropOpacity,
    profileActionOpacity,
    profileActionScale,
    profileActionTranslateY,
    showProfileActions,
  ]);

  useEffect(() => {
    otherUserIdRef.current = headerProfile?.user_id || null;
  }, [headerProfile?.user_id]);

  const otherPresenceLabel = useMemo(() => {
    return resolvePresenceLabel(headerProfile || undefined);
  }, [headerProfile]);

  const openLatestStatus = useCallback(async () => {
    if (!headerProfile?.user_id) {
      showFeedbackNotice("Status unavailable", "Profile details are not loaded yet.", "error");
      return false;
    }

    try {
      const response = await getActiveStories();
      const allStories: Story[] = response.results || response || [];
      const latest = allStories
        .filter((story) => String(story.author_id) === String(headerProfile.user_id))
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];

      if (!latest) {
        showFeedbackNotice("No status", `${displayOtherName} has no active status right now.`, "info");
        return false;
      }

      router.push(`/stories/${latest.id}` as any);
      return true;
    } catch {
      showFeedbackNotice("Status error", "Could not load status right now.", "error");
      return false;
    }
  }, [displayOtherName, headerProfile?.user_id, showFeedbackNotice]);

  const openProfileOrStatus = useCallback(() => {
    if (!headerProfile?.user_id) {
      showFeedbackNotice("Profile unavailable", "Profile details are not loaded yet.", "error");
      return;
    }
    setShowProfileActions(true);
  }, [headerProfile?.user_id, showFeedbackNotice]);

  const returnToInbox = useCallback(() => {
    router.replace("/(tabs)/chat" as any);
  }, []);

  const openConversationMenu = useCallback(() => {
    if (!currentMatchId) {
      showFeedbackNotice("Chat unavailable", "Conversation options are not ready yet.", "error");
      return;
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => null);
    setShowConversationMenu(true);
  }, [currentMatchId, showFeedbackNotice]);

  const closeConversationMenu = useCallback(() => {
    setShowConversationMenu(false);
  }, []);

  const closeReportReasonMenu = useCallback(() => {
    if (submittingReportReason) {
      return;
    }
    setShowReportReasonMenu(false);
  }, [submittingReportReason]);

  const closeReportDetailsModal = useCallback(() => {
    if (submittingReportReason) {
      return;
    }
    setShowReportDetailsModal(false);
    setPendingReportReason(null);
    setReportDetailsInput("");
  }, [submittingReportReason]);

  const handleToggleConversationMute = useCallback(() => {
    if (!authUserId || !currentMatchId) {
      return;
    }

    if (isConversationMuted) {
      unmuteMatch(authUserId, currentMatchId);
      showFeedbackNotice("Notifications on", "You will receive alerts for this chat again.", "success");
      return;
    }

    muteMatch(authUserId, currentMatchId);
    showFeedbackNotice("Chat muted", "Notifications are now muted for this conversation.", "info");
  }, [
    authUserId,
    currentMatchId,
    isConversationMuted,
    muteMatch,
    showFeedbackNotice,
    unmuteMatch,
  ]);

  const handleToggleConversationArchive = useCallback(() => {
    if (!authUserId || !currentMatchId) {
      return;
    }

    if (isConversationArchived) {
      unarchiveMatch(authUserId, currentMatchId);
      showFeedbackNotice("Chat restored", "This conversation is back in your inbox.", "success");
      return;
    }

    archiveMatch(authUserId, currentMatchId);
    returnToInbox();
  }, [
    archiveMatch,
    authUserId,
    currentMatchId,
    isConversationArchived,
    returnToInbox,
    showFeedbackNotice,
    unarchiveMatch,
  ]);

  const handleToggleConversationUnread = useCallback(() => {
    if (!authUserId || !currentMatchId) {
      return;
    }

    if (isConversationMarkedUnread) {
      markMatchRead(authUserId, currentMatchId);
      showFeedbackNotice("Marked as read", "This chat is no longer highlighted in your inbox.", "success");
      return;
    }

    markMatchUnread(authUserId, currentMatchId);
    returnToInbox();
  }, [
    authUserId,
    currentMatchId,
    isConversationMarkedUnread,
    markMatchRead,
    markMatchUnread,
    returnToInbox,
    showFeedbackNotice,
  ]);

  const handleDeleteConversation = useCallback(() => {
    if (!authUserId || !currentMatchId) {
      setShowDeleteConversationConfirm(false);
      return;
    }

    deleteMatch(authUserId, currentMatchId);
    setShowDeleteConversationConfirm(false);
    returnToInbox();
  }, [authUserId, currentMatchId, deleteMatch, returnToInbox]);

  const handleBlockUserFromMenu = useCallback(() => {
    setShowConversationMenu(false);
    router.push({
      pathname: "/settings/privacy-controls" as any,
      params: {
        prefillUsername: headerProfile?.display_handle
          ? formatHandle(headerProfile.display_handle, headerProfile.username)
          : headerProfile?.username
          ? `@${headerProfile.username}`
          : headerProfile?.user_id || "",
        prefillLabel: displayOtherName,
        autoFocusBlock: "1",
      },
    });
  }, [displayOtherName, headerProfile?.display_handle, headerProfile?.user_id, headerProfile?.username]);

  const handleOpenReportReasonMenu = useCallback(() => {
    setShowReportReasonMenu(true);
  }, []);

  const submitReportReason = useCallback(
    async (reason: ReportReason, details?: string) => {
      if (!headerProfile?.user_id) {
        showFeedbackNotice("Report unavailable", "We could not resolve this user right now.", "error");
        return;
      }

      try {
        setSubmittingReportReason(reason);
        const response = await reportUser(headerProfile.user_id, {
          reason,
          details: details?.trim() || undefined,
        });
        showFeedbackNotice(
          response.message ? "Report noted" : "Report submitted",
          response.message || "Thanks. Our team will review this report.",
          "success"
        );
      } catch (err: any) {
        const detail =
          err?.response?.data?.detail ||
          err?.response?.data?.message ||
          "Please try again in a moment.";
        showFeedbackNotice("Couldn't send report", String(detail), "error");
      } finally {
        setSubmittingReportReason(null);
        setShowReportReasonMenu(false);
        setShowReportDetailsModal(false);
        setPendingReportReason(null);
        setReportDetailsInput("");
      }
    },
    [headerProfile?.user_id, showFeedbackNotice]
  );

  const handleSubmitReportReason = useCallback(
    async (reason: ReportReason) => {
      if (reason === "other") {
        setPendingReportReason(reason);
        setShowReportDetailsModal(true);
        return;
      }

      await submitReportReason(reason);
    },
    [submitReportReason]
  );

  const handleSubmitReportDetails = useCallback(async () => {
    if (!pendingReportReason) {
      return;
    }

    await submitReportReason(pendingReportReason, reportDetailsInput);
  }, [pendingReportReason, reportDetailsInput, submitReportReason]);

  const conversationMenuOptions = useMemo<ActionSheetOption[]>(() => {
    if (!currentMatchId || !authUserId) {
      return [
        {
          label: "Cancel",
          role: "cancel",
          onPress: () => {},
        },
      ];
    }

    return [
      {
        label: isConversationMuted ? "Unmute chat" : "Mute chat",
        icon: isConversationMuted ? "notifications-active" : "notifications-off",
        onPress: handleToggleConversationMute,
      },
      {
        label: isConversationArchived ? "Unarchive chat" : "Archive chat",
        icon: isConversationArchived ? "move-to-inbox" : "archive",
        onPress: handleToggleConversationArchive,
      },
      {
        label: isConversationMarkedUnread ? "Mark as read" : "Mark unread",
        icon: isConversationMarkedUnread ? "drafts" : "mark-chat-unread",
        onPress: handleToggleConversationUnread,
      },
      {
        label: "Clear chat",
        icon: "ink-eraser",
        onPress: () => setShowClearConversationConfirm(true),
      },
      {
        label: "Delete chat",
        icon: "delete-outline",
        role: "destructive",
        onPress: () => setShowDeleteConversationConfirm(true),
      },
      {
        label: "Block user",
        icon: "block",
        onPress: handleBlockUserFromMenu,
      },
      {
        label: "Report user",
        icon: "flag",
        onPress: handleOpenReportReasonMenu,
      },
      {
        label: "Cancel",
        role: "cancel",
        onPress: () => {},
      },
    ];
  }, [
    authUserId,
    currentMatchId,
    handleBlockUserFromMenu,
    handleOpenReportReasonMenu,
    handleToggleConversationArchive,
    handleToggleConversationMute,
    handleToggleConversationUnread,
    isConversationArchived,
    isConversationMarkedUnread,
    isConversationMuted,
  ]);

  const reportReasonOptions = useMemo<ActionSheetOption[]>(
    () => [
      ...REPORT_REASON_OPTIONS.map((option) => ({
        label: option.label,
        icon: option.icon,
        onPress: () => {
          void handleSubmitReportReason(option.value);
        },
      })),
      {
        label: "Cancel",
        role: "cancel" as const,
        onPress: () => {},
      },
    ],
    [handleSubmitReportReason]
  );

  const closeCallAgainMenu = useCallback(() => {
    setShowCallAgainMenu(false);
    setCallAgainPromptName("");
  }, []);

  const startCall = useCallback(
    async (callType: CallType) => {
      if (!matchId) return;
      if (composerRestrictionContent) {
        openChatRestrictionModal(composerRestrictionContent);
        return;
      }
      if (!isPremium) {
        promptPremiumForChatTool(callType === "video" ? "Video calls" : "Voice calls");
        return;
      }

      const callId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      try {
        setSendingCallType(callType);
        if (__DEV__) {
          console.log("[call]", {
            event: "call-button-tapped",
            matchId,
            callId,
            callType,
          });
        }
        openCallScreen(callType, callId, "outgoing");
      } catch (err: any) {
        const restrictionModalContent = mapChatRestrictionErrorToModalContent(err, {
          isPremium,
          isVerified,
          isMatched: isCurrentChatMatched,
          otherUserVerified,
        });

        if (restrictionModalContent) {
          openChatRestrictionModal(restrictionModalContent);
          return;
        }

        showFeedbackNotice("Call failed", err?.message || "Could not start call right now.", "error");
      } finally {
        setSendingCallType(null);
      }
    },
    [
      composerRestrictionContent,
      isCurrentChatMatched,
      isPremium,
      isVerified,
      matchId,
      openChatRestrictionModal,
      openCallScreen,
      otherUserVerified,
      promptPremiumForChatTool,
      showFeedbackNotice,
    ]
  );

  const handlePromptCallAgain = useCallback(
    (name: string) => {
      setCallAgainPromptName((name || "").trim() || displayOtherName || "them");
      setShowCallAgainMenu(true);
    },
    [displayOtherName]
  );

  const callAgainOptions = useMemo<ActionSheetOption[]>(
    () => [
      {
        label: "Voice call",
        icon: "call",
        onPress: () => {
          void startCall("voice");
        },
      },
      {
        label: "Video call",
        icon: "videocam",
        onPress: () => {
          void startCall("video");
        },
      },
      {
        label: "Cancel",
        role: "cancel",
        onPress: () => {},
      },
    ],
    [startCall]
  );

  const currentSwitchIndex = useMemo(
    () => switchChats.findIndex((item) => item.id === currentMatchId),
    [currentMatchId, switchChats]
  );

  const getSwitchScale = useCallback((chatId: string) => {
    if (!switchScaleRef.current[chatId]) {
      switchScaleRef.current[chatId] = new Animated.Value(1);
    }
    return switchScaleRef.current[chatId];
  }, []);

  const jumpToChat = useCallback((item: Match) => {
    const profile = item.other_user_profile;
    if (!profile) return;

    router.replace(`/chat-thread/${encodeURIComponent(String(item.id || ""))}` as any);
  }, []);

  const animateSwitchAndJump = useCallback(
    (item: Match) => {
      if (item.id === currentMatchId) {
        Haptics.selectionAsync().catch(() => {});
        return;
      }

      const scale = getSwitchScale(item.id);
      Haptics.selectionAsync().catch(() => {});
      Animated.sequence([
        Animated.timing(scale, {
          toValue: 1.14,
          duration: 120,
          useNativeDriver: true,
        }),
        Animated.spring(scale, {
          toValue: 1,
          friction: 6,
          tension: 140,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          jumpToChat(item);
        }
      });
    },
    [currentMatchId, getSwitchScale, jumpToChat]
  );

  const handleSwitchScrollToIndexFailed = useCallback((info: { index: number }) => {
    switchListRef.current?.scrollToOffset({
      offset: Math.max(0, info.index * SWITCH_CHAT_SNAP_INTERVAL),
      animated: true,
    });
  }, []);

  useEffect(() => {
    if (currentSwitchIndex < 0 || !switchChats.length) {
      return;
    }

    const timer = setTimeout(() => {
      switchListRef.current?.scrollToIndex({
        index: currentSwitchIndex,
        animated: true,
        viewPosition: 0.5,
      });
    }, 90);

    return () => clearTimeout(timer);
  }, [currentSwitchIndex, switchChats.length]);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(switchHintAnim, {
          toValue: 1,
          duration: 780,
          useNativeDriver: true,
        }),
        Animated.timing(switchHintAnim, {
          toValue: 0,
          duration: 780,
          useNativeDriver: true,
        }),
      ])
    );

    loop.start();
    return () => loop.stop();
  }, [switchHintAnim]);

  const scheduleScrollToLatestIfAnchored = useCallback((delay = 0) => {
    if (!isNearBottomRef.current) {
      return () => {};
    }

    const timer = setTimeout(() => {
      if (isNearBottomRef.current) {
        listRef.current?.scrollToEnd({ animated: true });
      }
    }, delay);

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    return scheduleScrollToLatestIfAnchored(40);
  }, [otherUserTyping, rows.length, scheduleScrollToLatestIfAnchored]);

  useEffect(() => {
    return scheduleScrollToLatestIfAnchored(80);
  }, [keyboardVisible, showEmojiPicker, scheduleScrollToLatestIfAnchored]);

  const handleSendText = useCallback(async () => {
    if (!input.trim() || !matchId || sending) return;

    if (composerRestrictionContent) {
      openChatRestrictionModal(composerRestrictionContent);
      return;
    }

    const text = input.trim();
    const replySnapshot = pendingReply;
    const tempId = `temp-${Date.now()}`;
    const optimisticMsg: ChatMessage = {
      id: tempId,
      sender_id: currentUserId || "me",
      match: String(matchId),
      content: text,
      message_type: "text",
      reply_to: replySnapshot
        ? {
            id: replySnapshot.id,
            sender_id: replySnapshot.sender_id,
            message_type: replySnapshot.message_type,
            snippet: getReplySnippet(replySnapshot),
          }
        : null,
      reactions: [],
      is_read: false,
      is_mine: true,
      created_at: new Date().toISOString(),
      local_status: "sending",
      local_retry: buildLocalTextRetryPayload(text, replySnapshot?.id),
    };

    try {
      setSending(true);
      setMessages((prev) => [...prev, optimisticMsg]);
      setInput("");
      setPendingReply(null);
      stopLocalTyping();

      const msg = await sendMessage(matchId, text, replySnapshot?.id);
      removeOfflineTextMessageFromQueue(tempId);
      upsertServerMessageReplacingTemp(tempId, msg);
    } catch (err: any) {
      console.log("SEND MESSAGE ERROR:", err?.response?.data || err.message);
      const restrictionModalContent = mapChatRestrictionErrorToModalContent(err, {
        isPremium,
        isVerified,
        isMatched: isCurrentChatMatched,
        otherUserVerified,
      });
      if (restrictionModalContent) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setInput(text);
        setPendingReply(replySnapshot);
        openChatRestrictionModal(restrictionModalContent);
        return;
      }

      if (
        promptPremiumFromError(err, {
          toolName: "Unlimited chat",
          triggerSource: "chat_restriction",
          fallbackSubtitle:
            "Your free plan limit has been reached. Upgrade to continue messaging.",
        })
      ) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setInput(text);
        setPendingReply(replySnapshot);
        return;
      }

      if (isNetworkSendError(err)) {
        const retryPayload = buildLocalTextRetryPayload(text, replySnapshot?.id);
        enqueueOfflineTextMessage(
          tempId,
          text,
          replySnapshot?.id,
          retryPayload.retryCount,
          retryPayload.queuedAt
        );
        setMessages((prev) =>
          prev.map((m) =>
            m.id === tempId
              ? {
                  ...m,
                  local_status: "failed",
                  local_retry: retryPayload,
                }
              : m
          )
        );
        return;
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempId
            ? {
                ...m,
                local_status: "failed",
              }
            : m
        )
      );
    } finally {
      setSending(false);
    }
  }, [
    composerRestrictionContent,
    currentUserId,
    input,
    isCurrentChatMatched,
    isPremium,
    isVerified,
    matchId,
    openChatRestrictionModal,
    otherUserVerified,
    pendingReply,
    enqueueOfflineTextMessage,
    promptPremiumFromError,
    removeOfflineTextMessageFromQueue,
    sending,
    stopLocalTyping,
    upsertServerMessageReplacingTemp,
  ]);

  const handleDeleteMessage = useCallback(
    async (message: ChatMessage, mode: "me" | "everyone") => {
      if (!matchId) return;

      const previousMessages = messagesRef.current;

      if (mode === "everyone") {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === message.id
              ? {
                  ...m,
                  deleted_for_everyone: true,
                  content: "",
                  reactions: [],
                  file_url: undefined,
                  file_name: undefined,
                  file_size: undefined,
                  audio_duration: undefined,
                  message_type: "text",
                }
              : m
          )
        );
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== message.id));
      }

      try {
        await deleteMessage(matchId, message.id, mode);
      } catch (err: any) {
        setMessages(previousMessages);
        console.log("DELETE MESSAGE ERROR:", err?.response?.data || err.message);
      }
    },
    [matchId]
  );


  const handleCopyMessage = useCallback(async (message: ChatMessage) => {
    const textValue =
      message.message_type === "text"
        ? parseReplyBody(message.content || "").body.trim()
        : "";

    const fallbackValue =
      textValue || message.file_url || message.file_name || message.content || "";

    if (!fallbackValue.trim()) {
      showFeedbackNotice("Couldn\'t copy message", "Nothing to copy from this message.", "error");
      return;
    }

    try {
      const didCopy = await copyToClipboardSafely(fallbackValue);
      if (!didCopy) {
        showFeedbackNotice("Couldn\'t copy message", "Please refresh the app build and try again.", "error");
        return;
      }
      showFeedbackNotice("Copied", "Message copied to clipboard.", "success");
    } catch {
      showFeedbackNotice("Couldn\'t copy message", "Please try again.", "error");
    }
  }, [showFeedbackNotice]);

  const createOptimisticMediaMessage = useCallback(
    (
      tempId: string,
      uploadPayload: LocalUploadPayload,
      replySnapshot: ChatMessage | null
    ): ChatMessage => {
      const outgoingName = uploadPayload.viewOnce
        ? `${uploadPayload.name} (view-once)`
        : uploadPayload.name;

      return {
        id: tempId,
        sender_id: authUserId || currentUserId || "me",
        match: String(matchId),
        content: outgoingName,
        message_type: uploadPayload.type,
        file_url: uploadPayload.uri,
        file_name: outgoingName,
        file_size: uploadPayload.size ?? undefined,
        ...(uploadPayload.thumbnailUri
          ? ({ thumbnail_url: uploadPayload.thumbnailUri } as any)
          : {}),
        audio_duration: uploadPayload.durationMs,
        reply_to: replySnapshot
          ? {
              id: replySnapshot.id,
              sender_id: replySnapshot.sender_id,
              message_type: replySnapshot.message_type,
              snippet: getReplySnippet(replySnapshot),
            }
          : null,
        reactions: [],
        is_read: false,
        is_mine: true,
        created_at: new Date().toISOString(),
        local_status: "sending",
        local_upload_state: "uploading",
        local_upload_progress: 0,
        local_upload_error: null,
        local_upload: uploadPayload,
        local_retry: buildLocalMediaRetryPayload(uploadPayload, replySnapshot?.id),
      };
    },
    [authUserId, currentUserId, matchId]
  );

  const updateMessageUploadProgress = useCallback((messageId: string, percent: number) => {
    const nextProgress = Math.max(0, Math.min(100, Math.round(percent || 0)));
    setMessages((prev) =>
      prev.map((message) =>
        message.id === messageId
          ? {
              ...message,
              local_status: "sending",
              local_upload_state: "uploading",
              local_upload_progress: nextProgress,
              local_upload_error: null,
            }
          : message
      )
    );
  }, []);

  const getMediaQueueStorageKey = useCallback(() => {
    const userId = String(authUserId || currentUserId || "guest");
    const safeMatchId = String(matchId || "unknown");
    return `${MEDIA_UPLOAD_QUEUE_STORAGE_KEY}:${userId}:${safeMatchId}`;
  }, [authUserId, currentUserId, matchId]);

  const sleepAsync = useCallback((ms: number) => {
    return new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });
  }, []);

  const normalizeUploadedFileUrl = useCallback((value: string) => {
    const raw = String(value || "").trim();
    if (!raw) return raw;
    if (/^https?:\/\//i.test(raw)) {
      return raw;
    }
    if (raw.startsWith("/")) {
      const uploadEndpoint = api.getUri({ url: "/chat/upload/" });
      const origin = uploadEndpoint.replace(/\/api\/chat\/upload\/?$/, "");
      return `${origin}${raw}`;
    }
    return raw;
  }, []);

  const compressImageForUpload = useCallback(async (uri: string) => {
    const compressed = await ImageManipulator.manipulateAsync(uri, [], {
      compress: 0.6,
      format: ImageManipulator.SaveFormat.JPEG,
    });

    return compressed.uri;
  }, []);

  const generateVideoThumbnail = useCallback(async (uri: string) => {
    const videoThumbnails = resolveVideoThumbnailsModule();
    if (!videoThumbnails) {
      return null;
    }

    try {
      const result = await videoThumbnails.getThumbnailAsync(uri, {
        time: 0,
        quality: 0.4,
      });
      return result.uri;
    } catch {
      return null;
    }
  }, []);

  const uploadMediaBinaryWithFileSystem = useCallback(
    async (
      payload: LocalMediaRetryPayload,
      queueId: string,
      options?: {
        onUploadProgress?: (percent: number) => void;
      }
    ) => {
      const url = api.getUri({ url: "/chat/upload/" });
      const headers: Record<string, string> = {};
      const abortController = new AbortController();

      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }

      const file = new File(payload.uri);
      const formData = new FormData();
      formData.append("file", file as any, payload.name || file.name || "attachment");
      options?.onUploadProgress?.(0);

      mediaUploadControllersRef.current.set(queueId, {
        cancel: () => abortController.abort(),
      });

      const response = await fetch(url, {
        method: "POST",
        headers,
        body: formData,
        signal: abortController.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        throw new Error(errorText || `Upload failed with status ${response.status}`);
      }

      const parsed = await response.json().catch(() => null);

      if (!parsed?.url) {
        throw new Error("Upload response missing media URL");
      }

      options?.onUploadProgress?.(100);

      return {
        url: normalizeUploadedFileUrl(parsed.url),
        name: parsed.name || payload.name,
        size: parsed.size ?? payload.size ?? null,
        content_type: parsed.content_type || payload.mimeType || null,
      };
    },
    [accessToken, normalizeUploadedFileUrl]
  );

  const retryQueuedVisualMediaUpload = useCallback((failedMessage: ChatMessage) => {
    if (failedMessage.message_type !== "image" && failedMessage.message_type !== "video") {
      return false;
    }

    const sourceUpload =
      failedMessage.local_upload && failedMessage.local_upload.uri && failedMessage.local_upload.name
        ? failedMessage.local_upload
        : null;

    if (!sourceUpload) {
      return false;
    }

    const existingQueueItem = mediaUploadQueueRef.current.find(
      (item) => item.tempId === failedMessage.id
    );
    const retryPayload = buildLocalMediaRetryPayload(sourceUpload, failedMessage.reply_to?.id);

    setMessages((prev) =>
      prev.map((message) =>
        message.id === failedMessage.id
          ? {
              ...message,
              local_status: "sending",
              local_upload_state: "uploading",
              local_upload_progress: 0,
              local_upload_error: null,
              local_upload: toLocalUploadPayload(retryPayload),
              local_retry: retryPayload,
            }
          : message
      )
    );

    if (existingQueueItem) {
      setMediaUploadQueue((prev) =>
        prev.map((item) =>
          item.id === existingQueueItem.id
            ? {
                ...item,
                payload: retryPayload,
                status: "queued",
                progress: 0,
                fileUri: retryPayload.uri,
                fileSize: retryPayload.size ?? item.fileSize,
                thumbnailUri: retryPayload.thumbnailUri || item.thumbnailUri || null,
              }
            : item
        )
      );
      return true;
    }

    setMediaUploadQueue((prev) => [
      ...prev,
      {
        id: `queue-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        matchId: String(matchId || ""),
        tempId: failedMessage.id,
        fileUri: retryPayload.uri,
        fileSize: retryPayload.size ?? null,
        thumbnailUri: retryPayload.thumbnailUri || sourceUpload.thumbnailUri || null,
        attempt: 0,
        payload: retryPayload,
        status: "queued",
        progress: 0,
      },
    ]);

    return true;
  }, [matchId]);

  const runMediaUploadQueueItem = useCallback(async (item: MediaUploadQueueItem) => {
    if (activeMediaUploadQueueIdRef.current) {
      return;
    }

    if (!isOnline) {
      return;
    }

    activeMediaUploadQueueIdRef.current = item.id;
    const attemptNumber = Math.max(1, (item.attempt || 0) + 1);
    const uploadStartTime = Date.now();
    setMediaUploadQueue((prev) =>
      prev.map((queueItem) =>
        queueItem.id === item.id
          ? {
              ...queueItem,
              status: "uploading",
              attempt: attemptNumber,
              uploadStartedAt: uploadStartTime,
              lastError: null,
            }
          : queueItem
      )
    );

    setMessages((prev) =>
      prev.map((message) =>
        message.id === item.tempId
          ? {
              ...message,
              local_status: "sending",
              local_upload_state: "uploading",
              local_upload_error: null,
            }
          : message
      )
    );

    try {
      const payloadForUpload: LocalMediaRetryPayload =
        item.payload.type === "image"
          ? {
              ...item.payload,
              uri: await compressImageForUpload(item.payload.uri),
              mimeType: "image/jpeg",
            }
          : item.payload;

      let sentMessage: any = null;
      let completed = false;
      let failureError: any = null;

      for (let attempt = 1; attempt <= MEDIA_UPLOAD_MAX_RETRY_ATTEMPTS; attempt += 1) {
        try {
          const netState = await fetchConnectivitySnapshot();
          const hasNetwork = hasUsableNetwork(netState);
          if (!hasNetwork) {
            throw new Error("offline");
          }

          if (attempt > 1) {
            setMessages((prev) =>
              prev.map((message) =>
                message.id === item.tempId
                  ? {
                      ...message,
                      local_upload_state: "retrying",
                      local_upload_error: "Retrying...",
                    }
                  : message
              )
            );
            setMediaUploadQueue((prev) =>
              prev.map((queueItem) =>
                queueItem.id === item.id
                  ? {
                      ...queueItem,
                      status: "retrying",
                    }
                  : queueItem
              )
            );
            const delay = MEDIA_UPLOAD_RETRY_BASE_DELAY_MS * 2 ** (attempt - 2);
            await sleepAsync(delay);
          }

          setMessages((prev) =>
            prev.map((message) =>
              message.id === item.tempId
                ? {
                    ...message,
                    local_upload_state: "uploading",
                    local_upload_error: null,
                  }
                : message
            )
          );

          const uploaded = await uploadMediaBinaryWithFileSystem(payloadForUpload, item.id, {
            onUploadProgress: (percent) => {
              updateMessageUploadProgress(item.tempId, percent);
              setMediaUploadQueue((prev) =>
                prev.map((queueItem) =>
                  queueItem.id === item.id
                    ? {
                        ...queueItem,
                        progress: percent,
                      }
                    : queueItem
                )
              );
            },
          });

          const outgoingName = payloadForUpload.viewOnce
            ? `${payloadForUpload.name} (view-once)`
            : payloadForUpload.name;

          sentMessage = await sendFileMessage(
            String(matchId),
            uploaded.url,
            outgoingName,
            payloadForUpload.size ?? uploaded.size ?? null,
            payloadForUpload.type,
            payloadForUpload.durationMs,
            payloadForUpload.replyToId,
            uploaded.content_type || undefined
          );

          completed = true;
          break;
        } catch (attemptError: any) {
          if (isUploadCanceledError(attemptError)) {
            throw attemptError;
          }

          failureError = attemptError;
        }
      }

      if (!completed || !sentMessage) {
        throw failureError || new Error("Upload failed");
      }

      updateMessageUploadProgress(item.tempId, 100);
      const uploadEndTime = Date.now();
      const durationMs = Math.max(1, uploadEndTime - uploadStartTime);
      const sizeBytes = Number(payloadForUpload.size || item.fileSize || 0);
      const speedBytesPerSecond = sizeBytes > 0 ? Math.round((sizeBytes * 1000) / durationMs) : null;

      console.log("[chat-upload-analytics]", {
        tempId: item.tempId,
        status: "success",
        durationMs,
        sizeBytes,
        speedBytesPerSecond,
      });

      upsertServerMessageReplacingTemp(item.tempId, sentMessage);
      setMediaUploadQueue((prev) => prev.filter((queueItem) => queueItem.id !== item.id));
    } catch (err: any) {
      if (isUploadCanceledError(err)) {
        setMessages((prev) => prev.filter((message) => message.id !== item.tempId));
        setMediaUploadQueue((prev) => prev.filter((queueItem) => queueItem.id !== item.id));
      } else {
        const uploadEndTime = Date.now();
        const durationMs = Math.max(1, uploadEndTime - uploadStartTime);
        const sizeBytes = Number(item.fileSize || item.payload.size || 0);
        const speedBytesPerSecond = sizeBytes > 0 ? Math.round((sizeBytes * 1000) / durationMs) : null;
        console.log("[chat-upload-analytics]", {
          tempId: item.tempId,
          status: "failed",
          durationMs,
          sizeBytes,
          speedBytesPerSecond,
          error: err?.message || String(err),
        });

        setMessages((prev) =>
          prev.map((message) =>
            message.id === item.tempId
              ? {
                  ...message,
                  local_status: "failed",
                  local_upload_state: "failed",
                  local_upload_error: "Upload failed",
                  local_retry: {
                    ...item.payload,
                    retryCount: (item.payload.retryCount || 0) + 1,
                  },
                }
              : message
          )
        );
        setMediaUploadQueue((prev) =>
          prev.map((queueItem) =>
            queueItem.id === item.id
              ? {
                  ...queueItem,
                  status: "failed",
                  uploadEndedAt: uploadEndTime,
                  lastError: err?.message || "Upload failed",
                }
              : queueItem
          )
        );
      }
    } finally {
      mediaUploadControllersRef.current.delete(item.id);
      if (activeMediaUploadQueueIdRef.current === item.id) {
        activeMediaUploadQueueIdRef.current = null;
      }
    }
  }, [
    compressImageForUpload,
    isOnline,
    matchId,
    sleepAsync,
    upsertServerMessageReplacingTemp,
    updateMessageUploadProgress,
    uploadMediaBinaryWithFileSystem,
  ]);

  const cancelMediaUpload = useCallback((message: ChatMessage) => {
    const queueItem = mediaUploadQueueRef.current.find((item) => item.tempId === message.id);
    if (!queueItem) {
      return;
    }

    const controller = mediaUploadControllersRef.current.get(queueItem.id);
    if (controller) {
      void controller.cancel();
      return;
    }

    setMediaUploadQueue((prev) => prev.filter((item) => item.id !== queueItem.id));
    setMessages((prev) => prev.filter((item) => item.id !== message.id));
  }, []);

  useEffect(() => {
    if (!isOnline) {
      return;
    }

    if (activeMediaUploadQueueIdRef.current) {
      return;
    }

    const nextQueued = mediaUploadQueue.find((item) => item.status === "queued");
    if (!nextQueued) {
      return;
    }

    void runMediaUploadQueueItem(nextQueued);
  }, [isOnline, mediaUploadQueue, runMediaUploadQueueItem]);

  useEffect(() => {
    const unsubscribe = subscribeConnectivity((state) => {
      setIsOnline(hasUsableNetwork(state));
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!matchId || !authUserId) {
      return;
    }

    const storageKey = getMediaQueueStorageKey();
    const payload = JSON.stringify(mediaUploadQueue);
    AsyncStorage.setItem(storageKey, payload).catch(() => {
      // best-effort persistence
    });
  }, [authUserId, getMediaQueueStorageKey, matchId, mediaUploadQueue]);

  useEffect(() => {
    if (!matchId || !authUserId) {
      return;
    }

    let cancelled = false;
    const storageKey = getMediaQueueStorageKey();

    AsyncStorage.getItem(storageKey)
      .then((storedValue) => {
        if (cancelled || !storedValue) {
          return;
        }

        const parsed = JSON.parse(storedValue) as MediaUploadQueueItem[];
        const restored = (Array.isArray(parsed) ? parsed : []).map((item) => ({
          ...item,
          status:
            item.status === "uploading" || item.status === "retrying" || item.status === "failed"
              ? "queued"
              : item.status,
        }));

        setMediaUploadQueue(restored);

        if (restored.length) {
          setMessages((prev) => {
            const existingIds = new Set(prev.map((message) => message.id));
            const restoredMessages = restored
              .filter((item) => !existingIds.has(item.tempId))
              .map((item) => {
                const previewPayload = toLocalUploadPayload({
                  ...item.payload,
                  thumbnailUri: item.thumbnailUri || item.payload.thumbnailUri || null,
                });
                return {
                  ...createOptimisticMediaMessage(item.tempId, previewPayload, null),
                  local_upload_state: "uploading",
                  local_upload_progress: Math.max(0, Math.min(100, item.progress || 0)),
                  local_upload_error: null,
                } as ChatMessage;
              });

            if (!restoredMessages.length) {
              return prev;
            }

            return [...prev, ...restoredMessages];
          });
        }
      })
      .catch(() => {
        // ignore queue restore failures
      });

    return () => {
      cancelled = true;
    };
  }, [authUserId, createOptimisticMediaMessage, getMediaQueueStorageKey, matchId]);

  const uploadAndSendAttachment = useCallback(async (params: {
    uri: string;
    name: string;
    type: "image" | "video" | "audio" | "file";
    mimeType?: string;
    size?: number | null;
    durationMs?: number;
    viewOnce?: boolean;
  }) => {
    if (!matchId) return "blocked" as MediaSendResult;
    if (composerRestrictionContent) {
      openChatRestrictionModal(composerRestrictionContent);
      return "blocked" as MediaSendResult;
    }
    if (params.type === "audio" && !isPremium) {
      promptPremiumForChatTool("Voice notes");
      return "blocked" as MediaSendResult;
    }

    if (params.type === "image" || params.type === "video") {
      if (
        params.type === "video" &&
        typeof params.durationMs === "number" &&
        params.durationMs > MAX_VIDEO_DURATION_MS
      ) {
        showFeedbackNotice(
          "Video too long",
          "Please pick a video shorter than 60 seconds.",
          "error"
        );
        return "blocked" as MediaSendResult;
      }

      const replySnapshot = pendingReply;
      const tempId = `temp-media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const thumbnailUri =
        params.type === "video" ? await generateVideoThumbnail(params.uri) : null;
      const uploadPayload: LocalUploadPayload = {
        uri: params.uri,
        name: params.name,
        type: params.type,
        mimeType: params.mimeType,
        size: params.size ?? null,
        durationMs: params.durationMs,
        viewOnce: params.viewOnce,
        thumbnailUri,
      };
      const optimisticMessage = createOptimisticMediaMessage(
        tempId,
        uploadPayload,
        replySnapshot
      );
      const retryPayload = buildLocalMediaRetryPayload(uploadPayload, replySnapshot?.id);

      setMessages((prev) => [...prev, optimisticMessage]);
      setMediaUploadQueue((prev) => [
        ...prev,
        {
          id: `queue-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          matchId: String(matchId),
          tempId,
          fileUri: uploadPayload.uri,
          fileSize: uploadPayload.size ?? null,
          thumbnailUri: thumbnailUri || null,
          attempt: 0,
          payload: retryPayload,
          status: "queued",
          progress: 0,
        },
      ]);
      setPendingReply(null);
      return "sent" as MediaSendResult;
    }

    const replySnapshot = pendingReply;
    const tempId = `temp-media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const uploadPayload: LocalUploadPayload = {
      uri: params.uri,
      name: params.name,
      type: params.type,
      mimeType: params.mimeType,
      size: params.size ?? null,
      durationMs: params.durationMs,
      viewOnce: params.viewOnce,
    };
    const optimisticMessage = createOptimisticMediaMessage(
      tempId,
      uploadPayload,
      replySnapshot
    );

    try {
      setSending(true);
      setMessages((prev) => [...prev, optimisticMessage]);
      setPendingReply(null);
      if (__DEV__) {
        console.log("[chat-upload] starting", {
          matchId,
          type: params.type,
          name: params.name,
          mimeType: params.mimeType || "application/octet-stream",
          size: params.size ?? null,
          durationMs: params.durationMs ?? null,
          uri: params.uri,
        });
      }

      const msg = await uploadMediaMessageToServer({
        ...buildLocalMediaRetryPayload(uploadPayload, replySnapshot?.id),
        queuedAt: optimisticMessage.local_retry && isLocalMediaRetryPayload(optimisticMessage.local_retry)
          ? optimisticMessage.local_retry.queuedAt
          : new Date().toISOString(),
      }, {
        onUploadProgress: (percent) => {
          updateMessageUploadProgress(tempId, percent);
        },
      });
      updateMessageUploadProgress(tempId, 100);
      removeOfflineMediaMessageFromQueue(tempId);
      setMessages((prev) =>
        prev.map((message) =>
          message.id === tempId
            ? {
                ...msg,
                is_mine: true,
              }
            : message
        )
      );
      return "sent" as MediaSendResult;
    } catch (err: any) {
      console.log("SEND FILE ERROR:", err?.response?.data || err.message);
      const restrictionModalContent = mapChatRestrictionErrorToModalContent(err, {
        isPremium,
        isVerified,
        isMatched: isCurrentChatMatched,
        otherUserVerified,
      });
      if (restrictionModalContent) {
        setMessages((prev) => prev.filter((message) => message.id !== tempId));
        setPendingReply(replySnapshot);
        openChatRestrictionModal(restrictionModalContent);
        return "blocked" as MediaSendResult;
      }

      if (
        promptPremiumFromError(err, {
          toolName: params.type === "audio" ? "Voice notes" : "Unlimited chat",
          triggerSource:
            params.type === "audio" ? "chat_tools" : "chat_restriction",
          fallbackSubtitle:
            params.type === "audio"
              ? "Upgrade to Premium to keep sending voice notes."
              : "Your free plan limit has been reached. Upgrade to continue messaging.",
        })
      ) {
        setMessages((prev) => prev.filter((message) => message.id !== tempId));
        setPendingReply(replySnapshot);
        return "blocked" as MediaSendResult;
      }

      if (isNetworkSendError(err)) {
        const retryPayload = buildLocalMediaRetryPayload(uploadPayload, replySnapshot?.id);
        enqueueOfflineMediaMessage(tempId, retryPayload);
        setMessages((prev) =>
          prev.map((message) =>
            message.id === tempId
              ? {
                  ...message,
                  local_status: "failed",
                  local_upload_error: "Upload failed",
                  local_upload: uploadPayload,
                  local_retry: retryPayload,
                }
              : message
          )
        );
        showFeedbackNotice(
          params.type === "audio" ? "Voice note queued" : "Attachment queued",
          "We’ll retry automatically when your connection returns.",
          "info"
        );
        return "queued" as MediaSendResult;
      }

      removeOfflineMediaMessageFromQueue(tempId);
      setMessages((prev) =>
        prev.map((message) =>
          message.id === tempId
            ? {
                ...message,
                local_status: "failed",
                local_upload_error: "Upload failed",
                local_upload: uploadPayload,
                local_retry: buildLocalMediaRetryPayload(uploadPayload, replySnapshot?.id),
              }
            : message
        )
      );
      showFeedbackNotice(
        params.type === "audio" ? "Voice note failed" : "Attachment failed",
        "We couldn't send that right now. Please try again.",
        "error"
      );
      return "blocked" as MediaSendResult;
    } finally {
      setSending(false);
    }
  }, [
    composerRestrictionContent,
    createOptimisticMediaMessage,
    enqueueOfflineMediaMessage,
    generateVideoThumbnail,
    isCurrentChatMatched,
    isPremium,
    isVerified,
    matchId,
    openChatRestrictionModal,
    otherUserVerified,
    pendingReply,
    promptPremiumForChatTool,
    promptPremiumFromError,
    removeOfflineMediaMessageFromQueue,
    showFeedbackNotice,
    updateMessageUploadProgress,
    uploadMediaMessageToServer,
  ]);

  const clearAttachMenuOpenTimer = useCallback(() => {
    if (attachMenuOpenTimerRef.current) {
      clearTimeout(attachMenuOpenTimerRef.current);
      attachMenuOpenTimerRef.current = null;
    }
  }, []);

  const clearAttachMenuActionTimer = useCallback(() => {
    if (attachMenuActionTimerRef.current) {
      clearTimeout(attachMenuActionTimerRef.current);
      attachMenuActionTimerRef.current = null;
    }
  }, []);

  const closeAttachMenu = useCallback(() => {
    clearAttachMenuOpenTimer();
    setShowAttachMenu(false);
  }, [clearAttachMenuOpenTimer]);

  const openAttachMenu = useCallback(() => {
    if (voiceState !== "idle" || isRecorderTrayVisible || sending) {
      return;
    }

    clearAttachMenuActionTimer();
    clearAttachMenuOpenTimer();
    setShowEmojiPicker(false);
    setIsComposerFocused(false);
    Keyboard.dismiss();

    const revealMenu = () => {
      attachMenuOpenTimerRef.current = null;
      setShowAttachMenu(true);
    };

    if (keyboardVisible) {
      attachMenuOpenTimerRef.current = setTimeout(revealMenu, 110);
      return;
    }

    revealMenu();
  }, [
    clearAttachMenuActionTimer,
    clearAttachMenuOpenTimer,
    isRecorderTrayVisible,
    keyboardVisible,
    sending,
    voiceState,
  ]);

  const toggleAttachMenu = useCallback(() => {
    if (showAttachMenu) {
      closeAttachMenu();
      return;
    }

    openAttachMenu();
  }, [closeAttachMenu, openAttachMenu, showAttachMenu]);

  const runAttachMenuAction = useCallback(
    (action: () => void | Promise<void>) => {
      clearAttachMenuActionTimer();
      closeAttachMenu();
      attachMenuActionTimerRef.current = setTimeout(() => {
        attachMenuActionTimerRef.current = null;
        void action();
      }, ATTACH_MENU_ACTION_DELAY_MS);
    },
    [clearAttachMenuActionTimer, closeAttachMenu]
  );

  useEffect(() => {
    return () => {
      clearAttachMenuOpenTimer();
      clearAttachMenuActionTimer();
    };
  }, [clearAttachMenuActionTimer, clearAttachMenuOpenTimer]);

  useEffect(() => {
    const controllers = mediaUploadControllersRef.current;
    return () => {
      controllers.forEach((controller) => {
        try {
          void controller.cancel();
        } catch {
          // ignore cleanup abort errors
        }
      });
      controllers.clear();
    };
  }, []);

  const openCamera = useCallback(async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return;

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      allowsEditing: false,
      quality: 0.95,
    });

    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];

    setImageForCrop(asset.uri);
    setShowImageCropModal(true);
  }, []);

  const openGallery = useCallback(async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      allowsEditing: false,
      allowsMultipleSelection: true,
      selectionLimit: 10,
      quality: 0.95,
    });

    if (result.canceled || !result.assets?.length) return;
    const selectedAssets = result.assets;

    if (selectedAssets.length === 1) {
      const asset = selectedAssets[0];
      const isVideo = (asset.type || "").toLowerCase() === "video";
      if (!isVideo) {
        setImageForCrop(asset.uri);
        setShowImageCropModal(true);
        return;
      }

      setPendingAttachment({
        uri: asset.uri,
        name: asset.fileName || `video-${Date.now()}.mp4`,
        type: "video",
        mimeType: asset.mimeType || "video/mp4",
        size: asset.fileSize ?? null,
        durationMs: asset.duration ?? undefined,
        viewOnce: false,
      });
      return;
    }

    for (const [index, asset] of selectedAssets.entries()) {
      const isVideo = (asset.type || "").toLowerCase() === "video";
      await uploadAndSendAttachment({
        uri: asset.uri,
        name:
          asset.fileName ||
          (isVideo ? `video-${Date.now()}-${index}.mp4` : `photo-${Date.now()}-${index}.jpg`),
        type: isVideo ? "video" : "image",
        mimeType: asset.mimeType || (isVideo ? "video/mp4" : "image/jpeg"),
        size: asset.fileSize ?? null,
        durationMs: asset.duration ?? undefined,
        viewOnce: false,
      });
    }
  }, [uploadAndSendAttachment]);

  const handleCropConfirm = useCallback((croppedUri: string) => {
    if (!imageForCrop) return;

    setPendingAttachment({
      uri: croppedUri,
      name: `photo-${Date.now()}.jpg`,
      type: "image",
      mimeType: "image/jpeg",
      size: null,
      viewOnce: false,
    });

    setImageForCrop(null);
    setShowImageCropModal(false);
  }, [imageForCrop]);

  const pickAudioFile = useCallback(async () => {
    if (!isPremium) {
      promptPremiumForChatTool("Voice notes");
      return;
    }

    const result = await DocumentPicker.getDocumentAsync({
      type: ["audio/*"],
      multiple: false,
      copyToCacheDirectory: true,
    });

    if (result.canceled || !result.assets?.length) return;
    const file = result.assets[0];

    await uploadAndSendAttachment({
      uri: file.uri,
      name: file.name,
      type: "audio",
      mimeType: file.mimeType || "audio/mpeg",
      size: file.size ?? null,
    });
  }, [isPremium, promptPremiumForChatTool, uploadAndSendAttachment]);

  const pickFile = useCallback(async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: "*/*",
      multiple: false,
      copyToCacheDirectory: true,
    });

    if (result.canceled || !result.assets?.length) return;
    const file = result.assets[0];

    await uploadAndSendAttachment({
      uri: file.uri,
      name: file.name,
      type: "file",
      mimeType: file.mimeType || "application/octet-stream",
      size: file.size ?? null,
    });
  }, [uploadAndSendAttachment]);

  const sendPendingAttachment = useCallback(async () => {

    if (!pendingAttachment || sending) return;

    const result = await uploadAndSendAttachment({
      uri: pendingAttachment.uri,
      name: pendingAttachment.name,
      type: pendingAttachment.type,
      mimeType: pendingAttachment.mimeType,
      size: pendingAttachment.size,
      durationMs: pendingAttachment.durationMs,
      viewOnce: pendingAttachment.type === "image" && pendingAttachment.viewOnce,
    });

    if (result === "sent" || result === "queued") {
      setPendingAttachment(null);
    }
  }, [pendingAttachment, sending, uploadAndSendAttachment]);

  const uploadVoiceMessageToServer = useCallback(
    async (
      draft: Pick<LocalUploadPayload, "uri" | "name" | "mimeType" | "size" | "durationMs">,
      replyToId?: string
    ) => {
      if (!matchId) {
        throw new Error("Chat is not ready yet.");
      }

      logVoiceNoteEvent("upload start", {
        matchId,
        fieldName: "file",
        uri: draft.uri,
        uriScheme: draft.uri.split(":")[0] || "unknown",
        mimeType: draft.mimeType || "audio/m4a",
        durationMs: draft.durationMs ?? null,
        size: draft.size ?? null,
        replyToId: replyToId || null,
      });

      const sentMessage = await uploadMediaMessageToServer({
        uri: draft.uri,
        name: draft.name,
        type: "audio",
        mimeType: draft.mimeType || "audio/m4a",
        size: draft.size ?? null,
        durationMs: draft.durationMs,
        replyToId,
        retryCount: 0,
        queuedAt: new Date().toISOString(),
      });

      logVoiceNoteEvent("upload success", {
        matchId,
        messageId: sentMessage.id,
        size: draft.size ?? null,
      });

      return sentMessage;
    },
    [matchId, uploadMediaMessageToServer]
  );

  const discardVoiceDraft = useCallback(async () => {
    if (voiceDraft && playingMessageId === getVoiceDraftPlaybackId(voiceDraft.id)) {
      await stopPlayback();
    }

    if (voiceDraft) {
      logVoiceNoteEvent("draft discarded", {
        matchId,
        uri: voiceDraft.uri,
        durationMs: voiceDraft.durationMs,
      });
    }
    await resetVoiceTray({
      clearDraft: true,
    });
  }, [matchId, playingMessageId, resetVoiceTray, stopPlayback, voiceDraft]);

  const startRecording = useCallback(async () => {
    if (
      voiceState === "sending" ||
      voiceRecordBusyRef.current ||
      recorderState.isRecording
    ) {
      return;
    }
    if (composerRestrictionContent) {
      openChatRestrictionModal(composerRestrictionContent);
      return;
    }
    if (!isPremium) {
      promptPremiumForChatTool("Voice notes");
      return;
    }

    let shouldFinishAfterStart = false;

    try {
      const prepareSessionId = voicePrepareSessionRef.current + 1;
      voicePrepareSessionRef.current = prepareSessionId;
      clearVoicePrepareTimeout();
      voiceRecordBusyRef.current = true;
      voiceReleaseAfterStartRef.current = false;
      voiceCancelAfterStartRef.current = false;
      closeAttachMenu();
      setShowEmojiPicker(false);
      Keyboard.dismiss();
      logVoiceNoteEvent("record tap", {
        matchId,
        mode: voiceState,
        sessionId: prepareSessionId,
      });
      await stopPlayback();
      if (voiceDraft) {
        await discardVoiceDraft();
      }
      setPlaybackPositionMs(0);
      setIsRecorderPreparing(false);
      setIsRecorderTrayVisible(true);
      setVoiceState("recording");

      const permission = await requestRecordingPermissionsAsync();
      if (voicePrepareSessionRef.current !== prepareSessionId) {
        logVoiceNoteEvent("recording start aborted", {
          matchId,
          stage: "permission",
          sessionId: prepareSessionId,
        });
        return;
      }
      if (!permission.granted) {
        logVoiceNoteEvent("permission denied", { matchId });
        await resetVoiceTray({ clearDraft: true });
        showFeedbackNotice(
          "Microphone access needed",
          "Allow microphone access to record a voice note.",
          "error"
        );
        return;
      }

      logVoiceNoteEvent("recording start", { matchId, sessionId: prepareSessionId });

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      if (voicePrepareSessionRef.current !== prepareSessionId) {
        logVoiceNoteEvent("recording start aborted", {
          matchId,
          stage: "audio_mode",
          sessionId: prepareSessionId,
        });
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        }).catch(() => {});
        return;
      }

      logVoiceNoteEvent("recorder preparing", { matchId, sessionId: prepareSessionId });
      await recorder.prepareToRecordAsync();
      if (voicePrepareSessionRef.current !== prepareSessionId) {
        logVoiceNoteEvent("recording start aborted", {
          matchId,
          stage: "prepared",
          sessionId: prepareSessionId,
        });
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        }).catch(() => {});
        return;
      }
      logVoiceNoteEvent("recorder prepared", { matchId, sessionId: prepareSessionId });
      recorder.record();
      voiceRecordingStartedAtRef.current = Date.now();
      setIsRecorderPreparing(false);
      setIsRecorderTrayVisible(true);
      setVoiceState("recording");
      logVoiceNoteEvent("recording active", { matchId, sessionId: prepareSessionId });
      shouldFinishAfterStart =
        voiceReleaseAfterStartRef.current && !voiceCancelAfterStartRef.current;
      voiceReleaseAfterStartRef.current = false;
    } catch (err: any) {
      clearVoicePrepareTimeout();
      await resetVoiceTray({ clearDraft: true });
      logVoiceNoteEvent("recording start failed", {
        matchId,
        error: err?.message || String(err),
      });
      showFeedbackNotice(
        "Couldn’t start recording",
        "Please try again in a moment.",
        "error"
      );
    } finally {
      clearVoicePrepareTimeout();
      voiceRecordBusyRef.current = false;
      if (shouldFinishAfterStart) {
        setTimeout(() => {
          void finishVoiceRecordingRef.current?.();
        }, 0);
      }
    }
  }, [
    closeAttachMenu,
    clearVoicePrepareTimeout,
    composerRestrictionContent,
    discardVoiceDraft,
    isPremium,
    matchId,
    openChatRestrictionModal,
    promptPremiumForChatTool,
    recorder,
    recorderState.isRecording,
    resetVoiceTray,
    showFeedbackNotice,
    stopPlayback,
    voiceState,
    voiceDraft,
  ]);

  const cancelRecording = useCallback(async () => {
    if (voiceState === "idle" && !isRecorderTrayVisible && !recorderState.isRecording) {
      return;
    }
    voiceCancelAfterStartRef.current = true;
    voiceReleaseAfterStartRef.current = false;
    try {
      voiceRecordBusyRef.current = true;
      logVoiceNoteEvent("recording cancel", {
        matchId,
        stage: isRecorderPreparing ? "preparing" : voiceState,
      });
    } catch (err: any) {
      logVoiceNoteEvent("recording cancel failed", {
        matchId,
        error: err?.message || String(err),
      });
    } finally {
      await resetVoiceTray({
        clearDraft: true,
        stopRecorder: true,
        stopDraftPlayback: true,
        deleteStoppedRecording: true,
      });
    }
  }, [
    isRecorderPreparing,
    isRecorderTrayVisible,
    matchId,
    recorderState.isRecording,
    resetVoiceTray,
    voiceState,
  ]);

  const stopRecording = useCallback(async () => {
    if (voiceCancelAfterStartRef.current) {
      return;
    }
    if (voiceRecordBusyRef.current) {
      voiceReleaseAfterStartRef.current = true;
      return;
    }
    if (
      voiceState !== "recording" ||
      (!recorderState.isRecording && !voiceRecordingStartedAtRef.current)
    ) {
      return;
    }

    try {
      voiceRecordBusyRef.current = true;
      const elapsedSinceStart = voiceRecordingStartedAtRef.current
        ? Date.now() - voiceRecordingStartedAtRef.current
        : MIN_VOICE_NOTE_DURATION_MS;
      if (elapsedSinceStart < 240) {
        await waitFor(240 - elapsedSinceStart);
      }

      logVoiceNoteEvent("recording stop", {
        matchId,
        elapsedSinceStart,
      });

      await recorder.stop();
      const uri = recorder.uri;
      const status = recorder.getStatus();
      const durationMs = Math.max(
        recorderState.durationMillis || 0,
        status.durationMillis || 0,
        elapsedSinceStart
      );

      logVoiceNoteEvent("recording captured", {
        matchId,
        uri,
        uriScheme: uri ? uri.split(":")[0] : null,
        mimeType: "audio/m4a",
        durationMs,
        uriPresent: !!uri,
      });

      if (!uri) {
        await resetVoiceTray({ clearDraft: true });
        showFeedbackNotice(
          "Voice note unavailable",
          "We couldn’t save that recording. Please try again.",
          "error"
        );
        return;
      }

      if (durationMs < MIN_VOICE_NOTE_DURATION_MS) {
        await deleteCachedAudioFile(uri);
        await resetVoiceTray({ clearDraft: true });
        showFeedbackNotice(
          "Voice note too short",
          "Hold a little longer to record your message.",
          "info"
        );
        return;
      }

      const voiceName = `voice-${Date.now()}.m4a`;
      await resetVoiceTray({ clearDraft: true });
      logVoiceNoteEvent("recording sending", {
        matchId,
        uri,
        mimeType: "audio/m4a",
        durationMs,
      });
      await uploadAndSendAttachment({
        uri,
        name: voiceName,
        type: "audio",
        mimeType: "audio/m4a",
        size: null,
        durationMs,
      });
    } catch (err: any) {
      await resetVoiceTray({ clearDraft: true });
      logVoiceNoteEvent("recording stop failed", {
        matchId,
        error: err?.message || String(err),
      });
      showFeedbackNotice(
        "Couldn’t finish recording",
        "Please try that voice note again.",
        "error"
      );
    } finally {
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => {});
      voiceRecordingStartedAtRef.current = null;
      voiceRecordBusyRef.current = false;
    }
  }, [
    deleteCachedAudioFile,
    matchId,
    recorder,
    recorderState.durationMillis,
    recorderState.isRecording,
    resetVoiceTray,
    showFeedbackNotice,
    uploadAndSendAttachment,
    voiceState,
  ]);

  useEffect(() => {
    finishVoiceRecordingRef.current = stopRecording;
  }, [stopRecording]);

  const sendVoiceDraft = useCallback(async () => {
    if (
      !voiceDraft ||
      !matchId ||
      sending ||
      voiceState === "sending" ||
      voiceSendLockRef.current
    ) {
      return;
    }
    if (composerRestrictionContent) {
      openChatRestrictionModal(composerRestrictionContent);
      return;
    }
    if (!isPremium) {
      promptPremiumForChatTool("Voice notes");
      return;
    }

    const replySnapshot = pendingReply;
    const tempId = `temp-audio-${Date.now()}`;
    const uploadPayload: LocalUploadPayload = {
      uri: voiceDraft.uri,
      name: voiceDraft.name,
      type: "audio",
      mimeType: voiceDraft.mimeType,
      size: voiceDraft.size,
      durationMs: voiceDraft.durationMs,
    };
    const optimisticMessage: ChatMessage = {
      id: tempId,
      sender_id: authUserId || "me",
      match: String(matchId),
      content: voiceDraft.name,
      message_type: "audio",
      file_url: voiceDraft.uri,
      file_name: voiceDraft.name,
      file_size: voiceDraft.size ?? undefined,
      audio_duration: voiceDraft.durationMs,
      reply_to: replySnapshot
        ? {
            id: replySnapshot.id,
            sender_id: replySnapshot.sender_id,
            message_type: replySnapshot.message_type,
            snippet: getReplySnippet(replySnapshot),
          }
        : null,
      reactions: [],
      is_read: false,
      is_mine: true,
      created_at: new Date().toISOString(),
      local_status: "sending",
      local_upload: uploadPayload,
      local_retry: buildLocalMediaRetryPayload(uploadPayload, replySnapshot?.id),
    };

    try {
      voiceSendLockRef.current = true;
      setSending(true);
      setIsRecorderPreparing(false);
      setIsRecorderTrayVisible(true);
      setVoiceState("sending");
      if (playingMessageId === getVoiceDraftPlaybackId(voiceDraft.id)) {
        await stopPlayback();
      }
      logVoiceNoteEvent("send start", {
        matchId,
        tempId,
        uri: uploadPayload.uri,
        mimeType: uploadPayload.mimeType || "audio/m4a",
        durationMs: uploadPayload.durationMs ?? null,
        replyToId: replySnapshot?.id || null,
      });
      setMessages((prev) => [...prev, optimisticMessage]);
      setPendingReply(null);

      const sentMessage = await uploadVoiceMessageToServer(
        uploadPayload,
        replySnapshot?.id
      );
      removeOfflineMediaMessageFromQueue(tempId);
      logVoiceNoteEvent("send success", {
        matchId,
        tempId,
        messageId: sentMessage.id,
      });
      setMessages((prev) =>
        prev.map((message) => (message.id === tempId ? sentMessage : message))
      );
      await resetVoiceTray({
        clearDraft: true,
      });
    } catch (err: any) {
      logVoiceNoteEvent("upload failure", {
        matchId,
        tempId,
        error:
          err?.response?.data?.detail ||
          err?.response?.data ||
          err?.message ||
          String(err),
      });
      const restrictionModalContent = mapChatRestrictionErrorToModalContent(err, {
        isPremium,
        isVerified,
        isMatched: isCurrentChatMatched,
        otherUserVerified,
      });

      if (restrictionModalContent) {
        setMessages((prev) => prev.filter((message) => message.id !== tempId));
        setPendingReply(replySnapshot);
        setIsRecorderPreparing(false);
        setIsRecorderTrayVisible(true);
        setVoiceState("preview");
        setPlaybackPositionMs(0);
        openChatRestrictionModal(restrictionModalContent);
        return;
      }

      if (
        promptPremiumFromError(err, {
          toolName: "Voice notes",
          triggerSource: "chat_tools",
          fallbackSubtitle:
            "Upgrade to Premium to keep sending voice notes and richer chat messages.",
        })
      ) {
        setMessages((prev) => prev.filter((message) => message.id !== tempId));
        setPendingReply(replySnapshot);
        setIsRecorderPreparing(false);
        setIsRecorderTrayVisible(true);
        setVoiceState("preview");
        setPlaybackPositionMs(0);
        return;
      }

      if (isNetworkSendError(err)) {
        const retryPayload = buildLocalMediaRetryPayload(
          uploadPayload,
          replySnapshot?.id
        );
        enqueueOfflineMediaMessage(tempId, retryPayload);
        setMessages((prev) =>
          prev.map((message) =>
            message.id === tempId
              ? {
                  ...message,
                  local_status: "failed",
                  local_upload: uploadPayload,
                  local_retry: retryPayload,
                }
              : message
          )
        );
        await resetVoiceTray({
          clearDraft: true,
        });
        showFeedbackNotice(
          "Voice note queued",
          "We’ll retry sending it when your connection returns.",
          "info"
        );
        return;
      }

      removeOfflineMediaMessageFromQueue(tempId);
      setMessages((prev) =>
        prev.map((message) =>
          message.id === tempId
            ? {
                ...message,
                local_status: "failed",
                local_upload: uploadPayload,
                local_retry: buildLocalMediaRetryPayload(
                  uploadPayload,
                  replySnapshot?.id
                ),
              }
            : message
        )
      );
      await resetVoiceTray({
        clearDraft: true,
      });
      showFeedbackNotice(
        "Voice note failed",
        "We couldn't send your voice note. Tap the failed row to retry.",
        "error"
      );
    } finally {
      setSending(false);
      voiceSendLockRef.current = false;
    }
  }, [
    authUserId,
    composerRestrictionContent,
    enqueueOfflineMediaMessage,
    isCurrentChatMatched,
    isPremium,
    isVerified,
    matchId,
    openChatRestrictionModal,
    otherUserVerified,
    pendingReply,
    playingMessageId,
    promptPremiumForChatTool,
    promptPremiumFromError,
    removeOfflineMediaMessageFromQueue,
    resetVoiceTray,
    sending,
    showFeedbackNotice,
    stopPlayback,
    uploadVoiceMessageToServer,
    voiceState,
    voiceDraft,
  ]);

  const retryFailedMessage = useCallback(async (failedMessage: ChatMessage) => {
    if (!matchId) return;
    if (
      inFlightMediaRetryIdsRef.current.has(failedMessage.id) ||
      inFlightTextRetryIdsRef.current.has(failedMessage.id)
    ) {
      return;
    }

    try {
      logVoiceNoteEvent("retry start", {
        matchId,
        messageId: failedMessage.id,
        messageType: failedMessage.message_type,
      });
      if (failedMessage.message_type === "text") {
        const didRetryTextMessage = await retryQueuedTextMessage(failedMessage.id);
        if (didRetryTextMessage) {
          logVoiceNoteEvent("retry success", {
            matchId,
            messageId: failedMessage.id,
            resolvedId:
              messagesRef.current.find((message) => message.id === failedMessage.id)
                ?.id || failedMessage.id,
          });
        }
        return;
      }

      if (
        (failedMessage.message_type === "image" || failedMessage.message_type === "video") &&
        retryQueuedVisualMediaUpload(failedMessage)
      ) {
        return;
      }

      const didRetryMediaMessage = await retryQueuedMediaMessage(failedMessage.id);
      if (didRetryMediaMessage) {
        logVoiceNoteEvent("retry success", {
          matchId,
          messageId: failedMessage.id,
          resolvedId:
            messagesRef.current.find((message) => message.id === failedMessage.id)
              ?.id || failedMessage.id,
        });
        return;
      }

      if (offlineMediaQueueRef.current.has(failedMessage.id)) {
        showFeedbackNotice(
          failedMessage.message_type === "audio"
            ? "Voice note still pending"
            : "Attachment still pending",
          failedMessage.message_type === "audio"
            ? "We still couldn't send it. Tap again when your connection is steadier."
            : "We still couldn't send it. We'll retry when your connection is steadier.",
          "error"
        );
      }
    } catch (err: any) {
      logVoiceNoteEvent("retry failed", {
        matchId,
        messageId: failedMessage.id,
        error:
          err?.response?.data?.detail ||
          err?.response?.data ||
          err?.message ||
          String(err),
      });
      const restrictionModalContent = mapChatRestrictionErrorToModalContent(err, {
        isPremium,
        isVerified,
        isMatched: isCurrentChatMatched,
        otherUserVerified,
      });
      if (restrictionModalContent) {
        if (failedMessage.message_type === "text") {
          setMessages((prev) =>
            prev.filter((message) => message.id !== failedMessage.id)
          );
        }
        openChatRestrictionModal(restrictionModalContent);
        return;
      }

      if (
        promptPremiumFromError(err, {
          toolName:
            failedMessage.message_type === "audio"
              ? "Voice notes"
              : "Unlimited chat",
          triggerSource:
            failedMessage.message_type === "audio"
              ? "chat_tools"
              : "chat_restriction",
          fallbackSubtitle:
            failedMessage.message_type === "audio"
              ? "Upgrade to Premium to keep sending voice notes."
              : "Your free plan limit has been reached. Upgrade to continue messaging.",
        })
      ) {
        if (failedMessage.message_type === "text") {
          setMessages((prev) =>
            prev.filter((message) => message.id !== failedMessage.id)
          );
        }
        return;
      }

      setMessages((prev) =>
        prev.map((message) =>
          message.id === failedMessage.id
            ? {
                ...message,
                local_status: "failed",
              }
            : message
        )
      );

      if (failedMessage.message_type !== "text") {
        showFeedbackNotice(
          failedMessage.message_type === "audio"
            ? "Voice note still pending"
            : "Attachment still pending",
          failedMessage.message_type === "audio"
            ? "We still couldn't send it. Tap again when your connection is steadier."
            : "We still couldn't send it. Tap again when your connection is steadier.",
          "error"
        );
      }
    }
  }, [
    inFlightMediaRetryIdsRef,
    isCurrentChatMatched,
    isPremium,
    isVerified,
    matchId,
    openChatRestrictionModal,
    retryQueuedMediaMessage,
    otherUserVerified,
    promptPremiumFromError,
    retryQueuedVisualMediaUpload,
    retryQueuedTextMessage,
    showFeedbackNotice,
  ]);

  const openCampusPremiumPage = useCallback(() => {
    setPremiumUpsellState(null);
    router.push("/settings/campus-verified" as any);
  }, []);

  const toggleEmojiPanel = useCallback(() => {
    if (voiceState !== "idle" || isRecorderTrayVisible) {
      return;
    }

    if (showEmojiPicker) {
      setShowEmojiPicker(false);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 80);
      return;
    }

    closeAttachMenu();
    // Always close keyboard first, then reveal emoji panel so surfaces don't stack.
    Keyboard.dismiss();
    const delay = keyboardVisible ? 120 : 0;
    setTimeout(() => {
      setShowEmojiPicker(true);
    }, delay);
  }, [closeAttachMenu, isRecorderTrayVisible, keyboardVisible, showEmojiPicker, voiceState]);

  const focusComposerInput = useCallback(() => {
    if (isRecorderTrayVisible || sending) {
      return;
    }

    closeAttachMenu();
    setShowEmojiPicker(false);
    setIsComposerFocused(true);

    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, [closeAttachMenu, isRecorderTrayVisible, sending]);

  const handleComposerFocus = useCallback(() => {
    // Focusing the text field hands control back to the system keyboard.
    setIsComposerFocused(true);
    closeAttachMenu();
    setShowEmojiPicker(false);
  }, [closeAttachMenu]);

  const handleComposerBlur = useCallback(() => {
    setIsComposerFocused(false);
    stopLocalTyping();
  }, [stopLocalTyping]);

  const handleComposerInputChange = useCallback((value: string) => {
    setInput(value);
    if (!matchId) return;

    const shouldType = value.trim().length > 0;
    if (!shouldType) {
      stopLocalTyping();
      return;
    }

    const now = Date.now();
    if (
      !isTypingLocalRef.current ||
      now - lastTypingSentAtRef.current >= TYPING_TRUE_THROTTLE_MS
    ) {
      isTypingLocalRef.current = true;
      lastTypingSentAtRef.current = now;
      void sendTypingSignal(true);
    } else {
      isTypingLocalRef.current = true;
    }

    clearTypingStopTimeout();
    typingStopTimeoutRef.current = setTimeout(() => {
      stopLocalTyping();
    }, TYPING_STOP_DEBOUNCE_MS);
  }, [clearTypingStopTimeout, matchId, sendTypingSignal, stopLocalTyping]);

  // Live cursor position in the composer. Without this the picker always
  // appended to the end of the message, so inserting an emoji mid-sentence
  // was impossible — it silently jumped to the end instead.
  const composerSelectionRef = useRef({ start: 0, end: 0 });

  const handleComposerSelectionChange = useCallback(
    (event: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => {
      const { start, end } = event.nativeEvent.selection;
      composerSelectionRef.current = { start, end };
    },
    []
  );

  const handleEmojiSelect = useCallback((emoji: string) => {
    setInput((prev) => {
      const { start, end } = composerSelectionRef.current;
      // Guard against a stale selection pointing past the current text (can
      // happen right after a send clears the input).
      const safeStart = Math.max(0, Math.min(start, prev.length));
      const safeEnd = Math.max(safeStart, Math.min(end, prev.length));
      const next = `${prev.slice(0, safeStart)}${emoji}${prev.slice(safeEnd)}`;
      const caret = safeStart + emoji.length;
      composerSelectionRef.current = { start: caret, end: caret };
      return next;
    });
  }, []);

  // rn-emoji-keyboard hands back an EmojiType object, not a bare string.
  const handleEmojiKeyboardSelect = useCallback(
    (emojiObject: EmojiType) => {
      handleEmojiSelect(emojiObject.emoji);
    },
    [handleEmojiSelect]
  );

  const removeLastGrapheme = useCallback((value: string) => {
    const SegmenterCtor = (Intl as any)?.Segmenter;
    if (SegmenterCtor) {
      const segmenter = new SegmenterCtor(undefined, { granularity: "grapheme" });
      const segments = Array.from(segmenter.segment(value), (part: any) => part.segment as string);
      segments.pop();
      return segments.join("");
    }

    const codepoints = Array.from(value);
    codepoints.pop();
    return codepoints.join("");
  }, []);

  const handleEmojiBackspace = useCallback(() => {
    setInput((prev) => {
      if (!prev) return prev;
      return removeLastGrapheme(prev);
    });
  }, [removeLastGrapheme]);

  const clearDeleteRepeat = useCallback(() => {
    if (deleteRepeatTimeoutRef.current) {
      clearTimeout(deleteRepeatTimeoutRef.current);
      deleteRepeatTimeoutRef.current = null;
    }
    if (deleteRepeatIntervalRef.current) {
      clearInterval(deleteRepeatIntervalRef.current);
      deleteRepeatIntervalRef.current = null;
    }
  }, []);

  const startDeleteRepeat = useCallback(() => {
    clearDeleteRepeat();
    deleteRepeatTimeoutRef.current = setTimeout(() => {
      deleteRepeatIntervalRef.current = setInterval(() => {
        setInput((prev) => {
          if (!prev) return prev;
          return removeLastGrapheme(prev);
        });
      }, 70);
    }, 240);
  }, [clearDeleteRepeat, removeLastGrapheme]);

  const playAudioPlayback = useCallback(async (message: ChatMessage, startPositionMs = 0) => {
    if (!message.file_url) return;

    try {
      await stopPlayback();
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });

      const player = createAudioPlayer(
        { uri: message.file_url },
        { updateInterval: 320 }
      );

      playbackSubscriptionRef.current = player.addListener(
        "playbackStatusUpdate",
        (status: AudioStatus) => {
          setPlaybackPositionMs(Math.round((status.currentTime || 0) * 1000));
          if (status.didJustFinish) {
            playbackSubscriptionRef.current?.remove();
            playbackSubscriptionRef.current = null;
            player.remove();
            soundRef.current = null;
            playingMessageIdRef.current = null;
            setPlayingMessageId(null);
            setPlaybackPositionMs(0);
          }
        }
      );

      if (startPositionMs > 0) {
        await player.seekTo(startPositionMs / 1000);
      }

      player.play();

      soundRef.current = player;
      playingMessageIdRef.current = message.id;
      setPlayingMessageId(message.id);
      setPlaybackPositionMs(startPositionMs);
    } catch (err: any) {
      console.log("PLAY AUDIO ERROR:", err?.message || err);
      playingMessageIdRef.current = null;
      setPlayingMessageId(null);
      setPlaybackPositionMs(0);
    }
  }, [stopPlayback]);

  const toggleAudioPlayback = useCallback(async (message: ChatMessage) => {
    if (!message.file_url) return;

    if (playingMessageId === message.id) {
      await stopPlayback();
      return;
    }

    await playAudioPlayback(message);
  }, [playAudioPlayback, playingMessageId, stopPlayback]);

  const toggleVoiceDraftPlayback = useCallback(async () => {
    if (!voiceDraft) return;

    const draftPlaybackId = getVoiceDraftPlaybackId(voiceDraft.id);
    if (playingMessageId === draftPlaybackId) {
      await stopPlayback();
      return;
    }

    await playAudioPlayback({
      id: draftPlaybackId,
      sender_id: authUserId || "me",
      match: String(matchId || "draft"),
      content: voiceDraft.name,
      message_type: "audio",
      file_url: voiceDraft.uri,
      file_name: voiceDraft.name,
      file_size: voiceDraft.size ?? undefined,
      audio_duration: voiceDraft.durationMs,
      reply_to: null,
      reactions: [],
      is_read: false,
      is_mine: true,
      created_at: new Date().toISOString(),
    });
  }, [
    authUserId,
    matchId,
    playAudioPlayback,
    playingMessageId,
    stopPlayback,
    voiceDraft,
  ]);

  const scrubAudioPlayback = useCallback(async (
    message: ChatMessage,
    tapX: number,
    allowPlaybackStart = true
  ) => {
    if (!message.file_url || !message.audio_duration) return;

    const waveformWidth = waveformWidthRef.current[message.id] || 0;
    if (waveformWidth <= 0) return;

    const progress = Math.max(0, Math.min(1, tapX / waveformWidth));
    const targetPositionMs = Math.round(progress * message.audio_duration);

    try {
      if (playingMessageIdRef.current === message.id && soundRef.current) {
        await soundRef.current.seekTo(targetPositionMs / 1000);
        soundRef.current.play();
        setPlaybackPositionMs(targetPositionMs);
        return;
      }

      if (!allowPlaybackStart) {
        return;
      }

      await playAudioPlayback(message, targetPositionMs);
    } catch (err: any) {
      console.log("SCRUB AUDIO ERROR:", err?.message || err);
    }
  }, [playAudioPlayback]);

  const getReplyPanHandlers = useCallback((message: ChatMessage) => {
    const cached = replyPanHandlersRef.current[message.id];
    if (cached) {
      return cached;
    }

    const resetReplySwipe = () => {
      Animated.spring(getSwipeValue(message.id), {
        toValue: 0,
        useNativeDriver: true,
        friction: 7,
        tension: 80,
      }).start(() => {
        replyTriggerRef.current[message.id] = false;
      });
    };

    const handlers = PanResponder.create({
      onMoveShouldSetPanResponder: (_, gestureState) =>
        Math.abs(gestureState.dx) > 14 &&
        Math.abs(gestureState.dx) > Math.abs(gestureState.dy),
      onPanResponderMove: (_, gestureState) => {
        const x = Math.max(0, Math.min(72, gestureState.dx));
        getSwipeValue(message.id).setValue(x);

        if (x > 56 && !replyTriggerRef.current[message.id]) {
          replyTriggerRef.current[message.id] = true;
          Haptics.selectionAsync().catch(() => {});
          setPendingReply(messageByIdRef.current[message.id] || message);
        }
      },
      onPanResponderRelease: () => {
        resetReplySwipe();
      },
      onPanResponderTerminate: () => {
        resetReplySwipe();
      },
    }).panHandlers;

    replyPanHandlersRef.current[message.id] = handlers;
    return handlers;
  }, [getSwipeValue]);

  const MessageBubble = useCallback((item: ChatMessage) => {
    const isMedia =
      item.message_type !== "text" && item.message_type !== "call" && item.message_type !== "call_log";
    const isMine = !!item.is_mine;
    const isFocused = focusedMessageId === item.id;
    const swipeTranslate = getSwipeValue(item.id);
    const panHandlers = getReplyPanHandlers(item);
    const reactionSummary = summarizeReactions(item.reactions || [], currentUserId);
    const visibleReactions = reactionSummary.slice(0, 4);
    const parsedText =
      item.message_type === "text" ? parseReplyBody(item.content || "") : null;
    const replySnippet = item.reply_to?.snippet || parsedText?.reply || null;
    const replyMessage = item.reply_to
      ? messageByIdRef.current[item.reply_to.id]
      : undefined;
    const replySenderName =
      item.reply_to?.sender_id === currentUserId
        ? "You"
        : displayOtherName;
    const replyIsVoice = item.reply_to?.message_type === "audio";
    const replyVoiceText = replyIsVoice
      ? `Voice message · ${formatDuration(replyMessage?.audio_duration)}`
      : null;
    const audioProgress =
      item.message_type === "audio" && item.audio_duration
        ? Math.min(
            1,
            (playingMessageId === item.id ? playbackPositionMs : 0) / item.audio_duration
          )
        : 0;
    const audioWaveform =
      item.message_type === "audio"
        ? createWaveformPeaks(`${item.id}:${item.audio_duration || 0}:${item.content || ""}`)
        : [];

    const tickIcon = () => {
      if (!isMine) return null;

      if (item.local_status === "sending") {
        return <MaterialIcons name="schedule" size={12} color="rgba(37,58,32,0.65)" />;
      }

      if (item.local_status === "failed") {
        return <MaterialIcons name="error-outline" size={12} color="#D32F2F" />;
      }

      if (item.is_read === true || !!item.read_at) {
        return <Tick status="read" />;
      }

      if (!!item.delivered_at) {
        return <Tick status="delivered" />;
      }

      return <Tick status="sent" />;
    };

    const mediaLabel = () => {
      const viewOnceTag = (item.file_name || "").toLowerCase().includes("view-once")
        ? " (view once)"
        : "";

      switch (item.message_type) {
        case "image":
          return `Photo${viewOnceTag}${item.file_name ? ` · ${item.file_name}` : ""}`;
        case "video":
          return `Video${item.file_name ? ` · ${item.file_name}` : ""}`;
        case "audio": {
          const secs = item.audio_duration
            ? Math.round(item.audio_duration / 1000)
            : null;
          const dur = secs != null ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : "";
          return `Voice note${dur ? `  -  ${dur}` : ""}`;
        }
        case "file":
          return item.file_name || "File";
        default:
          return item.file_name || "Attachment";
      }
    };

    const renderHighlightedContent = (content: string) => {
      if (!normalizedSearch) {
        return (
          <Text style={[styles.messageText, isMine && styles.mineMessageText]}>
            {content}
          </Text>
        );
      }

      const lower = content.toLowerCase();
      const query = normalizedSearch;
      const parts: { text: string; match: boolean }[] = [];
      let cursor = 0;

      while (cursor < content.length) {
        const found = lower.indexOf(query, cursor);
        if (found === -1) {
          parts.push({ text: content.slice(cursor), match: false });
          break;
        }
        if (found > cursor) {
          parts.push({ text: content.slice(cursor, found), match: false });
        }
        parts.push({ text: content.slice(found, found + query.length), match: true });
        cursor = found + query.length;
      }

      return (
        <Text style={[styles.messageText, isMine && styles.mineMessageText]}>
          {parts.map((part, index) => (
            <Text
              key={`${item.id}-part-${index}`}
              style={
                part.match
                  ? [
                      styles.highlightText,
                      isMine ? styles.highlightTextMine : styles.highlightTextTheirs,
                    ]
                  : undefined
              }
            >
              {part.text}
            </Text>
          ))}
        </Text>
      );
    };

    const entryProgress = getMessageEntryValue(item.id);

    return (
      <Animated.View
        style={{
          opacity: entryProgress,
          transform: [
            {
              translateY: entryProgress.interpolate({
                inputRange: [0, 1],
                outputRange: [14, 0],
              }),
            },
            {
              scale: entryProgress.interpolate({
                inputRange: [0, 1],
                outputRange: [0.98, 1],
              }),
            },
            { translateX: swipeTranslate },
          ],
        }}
        {...panHandlers}
      >
      <Pressable
        style={[styles.bubbleWrap, isMine ? styles.mineWrap : styles.theirsWrap]}
        disabled={item.local_status !== "failed"}
        onPress={() => retryFailedMessage(item)}
        onLongPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          setFocusedMessageId(item.id);
          setMessageOptionsTarget(item);
        }}
      >
        {/* Avatar thumbnail on their side */}
        {!isMine && (
          <View style={styles.avatarThumbWrap}>
            <AppAvatar
              uri={otherPhoto}
              name={otherName}
              size={22}
              imageStyle={styles.avatarThumb}
              fallbackStyle={styles.avatarThumbPlaceholder}
              initialsStyle={styles.avatarThumbInitial}
              logKey={`chat-thread-thumb:${matchId}`}
            />
          </View>
        )}

        <View style={[styles.bubbleColumn, replySnippet ? styles.bubbleColumnWithQuote : null]}>
          <View
            style={[
              styles.bubble,
              isMine ? styles.mineBubble : styles.theirsBubble,
              item.deleted_for_everyone && styles.systemMessageBubble,
              isMedia && styles.mediaBubble,
              replySnippet ? styles.bubbleWithQuote : null,
              item.local_status === "failed" && styles.failedBubble,
              isFocused && styles.focusedBubble,
            ]}
          >
          {isMine && !item.deleted_for_everyone ? (
            <LinearGradient
              colors={["#A855F7", "#4F8DFF"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.mineBubbleGradient}
              pointerEvents="none"
            />
          ) : null}

          {replySnippet ? (
            <View
              style={[
                styles.replyPreviewInBubble,
                isMine ? styles.replyPreviewInBubbleMine : styles.replyPreviewInBubbleTheirs,
              ]}
            >
              <View
                style={[
                  styles.replyPreviewAccent,
                  isMine ? styles.replyPreviewAccentMine : styles.replyPreviewAccentTheirs,
                ]}
              />
              <View style={styles.replyPreviewContent}>
                <Text
                  style={[
                    styles.replyPreviewSender,
                    isMine ? styles.replyPreviewSenderMine : styles.replyPreviewSenderTheirs,
                  ]}
                  numberOfLines={1}
                >
                  {replySenderName}
                </Text>
                {replyIsVoice ? (
                  <View style={styles.replyVoiceRow}>
                    <MaterialIcons
                      name="mic"
                      size={13}
                      color={isMine ? "#FFFFFF" : "#3A3560"}
                    />
                    <Text
                      style={[
                        styles.replyPreviewInBubbleText,
                        isMine ? styles.replyPreviewTextMine : styles.replyPreviewTextTheirs,
                      ]}
                      numberOfLines={2}
                    >
                      {replyVoiceText}
                    </Text>
                  </View>
                ) : (
                  <Text
                    style={[
                      styles.replyPreviewInBubbleText,
                      isMine ? styles.replyPreviewTextMine : styles.replyPreviewTextTheirs,
                    ]}
                    numberOfLines={2}
                  >
                    {replySnippet}
                  </Text>
                )}
              </View>
            </View>
          ) : null}

          {/* Tombstone for messages deleted for everyone */}
          {item.deleted_for_everyone ? (
            <View style={styles.tombstoneRow}>
              <MaterialIcons name="info-outline" size={13} color="#9AA3B2" />
              <Text style={styles.tombstoneText}>
                This message was deleted
              </Text>
            </View>
          ) : item.message_type === "audio" ? (
            <View style={[styles.audioRow, isMine && styles.audioRowMine]}>
              <Pressable
                style={[
                  styles.audioPlayButton,
                  isMine && styles.audioPlayButtonMine,
                  item.local_status === "failed" && styles.audioPlayButtonFailed,
                ]}
                onPress={() => toggleAudioPlayback(item)}
              >
                <MaterialIcons
                  name={playingMessageId === item.id ? "pause" : "play-arrow"}
                  size={18}
                  color="#FFFFFF"
                />
              </Pressable>
              <View style={styles.audioMetaWrap}>
                <View style={styles.audioHeaderRow}>
                  <Text style={[styles.audioTitle, isMine && styles.mineMessageText]}>
                    Voice note
                  </Text>
                  {item.local_status === "sending" ? (
                    <View style={styles.audioStatusPill}>
                      <Text style={styles.audioStatusPillText}>Sending</Text>
                    </View>
                  ) : item.local_status === "failed" ? (
                    <View style={[styles.audioStatusPill, styles.audioStatusPillFailed]}>
                      <Text
                        style={[
                          styles.audioStatusPillText,
                          styles.audioStatusPillTextFailed,
                        ]}
                      >
                        Retry
                      </Text>
                    </View>
                  ) : null}
                </View>
                <View
                  style={styles.audioWaveform}
                  onLayout={(event) => {
                    waveformWidthRef.current[item.id] = event.nativeEvent.layout.width;
                  }}
                  onStartShouldSetResponder={() => true}
                  onMoveShouldSetResponder={() => true}
                  onResponderTerminationRequest={() => false}
                  onResponderGrant={(event) => {
                    Haptics.selectionAsync().catch(() => {});
                    void scrubAudioPlayback(item, event.nativeEvent.locationX, true);
                  }}
                  onResponderMove={(event) => {
                    void scrubAudioPlayback(item, event.nativeEvent.locationX, false);
                  }}
                  onResponderRelease={(event) => {
                    void scrubAudioPlayback(item, event.nativeEvent.locationX, false);
                  }}
                >
                  {audioWaveform.map((peak, index) => {
                    const isPlayed = index / Math.max(audioWaveform.length - 1, 1) <= audioProgress;
                    return (
                      <View
                        key={`${item.id}-wave-${index}`}
                        style={[
                          styles.audioWaveBar,
                          { height: 6 + peak * 18 },
                          isMine && styles.audioWaveBarMine,
                          isPlayed
                            ? isMine
                              ? styles.audioWaveBarPlayedMine
                              : styles.audioWaveBarPlayed
                            : isMine
                              ? styles.audioWaveBarUnplayedMine
                              : styles.audioWaveBarUnplayed,
                        ]}
                      />
                    );
                  })}
                </View>
                <Text style={[styles.audioMetaText, isMine && styles.mineTimestamp]}>
                  {playingMessageId === item.id
                    ? `${formatDuration(playbackPositionMs)} / ${formatDuration(item.audio_duration)}`
                    : formatDuration(item.audio_duration)}
                </Text>
                {item.local_status === "sending" ? (
                  <Text style={styles.audioStateText}>Uploading voice note…</Text>
                ) : item.local_status === "failed" ? (
                  <Text style={styles.audioStateErrorText}>
                    Voice note not sent. Tap to retry.
                  </Text>
                ) : null}
              </View>
            </View>
          ) : isMedia ? (
            <Text style={[styles.mediaLabel, isMine && styles.mineMessageText]}>
              {mediaLabel()}
            </Text>
          ) : (
            renderHighlightedContent(parsedText?.body || item.content)
          )}
            <View style={styles.metaRow}>
              <Text style={[styles.timestamp, isMine && styles.mineTimestamp]}>
                {new Date(item.created_at).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </Text>
              {isMine ? (
                <View style={styles.tickWrap}>{tickIcon()}</View>
              ) : null}
            </View>
          </View>

          {visibleReactions.length > 0 ? (
            <View
              style={[
                styles.reactionClusterRow,
                isMine ? styles.reactionClusterMine : styles.reactionClusterTheirs,
              ]}
            >
              {visibleReactions.map((reaction) => (
                <AnimatedReactionBubble
                  key={`${item.id}-${reaction.emoji}`}
                  animationKey={`${reaction.emoji}-${reaction.count}-${reaction.includesCurrentUser ? "mine" : "other"}`}
                  style={styles.reactionEmojiWrap}
                >
                  <Text
                    style={[
                      styles.reactionEmoji,
                      reaction.includesCurrentUser && styles.reactionEmojiMine,
                    ]}
                  >
                    {reaction.emoji}
                  </Text>
                </AnimatedReactionBubble>
              ))}
            </View>
          ) : null}
        </View>
      </Pressable>
      </Animated.View>
    );
  }, [
    currentUserId,
    focusedMessageId,
    getMessageEntryValue,
    matchId,
    normalizedSearch,
    getSwipeValue,
    getReplyPanHandlers,
    otherName,
    otherPhoto,
    playingMessageId,
    playbackPositionMs,
    retryFailedMessage,
    scrubAudioPlayback,
    toggleAudioPlayback,
  ]);
  void MessageBubble;
  const openMessageOptions = useCallback((message: ChatMessage) => {
    setFocusedMessageId(message.id);
    setMessageOptionsTarget(message);
  }, []);

  const openImageViewer = useCallback((uri: string) => {
    const next = String(uri || "").trim();
    if (!next) return;
    setImageViewerUri(next);
    setIsImageViewerVisible(true);
  }, []);

  const closeImageViewer = useCallback(() => {
    setIsImageViewerVisible(false);
  }, []);

  const renderRow = useCallback(({ item }: { item: ChatRow }) => {
    if (item.type === "separator") {
      return (
        <View style={styles.separatorWrap}>
          <View style={styles.separatorLine} />
          <Text style={styles.separatorText}>{item.label}</Text>
          <View style={styles.separatorLine} />
        </View>
      );
    }
    const message = item.message;
    const presentation = messagePresentationById.get(message.id);
    return (
      <ChatMessageRow
        message={message}
        currentUserId={currentUserId}
        findReplyMessage={(messageId) => messageByIdRef.current[messageId]}
        normalizedSearch={normalizedSearch}
        otherName={displayOtherName}
        otherPhoto={displayOtherPhoto}
        matchId={String(matchId || "")}
        groupPosition={presentation?.groupPosition || "single"}
        showAvatar={presentation?.showAvatar ?? !message.is_mine}
        isFocused={focusedMessageId === message.id}
        isPlaying={playingMessageId === message.id}
        playbackPositionMs={playingMessageId === message.id ? playbackPositionMs : 0}
        waveformWidthRef={waveformWidthRef}
        getMessageEntryValue={getMessageEntryValue}
        getSwipeValue={getSwipeValue}
        getReplyPanHandlers={getReplyPanHandlers}
        retryFailedMessage={retryFailedMessage}
        cancelMediaUpload={cancelMediaUpload}
        toggleAudioPlayback={toggleAudioPlayback}
        scrubAudioPlayback={scrubAudioPlayback}
        onOpenImageViewer={openImageViewer}
        onOpenMessageOptions={openMessageOptions}
        onPromptCallAgain={handlePromptCallAgain}
      />
    );
  }, [
    currentUserId,
    focusedMessageId,
    getMessageEntryValue,
    getReplyPanHandlers,
    getSwipeValue,
    matchId,
    messagePresentationById,
    normalizedSearch,
    openMessageOptions,
    openImageViewer,
    displayOtherName,
    displayOtherPhoto,
    playbackPositionMs,
    playingMessageId,
    retryFailedMessage,
    cancelMediaUpload,
    scrubAudioPlayback,
    handlePromptCallAgain,
    toggleAudioPlayback,
  ]);

  const handleMessagesScroll = useCallback((event: any) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    messagesScrollOffsetRef.current = contentOffset.y;
    const dist = contentSize.height - (contentOffset.y + layoutMeasurement.height);

    if (
      contentOffset.y <= LOAD_OLDER_HISTORY_TOP_THRESHOLD &&
      hasOlderHistoryRef.current &&
      !isLoadingOlderHistoryRef.current
    ) {
      void loadOlderMessages();
    }

    const nextNearBottom = dist < 120;
    if (nextNearBottom !== isNearBottomRef.current) {
      isNearBottomRef.current = nextNearBottom;

      if (isNearBottomRef.current) {
        if (firstUnseenIncomingMessageIdRef.current) {
          setFirstUnseenIncomingMessageId(null);
        }
        syncConversationReadState("scroll_near_bottom");
      }
    }

    const nextShowJump = dist > 220;
    if (nextShowJump !== showJumpToLatestRef.current) {
      showJumpToLatestRef.current = nextShowJump;
      setShowJumpToLatest(nextShowJump);
    }
  }, [loadOlderMessages, syncConversationReadState]);

  const handleMessagesContentSizeChange = useCallback((_: number, nextContentHeight: number) => {
    const pendingPrependAdjustment = pendingPrependAdjustmentRef.current;
    const previousContentHeight = messagesContentHeightRef.current;
    messagesContentHeightRef.current = nextContentHeight;

    if (pendingPrependAdjustment) {
      pendingPrependAdjustmentRef.current = null;
      const contentHeightDelta =
        nextContentHeight - pendingPrependAdjustment.previousContentHeight;

      if (contentHeightDelta > 0) {
        requestAnimationFrame(() => {
          listRef.current?.scrollToOffset({
            offset:
              pendingPrependAdjustment.previousOffsetY + contentHeightDelta,
            animated: false,
          });
        });
        return;
      }
    }

    if (nextContentHeight < previousContentHeight) {
      return;
    }

    if (isNearBottomRef.current) {
      listRef.current?.scrollToEnd({ animated: true });
    }
  }, []);

  const handleJumpToLatest = useCallback(() => {
    listRef.current?.scrollToEnd({ animated: true });
    showJumpToLatestRef.current = false;
    isNearBottomRef.current = true;
    setFirstUnseenIncomingMessageId(null);
    setShowJumpToLatest(false);
    syncConversationReadState("jump_to_latest");
  }, [syncConversationReadState]);

  const handleOpenCameraFromMenu = useCallback(() => {
    runAttachMenuAction(openCamera);
  }, [openCamera, runAttachMenuAction]);

  const handleOpenGalleryFromMenu = useCallback(() => {
    runAttachMenuAction(openGallery);
  }, [openGallery, runAttachMenuAction]);

  const handlePickAudioFromMenu = useCallback(() => {
    runAttachMenuAction(pickAudioFile);
  }, [pickAudioFile, runAttachMenuAction]);

  const handlePickFileFromMenu = useCallback(() => {
    runAttachMenuAction(pickFile);
  }, [pickFile, runAttachMenuAction]);

  useEffect(() => {
    if (showAttachMenu) {
      setIsAttachMenuMounted(true);
      attachMenuBackdropOpacity.setValue(0);
      attachMenuOpacity.setValue(0);
      attachMenuScale.setValue(0.95);
      attachMenuTranslateY.setValue(18);

      Animated.parallel([
        Animated.timing(attachMenuBackdropOpacity, {
          toValue: 1,
          duration: 170,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(attachMenuOpacity, {
          toValue: 1,
          duration: 190,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(attachMenuScale, {
          toValue: 1,
          duration: 190,
          easing: Easing.out(Easing.back(1.2)),
          useNativeDriver: true,
        }),
        Animated.timing(attachMenuTranslateY, {
          toValue: 0,
          duration: 190,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();

      return;
    }

    if (!isAttachMenuMounted) {
      return;
    }

    Animated.parallel([
      Animated.timing(attachMenuBackdropOpacity, {
        toValue: 0,
        duration: 130,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(attachMenuOpacity, {
        toValue: 0,
        duration: 120,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(attachMenuScale, {
        toValue: 0.97,
        duration: 140,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(attachMenuTranslateY, {
        toValue: 8,
        duration: 140,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setIsAttachMenuMounted(false);
      }
    });
  }, [
    attachMenuBackdropOpacity,
    attachMenuOpacity,
    attachMenuScale,
    attachMenuTranslateY,
    isAttachMenuMounted,
    showAttachMenu,
  ]);

  const clearPendingReply = useCallback(() => {
    setPendingReply(null);
  }, []);

  const renderChatHeader = useCallback(() => (
    <View
      style={styles.headerWrap}
      onLayout={(event) => {
        const nextHeight = Math.round(event.nativeEvent.layout.height);
        if (nextHeight && nextHeight !== headerHeightRef.current) {
          headerHeightRef.current = nextHeight;
          setHeaderHeight(nextHeight);
        }
      }}
    >
      <SolidSurface intensity={24} tint="light" style={styles.headerBlur}>
        <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
          <Pressable
            style={styles.backButton}
            onPress={() =>
              goBackOrFallback({
                signedInFallback: "/(tabs)/chat",
                signedOutFallback: "/login",
              })
            }
            hitSlop={10}
          >
            <MaterialIcons name="arrow-back" size={22} color="#1F2430" />
          </Pressable>

          <Pressable
            style={styles.headerUser}
            onPress={openProfileOrStatus}
            disabled={!headerProfile?.user_id}
          >
            <View style={styles.headerAvatarWrap}>
              <AppAvatar
                uri={displayOtherPhoto}
                name={displayOtherName}
                size={44}
                imageStyle={styles.headerAvatar}
                fallbackStyle={styles.headerAvatarPlaceholder}
                initialsStyle={styles.headerAvatarInitial}
                logKey={`chat-thread-header:${matchId}`}
              />
              {otherPresenceLabel ? (
                <View
                  style={[
                    styles.headerOnlineDot,
                    otherPresenceLabel === "Online"
                      ? styles.headerDotOnline
                      : styles.headerDotOffline,
                  ]}
                />
              ) : null}
            </View>

            <View style={styles.headerMeta}>
              <View style={styles.headerNameRow}>
                <Text style={styles.headerName} numberOfLines={1}>
                  {displayOtherName}
                </Text>
                {headerProfile?.is_verified ? <VerifiedBadge variant="campus" size={12} /> : null}
                {headerProfile?.is_premium ? <VerifiedBadge variant="premium" size={12} /> : null}
              </View>
              {otherPresenceLabel ? (
                <View style={styles.headerStatusRow}>
                  <View
                    style={[
                      styles.headerStatusDot,
                      otherPresenceLabel === "Online"
                        ? styles.headerStatusDotOnline
                        : styles.headerStatusDotOffline,
                    ]}
                  />
                  <Text style={styles.headerStatusText} numberOfLines={1}>
                    {otherPresenceLabel}
                  </Text>
                </View>
              ) : null}
            </View>

          </Pressable>

          <View style={styles.headerActions}>
            <Pressable
              style={styles.headerActionBtn}
              onPress={() => {
                void startCall("voice");
              }}
              disabled={sendingCallType !== null}
            >
              <MaterialIcons
                name="call"
                size={19}
                color={isPremium ? "#8B5CF6" : "#64748B"}
              />
            </Pressable>
            <Pressable
              style={styles.headerActionBtn}
              onPress={() => {
                void startCall("video");
              }}
              disabled={sendingCallType !== null}
            >
              <MaterialIcons
                name="videocam"
                size={19}
                color={isPremium ? "#8B5CF6" : "#64748B"}
              />
            </Pressable>
            <Pressable
              style={styles.headerActionBtn}
              onPress={() => {
                setShowSearch((v) => !v);
                if (showSearch) setSearchQuery("");
              }}
            >
              <MaterialIcons
                name={showSearch ? "close" : "search"}
                size={18}
                color="#475569"
              />
            </Pressable>
            <Pressable
              style={styles.headerActionBtn}
              onPress={openConversationMenu}
            >
              <MaterialIcons name="more-vert" size={18} color="#475569" />
            </Pressable>
          </View>
        </View>
      </SolidSurface>
    </View>
  ), [
    headerProfile,
    isPremium,
    matchId,
    openProfileOrStatus,
    displayOtherName,
    displayOtherPhoto,
    otherPresenceLabel,
    openConversationMenu,
    sendingCallType,
    showSearch,
    startCall,
    insets.top,
  ]);

  const renderEmojiPanel = () => (
    <Animated.View
      style={[
        styles.emojiPanelLayer,
        {
          height: emojiPanelAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [0, EMOJI_PANEL_HEIGHT],
          }),
          opacity: emojiPanelAnim,
        },
      ]}
    >
      <View style={styles.emojiTray}>
        <View style={styles.emojiPickerHeaderInline}>
          <Text style={styles.emojiPickerTitle}>Emojis</Text>
          <View style={styles.emojiHeaderActions}>
            <Pressable
              style={styles.emojiActionBtn}
              onPress={handleEmojiBackspace}
              onPressIn={startDeleteRepeat}
              onPressOut={clearDeleteRepeat}
            >
              <MaterialIcons name="backspace" size={21} color={COLORS.text} />
            </Pressable>
          </View>
        </View>
        {showEmojiPicker ? (
          <EmojiKeyboard
            onEmojiSelected={handleEmojiKeyboardSelect}
            enableSearchBar
            enableRecentlyUsed
            categoryPosition="bottom"
            emojiSize={28}
            // The panel already has its own title row above, so the library's
            // category-name header would duplicate it.
            hideHeader
            // The panel sits above the composer inside the safe area already;
            // the library adding its own inset pushes the grid off-screen.
            disableSafeArea
            theme={EMOJI_KEYBOARD_THEME}
            styles={EMOJI_KEYBOARD_STYLES}
          />
        ) : null}
      </View>
    </Animated.View>
  );

  // Header handles top safe-area inset to avoid extra blank space above profile row.
  const composerBottomInset = Math.max(0, insets.bottom);
  const chatHeaderNode = useMemo(() => renderChatHeader(), [renderChatHeader]);
  const switcherNode = useMemo(() => {
    if (switchChats.length <= 1) {
      return null;
    }

    return (
      <View style={styles.switcherWrap}>
        <View style={styles.switcherHeaderRow}>
          <Text style={styles.switcherLabel}>Your people</Text>
          <Text style={styles.switcherHint}>Swipe to switch</Text>
        </View>

        <FlatList
              ref={switchListRef}
              horizontal
              data={switchChats}
              keyExtractor={(item) => item.id}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.switcherList}
              ItemSeparatorComponent={() => <View style={styles.switcherItemSpacer} />}
              decelerationRate="fast"
              snapToAlignment="start"
              snapToInterval={SWITCH_CHAT_SNAP_INTERVAL}
              disableIntervalMomentum
              getItemLayout={(_, index) => ({
                length: SWITCH_CHAT_SNAP_INTERVAL,
                offset: SWITCH_CHAT_SNAP_INTERVAL * index,
                index,
              })}
              onScrollToIndexFailed={handleSwitchScrollToIndexFailed}
              initialNumToRender={6}
              maxToRenderPerBatch={8}
              windowSize={4}
              removeClippedSubviews
              renderItem={({ item }) => {
                const profile = item.other_user_profile;
                if (!profile) return null;

                const isCurrent = item.id === currentMatchId;
                const scale = Animated.multiply(getSwitchScale(item.id), isCurrent ? 1.1 : 1);

                return (
                  <Pressable
                    style={({ pressed }) => [
                      styles.switcherItem,
                      pressed && !isCurrent && styles.switcherItemPressed,
                    ]}
                    onPress={() => animateSwitchAndJump(item)}
                  >
                    <Animated.View
                      style={[
                        styles.switcherItemInner,
                        isCurrent && styles.switcherItemInnerActive,
                        { transform: [{ scale }] },
                      ]}
                    >
                      <View
                        style={[
                          styles.switcherAvatarRing,
                          isCurrent && styles.switcherAvatarRingActive,
                        ]}
                      >
                        <View style={styles.switcherAvatarInner}>
                          <AppAvatar
                            uri={profile.primary_photo}
                            name={profile.full_name}
                            size={52}
                            imageStyle={styles.switcherAvatar}
                            fallbackStyle={styles.switcherAvatarPlaceholder}
                            initialsStyle={styles.switcherAvatarInitial}
                            logKey={`chat-switcher:${item.id}`}
                          />
                        </View>
                        {(item.unread_count || 0) > 0 ? (
                          <View style={styles.switcherUnreadDot} />
                        ) : null}
                      </View>
                      <Text
                        numberOfLines={1}
                        style={[styles.switcherName, isCurrent && styles.switcherNameActive]}
                      >
                        {profile.full_name.split(" ")[0]}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[styles.switcherCampus, isCurrent && styles.switcherCampusActive]}
                      >
                        {profile.campus || "Campus"}
                      </Text>
                    </Animated.View>
                  </Pressable>
                );
              }}
        />
      </View>
    );
  }, [
    animateSwitchAndJump,
    currentMatchId,
    getSwitchScale,
    handleSwitchScrollToIndexFailed,
    switchChats,
  ]);

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingContainer} edges={["left", "right"]}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.wallpaperBg}>
      <ChatWallpaper />
      <View style={styles.wallpaperOverlay}>
        <SafeAreaView style={styles.container} edges={["left", "right", "bottom"]}>
          <KeyboardAvoidingView
            style={styles.screenColumn}
            behavior={Platform.select({ ios: "padding", android: undefined, default: undefined })}
            keyboardVerticalOffset={Platform.OS === "ios" ? headerHeight : 0}
          >
            {chatHeaderNode}

        {feedbackNotice ? (
          <View pointerEvents="none" style={styles.feedbackNoticeWrap}>
            <View
              style={[
                styles.feedbackNoticeCard,
                feedbackNotice.tone === "success"
                  ? styles.feedbackNoticeSuccess
                  : feedbackNotice.tone === "error"
                  ? styles.feedbackNoticeError
                  : styles.feedbackNoticeInfo,
              ]}
            >
              <Text style={styles.feedbackNoticeTitle}>{feedbackNotice.title}</Text>
              <Text style={styles.feedbackNoticeMessage}>{feedbackNotice.message}</Text>
            </View>
          </View>
        ) : null}

        {/* ── Collapsible search ── */}
        {showSearch && (
          <View style={styles.searchWrap}>
            <MaterialIcons name="search" size={16} color={COLORS.lightText} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search messages…"
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholderTextColor={COLORS.lightText}
              disableFullscreenUI
              autoCorrect={false}
              autoFocus
            />
            {searchQuery ? (
              <Pressable onPress={() => setSearchQuery("")}>
                <MaterialIcons name="close" size={16} color={COLORS.lightText} />
              </Pressable>
            ) : null}
          </View>
        )}

        {switcherNode}

        {/* legacy duplicate switcher block retained as comment during cleanup
          <View style={styles.switcherWrap}>
            <LinearGradient
              colors={["rgba(173,133,255,0.28)", "rgba(245,95,122,0.1)", "rgba(255,255,255,0.52)"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.switcherGradientBorder}
            >
              <GlassCard style={styles.switcherGlass} intensity={34}>
                <View style={styles.switcherHeaderRow}>
                  <View style={styles.switcherAccentLine} />
                  <View style={styles.switcherTitleWrap}>
                    <Text style={styles.switcherLabel}>Your people ✨</Text>
                    <Text style={styles.switcherHint}>Slide to switch chats</Text>
                  </View>

                  <Animated.View
                    style={[
                      styles.switcherArrowHint,
                      {
                        opacity: switchHintAnim.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.42, 1],
                        }),
                        transform: [
                          {
                            translateX: switchHintAnim.interpolate({
                              inputRange: [0, 1],
                              outputRange: [-6, 6],
                            }),
                          },
                        ],
                      },
                    ]}
                  >
                    <MaterialIcons name="chevron-left" size={16} color="#8B5CF6" />
                    <MaterialIcons name="chevron-right" size={16} color="#8B5CF6" />
                  </Animated.View>
                </View>

                <FlatList
                  ref={switchListRef}
                  horizontal
                  data={switchChats}
                  keyExtractor={(item) => item.id}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.switcherList}
                  ItemSeparatorComponent={() => <View style={styles.switcherItemSpacer} />}
                  decelerationRate="fast"
                  snapToAlignment="start"
                  snapToInterval={SWITCH_CHAT_SNAP_INTERVAL}
                  disableIntervalMomentum
                  getItemLayout={(_, index) => ({
                    length: SWITCH_CHAT_SNAP_INTERVAL,
                    offset: SWITCH_CHAT_SNAP_INTERVAL * index,
                    index,
                  })}
                  onScrollToIndexFailed={handleSwitchScrollToIndexFailed}
                  initialNumToRender={6}
                  maxToRenderPerBatch={8}
                  windowSize={4}
                  removeClippedSubviews
                  renderItem={({ item }) => {
                    const profile = item.other_user_profile;
                    if (!profile) return null;

                    const isCurrent = item.id === currentMatchId;
                    const scale = Animated.multiply(getSwitchScale(item.id), isCurrent ? 1.1 : 1);

                    return (
                      <Pressable
                        style={({ pressed }) => [
                          styles.switcherItem,
                          pressed && !isCurrent && styles.switcherItemPressed,
                        ]}
                        onPress={() => animateSwitchAndJump(item)}
                      >
                        <Animated.View
                          style={[
                            styles.switcherItemInner,
                            isCurrent && styles.switcherItemInnerActive,
                            { transform: [{ scale }] },
                          ]}
                        >
                          <LinearGradient
                            colors={
                              isCurrent
                                ? ["#7B61FF", "#A855F7", "#F45F7A"]
                                : ["rgba(223,205,255,0.95)", "rgba(255,255,255,0.92)"]
                            }
                            start={{ x: 0.1, y: 0 }}
                            end={{ x: 0.95, y: 1 }}
                            style={[
                              styles.switcherAvatarRing,
                              isCurrent && styles.switcherAvatarRingActive,
                            ]}
                          >
                            <View style={styles.switcherAvatarInner}>
                              <AppAvatar
                                uri={profile.primary_photo}
                                name={profile.full_name}
                                size={56}
                                imageStyle={styles.switcherAvatar}
                                fallbackStyle={styles.switcherAvatarPlaceholder}
                                initialsStyle={styles.switcherAvatarInitial}
                                logKey={`chat-switcher:${item.id}`}
                              />
                            </View>
                            {(item.unread_count || 0) > 0 ? (
                              <View style={styles.switcherUnreadDot} />
                            ) : null}
                          </LinearGradient>
                          <Text
                            numberOfLines={1}
                            style={[styles.switcherName, isCurrent && styles.switcherNameActive]}
                          >
                            {profile.full_name.split(" ")[0]}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={[styles.switcherCampus, isCurrent && styles.switcherCampusActive]}
                          >
                            {profile.campus || "Campus"}
                          </Text>
                        </Animated.View>
                      </Pressable>
                    );
                  }}
                />
              </GlassCard>
            </LinearGradient>
          </View>
        */}

          {/* Independent scroll region keeps chat flow isolated from input surfaces. */}
          <ChatMessagesList
            listRef={listRef}
            rows={rows}
            showEmojiPicker={isEmojiPanelActive}
            extraBottomPadding={0}
            onContentSizeChange={handleMessagesContentSizeChange}
            onScroll={handleMessagesScroll}
            otherUserTyping={otherUserTyping}
            searchQuery={searchQuery}
            renderRow={renderRow}
          />

        {/* ── Jump to latest ── */}
        {showJumpToLatest && (
          <Pressable
            style={styles.jumpButton}
            onPress={handleJumpToLatest}
          >
            <MaterialIcons name="south" size={16} color="#FFFFFF" />
            <Text style={styles.jumpButtonText}>Latest</Text>
          </Pressable>
        )}

          {pendingAttachment ? (
          <View style={styles.pendingAttachmentCardNew}>
            <View style={styles.pendingAttachmentPreviewContainer}>
              <Image source={{ uri: pendingAttachment.uri }} style={styles.pendingAttachmentPreviewNew} />
              {pendingAttachment.type === "image" ? (
                <Pressable
                  style={[
                    styles.viewOnceButtonOverlay,
                    pendingAttachment.viewOnce && styles.viewOnceButtonActive,
                  ]}
                  onPress={() =>
                    setPendingAttachment((prev) =>
                      prev ? { ...prev, viewOnce: !prev.viewOnce } : prev
                    )
                  }
                >
                  <MaterialIcons
                    name={pendingAttachment.viewOnce ? "visibility-off" : "visibility"}
                    size={14}
                    color="#FFFFFF"
                  />
                  <Text style={styles.viewOnceButtonText}>
                    {pendingAttachment.viewOnce ? "View Once" : "Can Replay"}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <View style={styles.pendingAttachmentActionsNew}>
              <Pressable
                style={styles.pendingAttachmentEditButton}
                onPress={() => {
                  if (pendingAttachment.type === "image") {
                    setImageForCrop(pendingAttachment.uri);
                    setShowImageCropModal(true);
                  }
                }}
              >
                <MaterialIcons name="edit" size={16} color={COLORS.primary} />
                <Text style={styles.actionButtonText}>Edit</Text>
              </Pressable>
              <Pressable
                style={styles.pendingAttachmentCancelButtonNew}
                onPress={() => setPendingAttachment(null)}
              >
                <MaterialIcons name="close" size={16} color="#D32F2F" />
                <Text style={[styles.actionButtonText, { color: "#D32F2F" }]}>Remove</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

          <Animated.View
              style={[
                styles.bottomDock,
                {
                  paddingBottom: composerBottomInset,
                  transform: [
                    {
                      translateY: composerKeyboardOffsetAnim.interpolate({
                        inputRange: [0, 1000],
                        outputRange: [0, -1000],
                        extrapolate: "clamp",
                      }),
                    },
                  ],
                },
              ]}
            >
            {/* Composer is always its own layer; it is never wrapped by the emoji panel. */}
            <ChatComposer
              inputRef={inputRef}
              pendingReply={pendingReply}
              composerRestrictionHint={composerRestrictionHint}
              showEmojiPicker={isEmojiPanelActive}
              isInputFocused={isComposerFocused}
              input={input}
              pendingAttachment={pendingAttachment}
              sending={sending}
              voiceState={voiceState}
              isRecorderTrayVisible={isRecorderTrayVisible}
              isRecorderPreparing={isRecorderPreparing}
              voiceDraft={voiceDraft}
              isVoiceDraftPlaying={
                !!voiceDraft &&
                playingMessageId === getVoiceDraftPlaybackId(voiceDraft.id)
              }
              voiceDraftPlaybackMs={
                voiceDraft &&
                playingMessageId === getVoiceDraftPlaybackId(voiceDraft.id)
                  ? playbackPositionMs
                  : 0
              }
              recordingSeconds={recordingSeconds}
              onToggleEmojiPanel={toggleEmojiPanel}
              onPressInputShell={focusComposerInput}
              onInputChange={handleComposerInputChange}
              onSelectionChange={handleComposerSelectionChange}
              onFocus={handleComposerFocus}
              onBlur={handleComposerBlur}
              onToggleAttachMenu={toggleAttachMenu}
              onSendPendingAttachment={sendPendingAttachment}
              onSendText={handleSendText}
              onStartRecording={startRecording}
              onStopRecording={stopRecording}
              onCancelRecording={cancelRecording}
              onDiscardVoiceDraft={discardVoiceDraft}
              onSendVoiceDraft={sendVoiceDraft}
              onToggleVoiceDraftPlayback={toggleVoiceDraftPlayback}
              onClearPendingReply={clearPendingReply}
            />
          </Animated.View>

          {/* Emoji panel is a sibling below composer, preventing container overlap bugs. */}
          {isEmojiPanelActive ? renderEmojiPanel() : null}

          <AttachMenuOverlay
            visible={isAttachMenuMounted}
            backdropOpacity={attachMenuBackdropOpacity}
            menuOpacity={attachMenuOpacity}
            menuScale={attachMenuScale}
            menuTranslateY={attachMenuTranslateY}
            bottomOffset={composerBottomInset + COMPOSER_BAR_HEIGHT + 18}
            onDismiss={closeAttachMenu}
            onOpenCamera={handleOpenCameraFromMenu}
            onOpenGallery={handleOpenGalleryFromMenu}
            onPickAudioFile={handlePickAudioFromMenu}
            onPickFile={handlePickFileFromMenu}
          />

          <ChatImageViewer
            images={imageViewerUri ? [{ uri: imageViewerUri }] : []}
            imageIndex={0}
            visible={isImageViewerVisible}
            onRequestClose={closeImageViewer}
            swipeToCloseEnabled
            animationType="fade"
            HeaderComponent={() => (
              <View style={styles.imageViewerHeader}>
                <Pressable
                  style={styles.imageViewerCloseBtn}
                  onPress={closeImageViewer}
                >
                  <MaterialIcons name="close" size={24} color="#FFFFFF" />
                </Pressable>
              </View>
            )}
          />

          {showProfileActions ? (
            <Modal visible={true} animationType="none" transparent={true} onRequestClose={closeProfileActions}>
              <View
                style={[
                  styles.profileActionModalRoot,
                  {
                    paddingTop: Math.max(22, insets.top + 10),
                    paddingBottom: Math.max(22, insets.bottom + 12),
                  },
                ]}
              >
                <Pressable style={styles.profileActionBackdropPressable} onPress={closeProfileActions}>
                  <Animated.View
                    style={[
                      styles.profileActionBackdropTint,
                      {
                        opacity: profileActionBackdropOpacity,
                      },
                    ]}
                  />
                </Pressable>

                <Animated.View
                  style={[
                    styles.profileActionSheetWrap,
                    {
                      opacity: profileActionOpacity,
                      transform: [{ translateY: profileActionTranslateY }, { scale: profileActionScale }],
                    },
                  ]}
                >
                  <View style={styles.profileActionSheet}>
                    <View style={styles.profileActionHeader}>
                      <AppAvatar
                        uri={displayOtherPhoto}
                        name={displayOtherName}
                        size={56}
                        imageStyle={styles.profileActionAvatar}
                        fallbackStyle={styles.headerAvatarPlaceholder}
                        initialsStyle={styles.headerAvatarInitial}
                        logKey={`chat-profile-actions:${matchId}`}
                      />

                      <View style={styles.profileActionMeta}>
                        <View style={styles.profileActionNameRow}>
                          <Text style={styles.profileActionTitle} numberOfLines={1}>
                            {displayOtherName}
                          </Text>
                          {headerProfile?.is_verified ? <VerifiedBadge variant="campus" size={12} /> : null}
                        </View>
                        <Text style={styles.profileActionPresenceText} numberOfLines={1}>
                          {otherPresenceLabel}
                        </Text>
                        {displayOtherCampus ? (
                          <View style={styles.profileActionCampusChip}>
                            <Text style={styles.profileActionCampusChipText} numberOfLines={1}>
                              {displayOtherCampus}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>

                    <Pressable
                      style={({ pressed }) => [styles.profileActionPrimary, pressed && styles.profileActionBtnPressed]}
                      onPress={() => {
                        closeProfileActions();
                        if (headerProfile?.user_id) {
                          router.push(`/profile/${headerProfile.user_id}` as any);
                        }
                      }}
                    >
                      <MaterialIcons name="person" size={18} color="#FFFFFF" />
                      <Text style={styles.profileActionPrimaryText}>Open Profile</Text>
                    </Pressable>

                    <Pressable
                      style={({ pressed }) => [
                        styles.profileActionSecondary,
                        pressed && styles.profileActionBtnPressed,
                      ]}
                      onPress={() => {
                        closeProfileActions();
                        void openLatestStatus();
                      }}
                    >
                      <MaterialIcons name="radio-button-checked" size={18} color="#5B6EF5" />
                      <Text style={styles.profileActionSecondaryText}>View Status</Text>
                    </Pressable>

                    <View style={styles.profileActionCancelWrap}>
                      <Pressable
                        style={({ pressed }) => [styles.profileActionCancel, pressed && styles.profileActionCancelPressed]}
                        onPress={closeProfileActions}
                      >
                        <Text style={styles.profileActionCancelText}>Cancel</Text>
                      </Pressable>
                    </View>
                  </View>
                </Animated.View>
              </View>
            </Modal>
          ) : null}

          <PremiumUpsellModal
            visible={!!premiumUpsellState}
            title={
              premiumUpsellState?.title ||
              `Unlock ${premiumUpsellState?.toolName || "Premium"}`
            }
            subtitle={
              premiumUpsellState?.subtitle ??
              (premiumUpsellState?.toolName === "Unlimited chat"
                ? "Your free chats are over. Upgrade to keep chatting without limits and unlock call tools."
                : "Upgrade to Premium for full access to all chat tools: video calls, voice calls, and voice notes.")
            }
            icon="workspace-premium"
            ctaLabel={premiumUpsellState?.ctaLabel || "Try Premium"}
            secondaryLabel="Maybe later"
            triggerSource={
              premiumUpsellState?.triggerSource ||
              (premiumUpsellState?.toolName === "Unlimited chat"
                ? "chat_restriction"
                : "chat_tools")
            }
            onUpgrade={openCampusPremiumPage}
            onSecondaryAction={() => setPremiumUpsellState(null)}
            onClose={() => setPremiumUpsellState(null)}
          />

          <ChatAccessRestrictionModal
            visible={!!chatRestrictionModalContent}
            content={chatRestrictionModalContent}
            onPrimaryAction={openCampusPremiumPage}
            onSecondaryAction={() => setChatRestrictionModalContent(null)}
            onRequestClose={() => setChatRestrictionModalContent(null)}
          />
        </KeyboardAvoidingView>

        {/* ── Crop Modal ── */}
        {showImageCropModal && imageForCrop ? (
          <Modal visible={true} animationType="slide" transparent={false}>
            <SafeAreaView style={styles.cropModalContainer}>
              <View style={styles.cropModalHeader}>
                <Pressable
                  style={styles.cropModalBackButton}
                  onPress={() => {
                    setImageForCrop(null);
                    setShowImageCropModal(false);
                  }}
                  hitSlop={10}
                >
                  <MaterialIcons name="arrow-back" size={24} color={COLORS.text} />
                  <Text style={styles.cropModalBackText}>Cancel</Text>
                </Pressable>
                <Text style={styles.cropModalTitle}>Crop Image</Text>
                <Pressable
                  style={styles.cropModalConfirmButton}
                  onPress={() => handleCropConfirm(imageForCrop)}
                >
                  <Text style={styles.cropModalConfirmText}>Done</Text>
                </Pressable>
              </View>
              <View style={styles.cropImageContainer}>
                <Image source={{ uri: imageForCrop }} style={styles.cropImage} />
              </View>
              <Text style={styles.cropHintText}>Pinch to zoom · Drag to reposition</Text>
            </SafeAreaView>
          </Modal>
        ) : null}

        {/* ── Message Long-Press Options ── */}
        <DestructiveActionSheet
          visible={showConversationMenu}
          title="Conversation actions"
          headerContent={
            <View style={styles.profileActionHeader}>
              <AppAvatar
                uri={displayOtherPhoto}
                name={displayOtherName}
                size={52}
                imageStyle={styles.profileActionAvatar}
                fallbackStyle={styles.headerAvatarPlaceholder}
                initialsStyle={styles.headerAvatarInitial}
                logKey={`chat-conversation-actions:${matchId}`}
              />
              <View style={styles.profileActionMeta}>
                <View style={styles.profileActionNameRow}>
                  <Text style={styles.profileActionTitle} numberOfLines={1}>
                    {displayOtherName}
                  </Text>
                  {headerProfile?.is_verified ? <VerifiedBadge variant="campus" size={12} /> : null}
                  {headerProfile?.is_premium ? <VerifiedBadge variant="premium" size={12} /> : null}
                </View>
                <Text style={styles.profileActionPresenceText} numberOfLines={1}>
                  {otherPresenceLabel}
                </Text>
                {displayOtherCampus ? (
                  <View style={styles.profileActionCampusChip}>
                    <Text style={styles.profileActionCampusChipText} numberOfLines={1}>
                      {displayOtherCampus}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          }
          options={conversationMenuOptions}
          onDismiss={closeConversationMenu}
        />

        <DestructiveActionSheet
          visible={showCallAgainMenu}
          title={`Call ${callAgainPromptName || displayOtherName || "them"} again?`}
          options={callAgainOptions}
          onDismiss={closeCallAgainMenu}
        />

        <DestructiveActionSheet
          visible={showReportReasonMenu}
          title={`Report ${displayOtherName}`}
          headerContent={
            <View style={styles.profileActionCopyBlock}>
              <Text style={styles.profileActionLabel}>Choose a reason</Text>
              <Text style={styles.profileActionSubtitle}>
                This sends a moderation report for review. Duplicate reasons are safely deduped.
              </Text>
            </View>
          }
          options={reportReasonOptions}
          onDismiss={closeReportReasonMenu}
        />

        <Modal
          visible={showReportDetailsModal}
          transparent
          animationType="fade"
          onRequestClose={closeReportDetailsModal}
        >
          <Pressable style={styles.reportDetailsBackdrop} onPress={closeReportDetailsModal}>
            <Pressable
              style={[
                styles.reportDetailsSheet,
                {
                  marginBottom:
                    Platform.OS === "android" ? composerKeyboardOffsetAnim : 0,
                },
              ]}
            >
              <Text style={styles.reportDetailsTitle}>Add a few details</Text>
              <Text style={styles.reportDetailsSubtitle}>
                Optional context helps our moderation team review this report faster.
              </Text>
              <TextInput
                style={styles.reportDetailsInput}
                value={reportDetailsInput}
                onChangeText={setReportDetailsInput}
                placeholder="What happened?"
                placeholderTextColor="rgba(122,109,103,0.72)"
                multiline
                maxLength={280}
                textAlignVertical="top"
                editable={!submittingReportReason}
                disableFullscreenUI
                autoCorrect={false}
                showSoftInputOnFocus
                autoFocus
              />
              <Text style={styles.reportDetailsCount}>{reportDetailsInput.trim().length}/280</Text>
              <View style={styles.reportDetailsActions}>
                <Pressable
                  style={({ pressed }) => [
                    styles.reportDetailsSecondaryButton,
                    pressed && styles.profileActionBtnPressed,
                  ]}
                  onPress={closeReportDetailsModal}
                  disabled={!!submittingReportReason}
                >
                  <Text style={styles.reportDetailsSecondaryText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.reportDetailsPrimaryButton,
                    pressed && styles.profileActionBtnPressed,
                    submittingReportReason && styles.reportDetailsPrimaryButtonBusy,
                  ]}
                  onPress={() => {
                    void handleSubmitReportDetails();
                  }}
                  disabled={!!submittingReportReason}
                >
                  <Text style={styles.reportDetailsPrimaryText}>
                    {submittingReportReason ? "Sending..." : "Send report"}
                  </Text>
                </Pressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>

        <ConfirmDeleteModal
          visible={showDeleteConversationConfirm}
          title="Delete chat?"
          message="This removes the conversation from your inbox on this device. Messages are not deleted for the other person."
          confirmLabel="Delete"
          cancelLabel="Keep"
          onConfirm={handleDeleteConversation}
          onCancel={() => setShowDeleteConversationConfirm(false)}
        />

        <ConfirmDeleteModal
          visible={showClearConversationConfirm}
          title="Clear chat?"
          message="This clears the thread locally until new messages or a fresh sync bring it back."
          confirmLabel="Clear"
          cancelLabel="Keep"
          tone="warning"
          onConfirm={() => {
            void handleClearConversation();
          }}
          onCancel={() => setShowClearConversationConfirm(false)}
        />

        <DestructiveActionSheet
          visible={messageOptionsTarget !== null}
          title="React & more"
          headerContent={
            messageOptionsTarget ? (
              <View style={styles.trayReactionHeader}>
                <View style={styles.trayReactionCopy}>
                  <Text style={styles.trayReactionEyebrow}>Quick react</Text>
                  <Text style={styles.trayReactionHint}>
                    Tap an emoji to react instantly
                  </Text>
                </View>
                <View style={styles.trayReactionRow}>
                {REACTION_TRAY_EMOJIS.map((emoji) => {
                  const mine = messageOptionsTarget.reactions?.find(
                    (reaction) => reaction.user_id === currentUserId
                  );
                  const isMineSelection = mine?.emoji === emoji;

                  return (
                    <Pressable
                      key={emoji}
                      style={[
                        styles.trayReactionButton,
                        isMineSelection && styles.trayReactionButtonActive,
                      ]}
                      hitSlop={4}
                      onPress={() => {
                        const target = messageOptionsTarget;
                        if (!target) return;

                        Haptics.selectionAsync().catch(() => {});
                        setMessageOptionsTarget(null);
                        setFocusedMessageId(null);
                        void handleSetReaction(target, emoji);
                      }}
                    >
                      <Text style={styles.trayReactionButtonText}>{emoji}</Text>
                      {isMineSelection ? (
                        <View style={styles.trayReactionButtonIndicator}>
                          <MaterialIcons name="done" size={10} color="#8E4CD4" />
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
                </View>
              </View>
            ) : null
          }
          options={[
            {
              label: "Reply",
              icon: "reply",
              role: "default",
              onPress: () => {
                const target = messageOptionsTarget;
                setMessageOptionsTarget(null);
                setFocusedMessageId(null);
                if (target) setPendingReply(target);
              },
            },
            {
              label: "Copy",
              icon: "content-copy",
              role: "default",
              onPress: () => {
                const target = messageOptionsTarget;
                setMessageOptionsTarget(null);
                setFocusedMessageId(null);
                if (target) {
                  void handleCopyMessage(target);
                }
              },
            },
            ...(messageOptionsTarget?.is_mine
              ? [
                  {
                    label: "Delete for everyone",
                    icon: "delete-sweep",
                    role: "destructive" as const,
                    onPress: () => {
                      const target = messageOptionsTarget;
                      setMessageOptionsTarget(null);
                      setFocusedMessageId(null);
                      if (target) handleDeleteMessage(target, "everyone");
                    },
                  },
                ]
              : []),
            {
              label: "Delete for me",
              icon: "delete-outline",
              role: "destructive" as const,
              onPress: () => {
                const target = messageOptionsTarget;
                setMessageOptionsTarget(null);
                setFocusedMessageId(null);
                if (target) handleDeleteMessage(target, "me");
              },
            },
            {
              label: "Cancel",
              icon: "close",
              role: "cancel" as const,
              onPress: () => {
                setMessageOptionsTarget(null);
                setFocusedMessageId(null);
              },
            },
          ]}
          onDismiss={() => {
            setMessageOptionsTarget(null);
            setFocusedMessageId(null);
          }}
        />
        </SafeAreaView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wallpaperBg: { flex: 1, backgroundColor: "#F6F2FE" },
  wallpaperOverlay: {
    flex: 1,
    backgroundColor: "transparent",
  },
  container: { flex: 1, backgroundColor: "transparent" },
  loadingContainer: { flex: 1, backgroundColor: "#F8FAFF" },
  screenColumn: { flex: 1 },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  headerWrap: {
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 0,
    zIndex: 20,
    borderBottomWidth: 0.5,
    borderBottomColor: "#DDDDDD",
    backgroundColor: "rgba(255,255,255,0.95)",
    shadowColor: "#0F172A",
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  headerBlur: {
    overflow: "hidden",
    borderBottomWidth: 0.5,
    borderBottomColor: "#DDDDDD",
    backgroundColor: "rgba(255,255,255,0.95)",
  },

  // ── Header
  header: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.95)",
    paddingHorizontal: 12,
    paddingBottom: 9,
    gap: 10,
  },
  backButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.82)",
    borderWidth: 1,
    borderColor: "rgba(148,163,184,0.22)",
    zIndex: 2,
    shadowColor: "#0F172A",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  headerUser: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    position: "relative",
    minWidth: 0,
  },
  headerAvatarWrap: {
    position: "relative",
    width: 44,
    height: 44,
    borderRadius: 22,
    shadowColor: "#0F172A",
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  headerAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#EEE",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.92)",
  },
  headerAvatarPlaceholder: {
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
  },
  headerAvatarInitial: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
  headerOnlineDot: {
    position: "absolute",
    right: -1,
    bottom: -1,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: COLORS.online,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.95)",
  },
  headerDotOnline: {
    backgroundColor: COLORS.online,
  },
  headerDotOffline: {
    backgroundColor: "#A3A3A3",
  },
  headerMeta: { flex: 1, gap: 3, minWidth: 0 },
  headerNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flexShrink: 1,
  },
  headerName: {
    fontSize: 18,
    fontWeight: "700",
    color: "#111111",
    flexShrink: 1,
  },
  headerStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minWidth: 0,
  },
  headerStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  headerStatusDotOnline: {
    backgroundColor: "#22C55E",
  },
  headerStatusDotOffline: {
    backgroundColor: "#94A3B8",
  },
  headerStatusText: {
    fontSize: 12,
    color: "#5F6C7B",
    fontWeight: "500",
    flexShrink: 1,
  },
  campusChip: {
    alignSelf: "center",
    backgroundColor: "rgba(255,255,255,0.72)",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(148,163,184,0.18)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    maxWidth: 88,
  },
  campusChipText: {
    fontSize: 9.5,
    fontWeight: "600",
    color: "#64748B",
  },
  headerActions: { flexDirection: "row", gap: 6 },
  headerActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.8)",
    borderWidth: 1,
    borderColor: "rgba(148,163,184,0.2)",
    shadowColor: "#0F172A",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  feedbackNoticeWrap: {
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 6,
  },
  feedbackNoticeCard: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  feedbackNoticeInfo: {
    borderColor: "rgba(213,75,103,0.24)",
    backgroundColor: "rgba(252,239,234,0.92)",
  },
  feedbackNoticeSuccess: {
    borderColor: "rgba(46,125,50,0.26)",
    backgroundColor: "rgba(226,246,229,0.95)",
  },
  feedbackNoticeError: {
    borderColor: "rgba(211,67,67,0.3)",
    backgroundColor: "rgba(252,234,234,0.95)",
  },
  feedbackNoticeTitle: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "800",
  },
  feedbackNoticeMessage: {
    marginTop: 2,
    color: COLORS.lightText,
    fontSize: 12,
    fontWeight: "600",
  },
  callBannerOutgoing: {
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(213,75,103,0.24)",
    backgroundColor: "rgba(252,239,234,0.92)",
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  callBannerText: {
    color: COLORS.primaryDark,
    fontSize: 12,
    fontWeight: "700",
  },

  switcherWrap: {
    paddingHorizontal: 12,
    marginTop: 6,
    paddingTop: 2,
    paddingBottom: 2,
    marginBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(236,234,243,0.9)",
  },
  switcherHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 0,
    paddingBottom: 4,
  },
  switcherTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  switcherLabel: {
    color: "#4B5563",
    fontSize: 10.5,
    fontWeight: "600",
  },
  switcherHint: {
    marginTop: 0,
    color: "#6B7280",
    fontSize: 9,
    fontWeight: "500",
  },
  switcherList: {
    paddingHorizontal: 0,
    paddingRight: 8,
  },
  switcherItemSpacer: {
    width: SWITCH_CHAT_ITEM_GAP,
  },
  switcherItem: {
    width: SWITCH_CHAT_ITEM_WIDTH,
    alignItems: "center",
  },
  switcherItemPressed: {
    opacity: 0.92,
  },
  switcherItemInner: {
    alignItems: "center",
    width: "100%",
    paddingVertical: 0,
  },
  switcherItemInnerActive: {
    shadowColor: "#6D5DF6",
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 0,
  },
  switcherAvatarRing: {
    width: 52,
    height: 52,
    borderRadius: 26,
    padding: 1.5,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F5F6FA",
    borderWidth: 1,
    borderColor: "#E8EBF2",
  },
  switcherAvatarRingActive: {
    borderColor: "#CFC8FF",
  },
  switcherAvatarInner: {
    width: "100%",
    height: "100%",
    borderRadius: 25.5,
    backgroundColor: "rgba(255,255,255,0.94)",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  switcherAvatar: {
    width: "100%",
    height: "100%",
    borderRadius: 25.5,
  },
  switcherAvatarPlaceholder: {
    alignItems: "center",
    justifyContent: "center",
  },
  switcherAvatarInitial: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "800",
  },
  switcherUnreadDot: {
    position: "absolute",
    top: 2,
    right: 2,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.primary,
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
  },
  switcherName: {
    marginTop: 4,
    fontSize: 10,
    color: "#1F2430",
    fontWeight: "600",
    width: "100%",
    textAlign: "center",
  },
  switcherNameActive: {
    color: "#1F2430",
    fontWeight: "600",
  },
  switcherCampus: {
    marginTop: 3,
    fontSize: 8.5,
    color: "#6B7280",
    fontWeight: "600",
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: "#F1F3F6",
    borderRadius: 6,
    overflow: "hidden",
    alignSelf: "center",
    maxWidth: "100%",
    textAlign: "center",
  },
  switcherCampusActive: {
    color: "#6B7280",
  },

  // ── Search
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginHorizontal: 12,
    marginTop: 0,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: "rgba(31,36,48,0.12)",
    borderRadius: 15,
    paddingHorizontal: 11,
    paddingVertical: 8,
    backgroundColor: "rgba(255,255,255,0.72)",
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 13.5,
    paddingVertical: 0,
  },

  // ── Messages
  chatStage: {
    flex: 1,
    position: "relative",
    overflow: "hidden",
    backgroundColor: "transparent",
  },
  messagesList: { flex: 1, backgroundColor: "transparent" },
  messagesContent: { paddingHorizontal: 14, paddingTop: 18, gap: 8, paddingBottom: 24, backgroundColor: THEME_BG },

  // ── Bubbles
  bubbleWrap: {
    flexDirection: "row",
    alignItems: "flex-end",
    marginBottom: 14,
    gap: 9,
  },
  bubbleWrapGroupedWithNext: {
    marginBottom: 8,
  },
  mineWrap: { justifyContent: "flex-end" },
  theirsWrap: { justifyContent: "flex-start" },
  storyReplyPreviewWrap: {
    marginBottom: 8,
  },
  storyReplyPreviewWrapDisabled: {
    opacity: 0.78,
  },
  replyPreviewInBubble: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    alignSelf: "stretch",
    width: "100%",
    maxWidth: "100%",
    borderRadius: 14,
    paddingLeft: 8,
    paddingRight: 12,
    paddingVertical: 7,
    marginBottom: 4,
    overflow: "hidden",
  },
  replyPreviewInBubbleMine: {
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  replyPreviewInBubbleTheirs: {
    backgroundColor: "#F1EDFF",
  },
  replyPreviewAccent: {
    width: 3,
    alignSelf: "stretch",
    borderRadius: 2,
  },
  replyPreviewAccentMine: {
    backgroundColor: "#D9D3FF",
  },
  replyPreviewAccentTheirs: {
    backgroundColor: "#6D5BF6",
  },
  replyPreviewContent: {
    flex: 1,
    minWidth: 0,
  },
  replyPreviewSender: {
    fontSize: 13,
    fontWeight: "700",
  },
  replyPreviewSenderMine: {
    color: "#EDEAFF",
  },
  replyPreviewSenderTheirs: {
    color: "#5F4FEC",
  },
  replyVoiceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 1,
  },
  replyPreviewInBubbleText: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontWeight: "400",
  },
  replyPreviewTextMine: {
    color: "#FFFFFF",
  },
  replyPreviewTextTheirs: {
    color: "#3A3560",
  },
  avatarThumbWrap: { width: 32, alignItems: "center", alignSelf: "flex-end", paddingBottom: 2 },
  avatarThumbWrapGhost: {
    opacity: 0,
  },
  avatarThumb: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#EEE",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.9)",
  },
  avatarThumbPlaceholder: {
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarThumbInitial: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  bubbleColumn: {
    maxWidth: "80%",
  },
  bubbleColumnWithQuote: {
    minWidth: 180,
    maxWidth: "75%",
  },
  bubble: {
    borderRadius: 24,
    minHeight: 38,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.28)",
    shadowColor: "#0F172A",
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
    overflow: "hidden",
  },
  bubbleWithQuote: {
    padding: 6,
  },
  mineBubbleGradient: {
    ...StyleSheet.absoluteFillObject,
  },
  focusedBubble: {
    shadowColor: "#0F172A",
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
    transform: [{ scale: 1 }],
  },
  mineBubble: {
    // Solid brand purple. Previously transparent with a LinearGradient overlay
    // (#A855F7 -> #4F8DFF), which drifted from the brand and cost an extra
    // layer per outgoing bubble.
    backgroundColor: "#6D5DF6",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  theirsBubble: {
    backgroundColor: "rgba(255,255,255,0.96)",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderBottomRightRadius: 24,
    borderBottomLeftRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(196,181,253,0.42)",
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: "#0F172A",
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  systemMessageBubble: {
    backgroundColor: "#EEF0F5",
    borderWidth: 0,
    shadowOpacity: 0,
    elevation: 0,
  },
  mediaBubble: {
    borderWidth: 1,
    borderColor: "#ECEAF3",
    backgroundColor: "#FFFFFF",
  },
  failedBubble: {
    borderWidth: 1,
    borderColor: "rgba(222,88,126,0.42)",
    backgroundColor: "rgba(255,245,248,0.97)",
  },
  tombstoneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 2,
  },
  tombstoneText: {
    fontSize: 13,
    color: "#9AA3B2",
    fontStyle: "italic",
  },
  callLogTimelineWrap: {
    alignSelf: "flex-start",
    marginVertical: 8,
    marginHorizontal: 46,
  },
  callLogTimelineWrapMine: {
    alignSelf: "flex-end",
    marginLeft: 72,
    marginRight: 14,
  },
  callLogTimelineWrapTheirs: {
    alignSelf: "flex-start",
    marginLeft: 46,
    marginRight: 72,
  },
  callLogRowAlignCenter: {
    alignItems: "center",
  },
  callLogSystemCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(148,163,184,0.18)",
    backgroundColor: "rgba(243,244,246,0.88)",
    paddingHorizontal: 11,
    paddingVertical: 7,
    maxWidth: 190,
  },
  callLogTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  callLogIconWrap: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(227,232,240,0.9)",
    alignItems: "center",
    justifyContent: "center",
  },
  callLogTextStack: {
    flexShrink: 1,
  },
  callLogText: {
    color: "#5F697B",
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "600",
    letterSpacing: 0.1,
  },
  callLogMetaText: {
    marginTop: 2,
    color: "#98A1B1",
    fontSize: 11.5,
    fontWeight: "500",
  },
  callLogActionRow: {
    marginTop: 5,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  callLogLineWrap: {
    alignSelf: "center",
    paddingVertical: 6,
    paddingHorizontal: 6,
    maxWidth: "92%",
  },
  callLogCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#EDE5F7",
    paddingHorizontal: 12,
    paddingVertical: 9,
    shadowColor: "#4A2B6B",
    shadowOpacity: 0.07,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  callLogIconChip: {
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EFEAFD",
  },
  callLogIconChipMissed: {
    backgroundColor: "#FDE7EC",
  },
  callLogTextWrap: {
    flexShrink: 1,
  },
  callLogTitle: {
    fontFamily: AppFonts.bodySemiBold,
    fontSize: 12.5,
    color: AppPalette.text.primary,
  },
  callLogMeta: {
    fontFamily: AppFonts.body,
    fontSize: 10.5,
    color: AppPalette.text.secondary,
    marginTop: 1,
  },
  callLogAction: {
    borderRadius: 999,
    backgroundColor: "#EEEAFE",
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  callLogActionPressed: {
    opacity: 0.82,
  },
  callLogActionText: {
    fontFamily: AppFonts.bodySemiBold,
    fontSize: 11,
    color: AppPalette.brand.primary,
  },
  callLogLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "transparent",
    paddingHorizontal: 6,
  },
  callBubble: {
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxWidth: "75%",
    opacity: 0.95,
  },
  callBubbleMine: {
    backgroundColor: "#E6F0FF",
    alignSelf: "flex-end",
  },
  callBubbleTheirs: {
    backgroundColor: "#F2F2F2",
    alignSelf: "flex-start",
  },
  callBubbleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  callBubbleText: {
    color: "#475467",
    fontSize: 13,
    fontWeight: "500",
  },
  messageText: { color: COLORS.text, fontSize: 15.5, lineHeight: 22 },
  mineMessageText: { color: "#FFFFFF" },
  highlightText: { borderRadius: 3, paddingHorizontal: 1 },
  highlightTextMine: { backgroundColor: "rgba(255,255,255,0.22)" },
  highlightTextTheirs: { backgroundColor: "rgba(244,95,122,0.18)" },
  chatInlineMediaPressable: {
    borderRadius: 16,
    overflow: "hidden",
  },
  chatInlineMediaPressed: {
    opacity: 0.92,
  },
  chatInlineMedia: {
    width: 230,
    height: 230,
    borderRadius: 15,
    overflow: "hidden",
  },
  chatInlineMediaVideoWrap: {
    width: 230,
    height: 230,
    borderRadius: 15,
    overflow: "hidden",
  },
  chatInlineMediaLoader: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.2)",
  },
  chatInlineMediaUploadOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 15,
    backgroundColor: "rgba(0,0,0,0.3)",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  chatInlineMediaCancelBtn: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.34)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.36)",
  },
  chatInlineMediaCancelBtnPressed: {
    opacity: 0.85,
  },
  chatInlineMediaUploadProgressText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  chatInlineMediaUploadFailedText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  chatInlineMediaRetryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "rgba(0,0,0,0.26)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.36)",
  },
  chatInlineMediaRetryBtnPressed: {
    opacity: 0.88,
  },
  chatInlineMediaRetryText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  chatInlineMediaOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 38,
    borderBottomLeftRadius: 15,
    borderBottomRightRadius: 15,
    overflow: "hidden",
    justifyContent: "flex-end",
  },
  chatInlineMediaOverlayInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    paddingHorizontal: 8,
    paddingBottom: Platform.OS === "ios" ? 8 : 6,
    gap: 8,
  },
  chatInlineMediaTimestamp: {
    color: "rgba(255,255,255,0.92)",
    fontSize: 11,
    fontWeight: "600",
  },
  chatInlineMediaTickWrap: {
    marginLeft: 4,
  },
  imageViewerHeader: {
    width: "100%",
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingTop: Platform.select({ ios: 54, android: 20, default: 20 }),
    paddingHorizontal: 16,
  },
  imageViewerCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.36)",
  },
  mediaLabel: { color: COLORS.text, fontSize: 14, fontWeight: "600" },
  audioRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minWidth: 188,
    paddingVertical: 2,
  },
  audioRowMine: {
    alignItems: "center",
  },
  audioPlayButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
    shadowColor: AppPalette.brand.primary,
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  audioPlayButtonMine: {
    backgroundColor: AppPalette.brand.accentPurple,
  },
  audioPlayButtonFailed: {
    backgroundColor: "#D86A90",
  },
  audioMetaWrap: {
    flex: 1,
  },
  audioHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  audioTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  audioStatusPill: {
    borderRadius: 999,
    backgroundColor: "rgba(160,92,224,0.12)",
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  audioStatusPillText: {
    color: "#7B4CB4",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.25,
    textTransform: "uppercase",
  },
  audioStatusPillFailed: {
    backgroundColor: "rgba(220,94,130,0.14)",
  },
  audioStatusPillTextFailed: {
    color: "#C3517A",
  },
  audioMetaText: {
    marginTop: 5,
    fontSize: 11,
    color: COLORS.lightText,
  },
  audioStateText: {
    marginTop: 3,
    fontSize: 11,
    color: "#8B65A8",
    fontWeight: "600",
  },
  audioStateErrorText: {
    marginTop: 3,
    fontSize: 11,
    color: "#C3517A",
    fontWeight: "700",
  },
  audioWaveform: {
    marginTop: 6,
    width: "100%",
    height: 28,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  audioWaveBar: {
    flex: 1,
    minWidth: 2,
    maxWidth: 5,
    borderRadius: 999,
  },
  audioWaveBarMine: {
    shadowColor: "rgba(161,92,224,0.18)",
  },
  audioWaveBarPlayed: {
    backgroundColor: COLORS.primary,
  },
  audioWaveBarPlayedMine: {
    backgroundColor: "#A15CE0",
  },
  audioWaveBarUnplayed: {
    backgroundColor: "rgba(244,95,122,0.22)",
  },
  audioWaveBarUnplayedMine: {
    backgroundColor: "rgba(161,92,224,0.22)",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "flex-end",
    gap: 4,
    marginTop: 8,
  },
  timestamp: { color: "rgba(100,116,139,0.78)", fontSize: 10, fontWeight: "500" },
  mineTimestamp: { color: "rgba(255,255,255,0.82)", fontSize: 10, fontWeight: "500" },
  tickWrap: {
    marginLeft: 0,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  messageStatusSpinner: {
    transform: [{ scale: 0.78 }],
  },
  textMessageRetryText: {
    fontSize: 11,
    color: "#C3517A",
    fontWeight: "700",
  },
  textMessageRetryButton: {
    marginTop: 7,
    alignSelf: "flex-end",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(216,106,144,0.28)",
    backgroundColor: "rgba(255,255,255,0.48)",
  },
  textMessageRetryButtonPressed: {
    opacity: 0.82,
  },
  reactionClusterRow: {
    marginTop: -2,
    alignSelf: "flex-start",
  },
  reactionClusterWrap: {
    flexDirection: "row",
    gap: 2,
    alignItems: "center",
  },
  reactionClusterMine: {
    justifyContent: "flex-end",
    alignSelf: "flex-end",
    marginRight: 8,
  },
  reactionClusterTheirs: {
    justifyContent: "flex-start",
    marginLeft: 6,
  },
  reactionEmojiWrap: {
    minHeight: 18,
    justifyContent: "center",
    alignItems: "center",
    marginHorizontal: 0.5,
  },
  reactionEmoji: {
    fontSize: 13,
    lineHeight: 15,
  },
  reactionEmojiMine: {
    opacity: 0.95,
  },
  lowConversationHintWrap: {
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  lowConversationHintTitle: {
    fontSize: 13,
    fontWeight: "600",
    color: "#6B7280",
  },
  lowConversationHintText: {
    marginTop: 2,
    fontSize: 12,
    color: "#9AA3B2",
  },

  // ── Date separator
  separatorWrap: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: 14,
    gap: 8,
  },
  separatorLine: { flex: 1, height: 1, backgroundColor: "#F1EFF7" },
  separatorText: {
    fontSize: 11,
    color: "#9AA3B2",
    fontWeight: "600",
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "#F8F8FB",
    overflow: "hidden",
  },

  // ── Jump button
  jumpButton: {
    position: "absolute",
    right: 14,
    bottom: 110,
    backgroundColor: COLORS.primary,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 7,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  jumpButtonText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },

  composerWrap: {
    marginHorizontal: 12,
    marginBottom: 2,
    position: "relative",
  },
  composerStack: {
    minHeight: COMPOSER_BAR_HEIGHT,
    position: "relative",
    justifyContent: "flex-end",
  },
  bottomDock: {
    borderTopWidth: 0,
    backgroundColor: "transparent",
    paddingTop: 8,
  },
  replyComposerBar: {
    marginBottom: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.78)",
    backgroundColor: "rgba(255,255,255,0.68)",
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    shadowColor: "#0F172A",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  replyComposerAccent: {
    width: 3,
    height: 30,
    borderRadius: 2,
    backgroundColor: COLORS.primary,
  },
  replyComposerTextWrap: {
    flex: 1,
  },
  replyComposerTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.primary,
  },
  replyComposerSnippet: {
    marginTop: 2,
    fontSize: 12,
    color: COLORS.lightText,
  },
  replyComposerClose: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  composerRestrictionHintBar: {
    marginBottom: 10,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.74)",
    backgroundColor: "rgba(255,248,255,0.72)",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  composerRestrictionHintText: {
    flex: 1,
    fontSize: 12,
    color: "#6F5A7A",
    fontWeight: "600",
    lineHeight: 16,
  },

  // ── Image Crop Modal
  cropModalContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  cropModalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.95)",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  cropModalBackButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  cropModalBackText: {
    fontSize: 14,
    color: COLORS.text,
    fontWeight: "600",
  },
  cropModalTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text,
  },
  cropModalConfirmButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: COLORS.primary,
  },
  cropModalConfirmText: {
    fontSize: 14,
    color: "#FFFFFF",
    fontWeight: "700",
  },
  cropImageContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#000000",
  },
  cropImage: {
    width: "100%",
    height: "100%",
    resizeMode: "contain",
  },
  cropHintText: {
    textAlign: "center",
    fontSize: 12,
    color: COLORS.lightText,
    paddingVertical: 12,
    backgroundColor: "#000",
  },

  // ── Emoji Picker Modal
  emojiTray: {
    flex: 1,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginHorizontal: 8,
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
  },
  emojiPanelLayer: {
    overflow: "hidden",
    paddingBottom: 2,
  },
  emojiPickerHeaderInline: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  emojiPickerTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text,
  },
  emojiHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 0,
  },
  emojiActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.05)",
  },
  emojiPickerClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
  },
  emojiPickerContainer: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },


  // ── Pending Attachment Card (New WhatsApp Style)
  pendingAttachmentCardNew: {
    marginHorizontal: 8,
    marginBottom: 12,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.75)",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: COLORS.border,
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  pendingAttachmentPreviewContainer: {
    position: "relative",
    width: "100%",
    height: 220,
    backgroundColor: "#F0F0F0",
  },
  pendingAttachmentPreviewNew: {
    width: "100%",
    height: "100%",
    resizeMode: "cover",
  },
  viewOnceButtonOverlay: {
    position: "absolute",
    bottom: 12,
    right: 12,
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  viewOnceButtonActive: {
    backgroundColor: "rgba(244,95,122,0.8)",
  },
  viewOnceButtonText: {
    fontSize: 11,
    color: "#FFFFFF",
    fontWeight: "700",
  },
  pendingAttachmentActionsNew: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "rgba(255,255,255,0.5)",
    borderTopWidth: 1,
    borderTopColor: "rgba(0,0,0,0.06)",
  },
  pendingAttachmentEditButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "rgba(244,95,122,0.1)",
    borderWidth: 1,
    borderColor: "rgba(244,95,122,0.3)",
  },
  pendingAttachmentCancelButtonNew: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "rgba(211,47,47,0.1)",
    borderWidth: 1,
    borderColor: "rgba(211,47,47,0.3)",
  },
  actionButtonText: {
    fontSize: 12,
    color: COLORS.primary,
    fontWeight: "700",
  },

  // ── Attach Menu
  attachMenuOverlayRoot: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 180,
    elevation: 18,
  },
  attachMenuBackdropPressable: {
    ...StyleSheet.absoluteFillObject,
  },
  attachMenuBackdropBlurWrap: {
    ...StyleSheet.absoluteFillObject,
  },
  attachMenuBackdropTint: {
    ...StyleSheet.absoluteFillObject,
  },
  attachMenuBackdropGradient: {
    ...StyleSheet.absoluteFillObject,
  },
  attachMenuPositioner: {
    position: "absolute",
    left: 16,
    right: 16,
    alignItems: "flex-end",
  },
  attachMenuAnimatedWrap: {
    width: "100%",
    maxWidth: 344,
  },
  attachMenu: {
    overflow: "hidden",
    borderRadius: 28,
    borderWidth: 1,
    borderColor: "rgba(231,216,247,0.92)",
    backgroundColor: "rgba(255,250,255,0.92)",
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 18,
    shadowColor: "#8F66C8",
    shadowOpacity: 0.22,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 18 },
    elevation: 16,
  },
  attachMenuGlow: {
    ...StyleSheet.absoluteFillObject,
  },
  attachMenuHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 14,
  },
  attachMenuTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: "800",
    color: "#30223B",
  },
  attachMenuHeaderAccent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(230,214,244,0.9)",
    backgroundColor: "rgba(255,255,255,0.66)",
  },
  attachMenuHeaderDotPrimary: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: AppPalette.brand.primary,
  },
  attachMenuHeaderDotSecondary: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: AppPalette.brand.accentPurple,
  },
  attachMenuGrid: {
    gap: 10,
  },
  attachMenuItem: {
    width: "100%",
  },
  attachMenuItemPressed: {
    opacity: 0.94,
    transform: [{ scale: 0.988 }],
  },
  attachMenuItemCard: {
    minHeight: 76,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 20,
    paddingHorizontal: 15,
    paddingVertical: 13,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "rgba(233,221,245,0.9)",
    shadowColor: "#C38BEE",
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 9 },
    elevation: 5,
  },
  attachMenuChevron: {
    marginLeft: 8,
    opacity: 0.66,
  },
  attachMenuIconBg: {
    width: 50,
    height: 50,
    borderRadius: 17,
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#A56DDA",
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  attachMenuCopyWrap: {
    flex: 1,
    gap: 3,
    minWidth: 0,
  },
  attachMenuText: {
    fontSize: 14,
    color: "#2C2036",
    fontWeight: "800",
  },
  attachMenuSubtext: {
    fontSize: 11,
    lineHeight: 14,
    color: "rgba(98,81,118,0.72)",
    fontWeight: "600",
  },
  attachMenuItemFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  attachMenuItemSpark: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(139,92,246,0.18)",
  },

  // ── Input bar
  inputBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: COMPOSER_BAR_HEIGHT,
    backgroundColor: "transparent",
  },
  inputBarBlur: {
    borderRadius: 30,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.68)",
    backgroundColor: "#FCF8FF",
    shadowColor: "#0F172A",
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  inputShell: {
    flex: 1,
    minHeight: 42,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  inputShellFocused: {
    borderColor: "rgba(167,85,247,0.42)",
    shadowColor: "#A855F7",
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 3,
  },
  inlineIconButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 0,
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  inlineIconButtonDisabled: {
    opacity: 0.58,
  },
  input: {
    flex: 1,
    minHeight: 0,
    maxHeight: 108,
    paddingHorizontal: 8,
    paddingVertical: 4,
    textAlignVertical: "top",
    color: COLORS.text,
    opacity: 1,
    includeFontPadding: true,
    fontSize: 15.5,
    fontWeight: "500",
  },
  recordingInlineShell: {
    flex: 1,
    minHeight: 42,
    borderRadius: 24,
    backgroundColor: "rgba(255,255,255,0.68)",
    borderWidth: 1,
    borderColor: "rgba(239,68,68,0.2)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 14,
  },
  recordingTimerWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  recordingLiveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#EF4444",
  },
  recordingTimerText: {
    color: "#E11D48",
    fontSize: 15,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  slideCancelHint: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
  },
  slideCancelText: {
    color: "#7C8798",
    fontSize: 13,
    fontWeight: "700",
  },
  sendButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#8B5CF6",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#8B5CF6",
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  sendButtonRecording: {
    backgroundColor: "#EF4444",
    shadowColor: "#EF4444",
  },
  sendButtonRecordingPassive: {
    backgroundColor: "#A7AED8",
    shadowColor: "#A7AED8",
    opacity: 0.92,
  },
  voiceTrayLayer: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: VOICE_TRAY_BOTTOM_OFFSET,
    zIndex: 40,
  },
  voiceComposerCard: {
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 164,
    backgroundColor: "rgba(255,247,252,0.96)",
    borderWidth: 1,
    borderColor: "rgba(230,205,243,0.94)",
    shadowColor: "#C973B8",
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  voiceComposerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(223,198,242,0.9)",
    backgroundColor: "rgba(247,236,252,0.96)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  voiceComposerLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  voiceComposerLabelText: {
    color: "#5E3050",
    fontSize: 13,
    fontWeight: "800",
  },
  voiceComposerTitle: {
    color: "#31203A",
    fontSize: 16,
    fontWeight: "800",
  },
  voiceComposerTimer: {
    color: "#7B4FC0",
    fontSize: 13,
    fontWeight: "800",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(139,92,246,0.12)",
    overflow: "hidden",
  },
  voiceComposerBody: {
    marginTop: 12,
    borderRadius: 18,
    backgroundColor: "rgba(252,244,255,0.98)",
    borderWidth: 1,
    borderColor: "rgba(232,210,246,0.92)",
    paddingHorizontal: 14,
    paddingVertical: 16,
    gap: 10,
    minHeight: 84,
  },
  voiceComposerBodyCentered: {
    alignItems: "center",
    justifyContent: "center",
  },
  voicePreparingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  voicePreparingText: {
    color: "#7A4363",
    fontSize: 13,
    fontWeight: "700",
  },
  voiceComposerSubcopy: {
    color: "#6F5A7A",
    fontSize: 12,
    fontWeight: "700",
  },
  recordingBarsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 26,
  },
  recordingBar: {
    width: 6,
    height: 22,
    borderRadius: 999,
    backgroundColor: AppPalette.brand.primary,
  },
  recordingPulseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: AppPalette.brand.primary,
  },
  voiceComposerActions: {
    marginTop: 14,
    flexDirection: "row",
    gap: 10,
  },
  voiceActionButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  voiceActionGhost: {
    backgroundColor: "rgba(255,255,255,0.96)",
    borderWidth: 1,
    borderColor: "rgba(214,180,235,0.92)",
  },
  voiceActionGhostText: {
    color: "#933A7A",
    fontSize: 14,
    fontWeight: "700",
  },
  voiceActionPrimary: {
    backgroundColor: COLORS.primary,
    shadowColor: AppPalette.brand.primary,
    shadowOpacity: 0.26,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  voiceActionPrimaryDisabled: {
    opacity: 0.78,
  },
  voiceActionPrimaryText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
  voicePreviewRow: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  voicePreviewPlayButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#9B58C6",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#9B58C6",
    shadowOpacity: 0.24,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  voicePreviewWaveWrap: {
    flex: 1,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "rgba(241,221,250,0.76)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  voicePreviewWaveform: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    height: 28,
  },
  voicePreviewWaveBar: {
    flex: 1,
    minWidth: 3,
    maxWidth: 5,
    borderRadius: 999,
  },
  voicePreviewWaveBarPlayed: {
    backgroundColor: "#9B58C6",
  },
  voicePreviewWaveBarIdle: {
    backgroundColor: "rgba(155,88,198,0.22)",
  },
  voicePreviewMeta: {
    marginTop: 6,
    color: "#88708F",
    fontSize: 12,
    fontWeight: "600",
  },
  recordingHintWrap: {
    marginBottom: 8,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#EF4444",
  },
  recordingHintText: {
    fontSize: 12,
    color: COLORS.lightText,
    fontWeight: "600",
  },

  callModalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.24)",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  callModalCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    backgroundColor: "rgba(255,255,255,0.96)",
    padding: 14,
  },
  outgoingCallCard: {
    alignItems: "center",
  },
  outgoingCallIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  callModalTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "800",
    textAlign: "center",
  },
  callModalSubtitle: {
    marginTop: 4,
    color: COLORS.lightText,
    fontSize: 13,
    textAlign: "center",
  },
  callModalActions: {
    marginTop: 14,
    flexDirection: "row",
    gap: 10,
  },
  callDeclineBtn: {
    flex: 1,
    borderRadius: 10,
    backgroundColor: "#D14343",
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
  },
  callAcceptBtn: {
    flex: 1,
    borderRadius: 10,
    backgroundColor: "#2E7D32",
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
  },
  callActionText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  profileActionSheet: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#ECEAF3",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
    gap: 10,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 10,
  },
  profileActionModalRoot: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  profileActionBackdropPressable: {
    ...StyleSheet.absoluteFillObject,
  },
  profileActionBackdropTint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.25)",
  },
  profileActionSheetWrap: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
  },
  profileActionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 4,
  },
  profileActionAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.82)",
  },
  profileActionMeta: {
    flex: 1,
    gap: 3,
  },
  profileActionNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  profileActionTitle: {
    color: "#1F2430",
    fontSize: 17,
    fontWeight: "800",
  },
  profileActionPresenceText: {
    color: "#6B7280",
    fontSize: 12,
    fontWeight: "500",
  },
  profileActionCampusChip: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 0,
    backgroundColor: "#F1F3F6",
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  profileActionCampusChipText: {
    color: "#6B7280",
    fontSize: 11,
    fontWeight: "600",
  },
  profileActionCopyBlock: {
    marginTop: 2,
    gap: 2,
  },
  profileActionLabel: {
    color: "#8A7698",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  profileActionSubtitle: {
    color: "#5A4768",
    fontSize: 14,
    fontWeight: "600",
  },
  profileActionPrimary: {
    borderRadius: 13,
    backgroundColor: "#5B6EF5",
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  profileActionPrimaryText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
  profileActionSecondary: {
    borderRadius: 13,
    backgroundColor: "#F3F4F7",
    borderWidth: 0,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  profileActionSecondaryText: {
    color: "#5B6EF5",
    fontSize: 15,
    fontWeight: "700",
  },
  profileActionBtnPressed: {
    transform: [{ scale: 0.98 }],
  },
  profileActionCancelWrap: {
    marginTop: 2,
  },
  profileActionCancel: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: 12,
  },
  profileActionCancelPressed: {
    backgroundColor: "rgba(255,255,255,0.45)",
  },
  profileActionCancelText: {
    color: "#9AA3B2",
    fontSize: 14,
    fontWeight: "600",
  },
  reportDetailsBackdrop: {
    flex: 1,
    backgroundColor: "rgba(41,16,62,0.32)",
    justifyContent: "center",
    paddingHorizontal: 22,
  },
  reportDetailsSheet: {
    borderRadius: 24,
    backgroundColor: "rgba(252,247,255,0.98)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.76)",
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 16,
    shadowColor: "#B96DF2",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 12,
  },
  reportDetailsTitle: {
    color: "#2A2030",
    fontSize: 17,
    fontWeight: "700",
  },
  reportDetailsSubtitle: {
    marginTop: 6,
    color: "#7A6D67",
    fontSize: 13,
    lineHeight: 18,
  },
  reportDetailsInput: {
    minHeight: 116,
    marginTop: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(195,174,219,0.64)",
    backgroundColor: "rgba(255,255,255,0.84)",
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 20,
  },
  reportDetailsCount: {
    marginTop: 8,
    color: "#8A689B",
    fontSize: 11,
    fontWeight: "600",
    textAlign: "right",
  },
  reportDetailsActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  reportDetailsSecondaryButton: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(195,174,219,0.68)",
    backgroundColor: "rgba(255,255,255,0.78)",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
  },
  reportDetailsSecondaryText: {
    color: "#6F5D7D",
    fontSize: 14,
    fontWeight: "700",
  },
  reportDetailsPrimaryButton: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: "#8B5CF6",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    shadowColor: "#8B5CF6",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 4,
  },
  reportDetailsPrimaryButtonBusy: {
    opacity: 0.78,
  },
  reportDetailsPrimaryText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },

  // ── Message action tray reactions
  trayReactionHeader: {
    gap: 10,
  },
  trayReactionCopy: {
    gap: 2,
  },
  trayReactionEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.2,
    textTransform: "uppercase",
    color: "#8B5CF6",
  },
  trayReactionHint: {
    fontSize: 12,
    color: "#8D7598",
    fontWeight: "500",
  },
  trayReactionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingBottom: 2,
  },
  trayReactionButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.68)",
    borderWidth: 1,
    borderColor: "rgba(188,129,224,0.33)",
    shadowColor: "#B35CDF",
    shadowOpacity: 0.13,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
    position: "relative",
  },
  trayReactionButtonActive: {
    backgroundColor: "rgba(247,233,255,0.92)",
    borderColor: "rgba(155,82,196,0.5)",
    transform: [{ scale: 1.04 }],
  },
  trayReactionButtonText: {
    fontSize: 22,
  },
  trayReactionButtonIndicator: {
    position: "absolute",
    right: -2,
    top: -2,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.95)",
    borderWidth: 1,
    borderColor: "rgba(155,82,196,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },

  // ── Empty search
  emptySearchWrap: { alignItems: "center", paddingVertical: 20 },
  emptySearchText: { color: COLORS.lightText, fontSize: 13 },
});
