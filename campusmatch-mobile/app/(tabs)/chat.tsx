import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  Animated,
  AppState,
  BackHandler,
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  Alert,
  ActivityIndicator,
  RefreshControl,
  TextInput,
  InteractionManager,
} from "react-native";
import { router } from "expo-router";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import { Feather, MaterialIcons } from "@expo/vector-icons";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { LinearGradient } from "expo-linear-gradient";
import { SolidSurface } from "@/components/ui/solid-surface";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useShallow } from "zustand/react/shallow";
import {
  getAllMatches,
  getMyMessageRequests,
  updateChatInboxPreferences,
  MessageRequest,
  type ChatUnreadSummary,
} from "../../src/api/chat";
import { getActiveStories, Story } from "../../src/api/stories";
import { getMe, MeResponse } from "../../src/api/auth";
import { getProfile, MyProfile } from "@/src/api/profile";
import { AppAvatar } from "@/components/ui/app-avatar";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { AppPalette, DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT, SCREEN_TINT_CHAT } from "@/constants/palette";
import { AppFonts } from "@/constants/fonts";
import { useChatUnreadStore } from "@/src/chat/chat-unread-store";
import {
  EMPTY_INBOX_PREFERENCES,
  useChatInboxPreferencesStore,
} from "@/src/chat/chat-inbox-preferences-store";
import { useTabReselect } from "@/src/navigation/use-tab-reselect";
import { getStoryOwnerLabel } from "@/src/stories/story-owner-label";
import { useStoryFeedStore } from "@/src/stories/story-feed-store";
import { useAuthStore } from "@/src/api/store/authStore";
import {
  formatUnreadBadgeCount,
} from "@/src/chat/unread-selectors";
const COLORS = {
  primary: AppPalette.brand.primary,
  background: AppPalette.background.base,
  surface: AppPalette.background.surfaceSolid,
  text: AppPalette.text.primary,
  lightText: AppPalette.text.secondary,
  border: AppPalette.neutral.borderSubtle,
  divider: AppPalette.neutral.divider,
  muted: AppPalette.text.muted,
  inactiveIcon: AppPalette.neutral.iconInactive,
  online: AppPalette.state.success,
  panel: AppPalette.background.surfaceSoft,
  panelBorder: AppPalette.neutral.borderSubtle,
  accentBlue: AppPalette.brand.primaryDark,
  requestPurple: AppPalette.brand.accentPurple,
};

interface ChatMatch {
  id: string;
  other_user_profile: {
    user_id: string;
    profile_id: string;
    full_name: string;
    bio: string;
    primary_photo: string | null;
    campus: string | null;
    is_verified?: boolean;
    is_premium?: boolean;
    is_online?: boolean;
    presence_state?: "online" | "offline";
    last_seen_at?: string | null;
    last_seen_status?: string | null;
    last_seen_visible?: boolean;
  } | null;
  is_active: boolean;
  created_at: string;
  last_message?: string;
  last_message_time?: string | null;
  last_message_sender_id?: string | null;
  last_message_status?: "sent" | "delivered" | "read" | null;
  last_message_read_at?: string | null;
  last_message_delivered_at?: string | null;
  unread_count?: number;
  inbox_is_pinned?: boolean;
  inbox_pinned_at?: string | null;
  inbox_is_archived?: boolean;
  inbox_is_deleted?: boolean;
}

const toUnixTime = (isoDate?: string | null, fallbackDate?: string | null) => {
  const source = isoDate || fallbackDate;
  if (!source) return 0;
  const timestamp = new Date(source).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
};

const sortMatchesByRecency = (items: ChatMatch[]) => {
  return [...items].sort((a, b) => {
    const aPinned = !!a.inbox_is_pinned;
    const bPinned = !!b.inbox_is_pinned;
    if (aPinned !== bPinned) {
      return aPinned ? -1 : 1;
    }

    const aPinnedAt = toUnixTime(a.inbox_pinned_at);
    const bPinnedAt = toUnixTime(b.inbox_pinned_at);
    if (aPinnedAt !== bPinnedAt) {
      return bPinnedAt - aPinnedAt;
    }

    const aTime = toUnixTime(a.last_message_time, a.created_at);
    const bTime = toUnixTime(b.last_message_time, b.created_at);
    return bTime - aTime;
  });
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

const buildChatUnreadSummaryFromInbox = (
  userId: string,
  matches: ChatMatch[],
  requests: MessageRequest[]
): ChatUnreadSummary => {
  const unreadByMatchId = Object.fromEntries(
    matches
      .filter((match) => Number(match.unread_count || 0) > 0)
      .map((match) => [String(match.id), Number(match.unread_count || 0)])
  );

  const chatUnreadCount = Object.values(unreadByMatchId).reduce(
    (sum, count) => sum + Number(count || 0),
    0
  );
  const messageRequestUnreadCount = requests.filter(
    (request) => request.status === "pending"
  ).length;

  return {
    user_id: userId,
    unread_by_match_id: unreadByMatchId,
    chat_unread_count: chatUnreadCount,
    group_unread_count: 0,
    message_request_unread_count: messageRequestUnreadCount,
    total_unread_count: chatUnreadCount + messageRequestUnreadCount,
  };
};

const OutgoingStatusIcon = ({
  status,
}: {
  status?: "sent" | "delivered" | "read" | null;
}) => {
  if (!status) return null;

  if (status === "read") {
    return <MaterialIcons name="done-all" size={14} color={AppPalette.brand.primary} />;
  }

  if (status === "delivered") {
    return <MaterialIcons name="done-all" size={14} color={AppPalette.text.secondary} />;
  }

  return <MaterialIcons name="done" size={14} color={AppPalette.text.secondary} />;
};

type StoryRailItem = {
  key: string;
  story: Story | null;
  authorId: string;
  authorName: string;
  authorPhoto: string | null;
  hasStory: boolean;
  viewedByMe: boolean;
  latestTime: number;
  isMine: boolean;
};

type InboxListItem =
  | { type: "request"; request: MessageRequest }
  | { type: "match"; match: ChatMatch };

type InboxFilter = "all" | "unread" | "requests" | "archived";
const FILTER_CHIP_PRESS_RETENTION_OFFSET = {
  top: 10,
  bottom: 10,
  left: 10,
  right: 10,
};
const TAB_BAR_HEIGHT = 56;
const FAB_TAB_BAR_GAP = 16;

function ChatAvatar({
  uri,
  name,
  size,
  imageStyle,
  placeholderStyle,
  initialsStyle,
  logKey,
}: {
  uri?: string | null;
  name?: string | null;
  size: number;
  imageStyle?: object;
  placeholderStyle?: object;
  initialsStyle?: object;
  logKey: string;
}) {
  return (
    <AppAvatar
      uri={uri}
      name={name}
      size={size}
      containerStyle={styles.avatarBase}
      imageStyle={imageStyle}
      fallbackStyle={[styles.avatarPlaceholder, placeholderStyle]}
      initialsStyle={[styles.initials, initialsStyle]}
      logKey={logKey}
    />
  );
}

const getLatestStory = (items: Story[]) => {
  return [...items].sort((a, b) => {
    const timeDiff = toUnixTime(b.created_at) - toUnixTime(a.created_at);
    if (timeDiff !== 0) return timeDiff;
    return b.id.localeCompare(a.id);
  })[0];
};

const getPrimaryProfilePhoto = (profile: MyProfile | null) => {
  if (!profile) return null;

  const firstPhoto = Array.isArray(profile.photos)
    ? profile.photos.find(
        (photo) =>
          typeof photo?.image_url === "string" && photo.image_url.trim().length > 0
      )
    : null;

  return firstPhoto?.image_url || profile.avatar_image_url || null;
};

const buildStoryRail = (
  items: Story[],
  currentUserId: string | null,
  currentUserPhoto: string | null
): StoryRailItem[] => {
  const stories = dedupeStoriesById(Array.isArray(items) ? items : []).filter(
    (story) => !story.is_expired
  );
  const myStories = currentUserId
    ? stories.filter((story) => story.author_id === currentUserId)
    : [];

  const latestMine = myStories.length > 0 ? getLatestStory(myStories) : null;
  const myItem: StoryRailItem = {
    key: "your-story",
    story: latestMine,
    authorId: currentUserId || "me",
    authorName: getStoryOwnerLabel({
      authorId: currentUserId,
      authorName: latestMine?.author_name ?? null,
      currentUserId,
    }),
    authorPhoto: latestMine?.author_photo ?? currentUserPhoto ?? null,
    hasStory: !!latestMine,
    viewedByMe: false,
    latestTime: latestMine ? toUnixTime(latestMine.created_at) : 0,
    isMine: true,
  };

  const otherStories = currentUserId
    ? stories.filter((story) => story.author_id !== currentUserId)
    : stories;

  const groupedByAuthor = new Map<string, Story[]>();
  otherStories.forEach((story) => {
    const bucket = groupedByAuthor.get(story.author_id) || [];
    bucket.push(story);
    groupedByAuthor.set(story.author_id, bucket);
  });

  const others: StoryRailItem[] = Array.from(groupedByAuthor.entries())
    .map(([authorId, authorStories]) => {
      const latestStory = getLatestStory(authorStories);
      const hasUnseen = authorStories.some((story) => !story.viewed_by_me);

      return {
        key: `story-author-${authorId}`,
        story: latestStory,
        authorId,
        authorName: getStoryOwnerLabel({
          authorId,
          authorName: latestStory.author_name,
          currentUserId,
        }),
        authorPhoto: latestStory.author_photo,
        hasStory: true,
        viewedByMe: !hasUnseen,
        latestTime: toUnixTime(latestStory.created_at),
        isMine: false,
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

  return [myItem, ...others];
};

const InboxHeader = React.memo(function InboxHeader({
  insetTop,
  isPremium,
  onOpenPremium,
  activeFilter,
  setActiveFilter,
  unreadFilterCount,
  pendingRequestCount,
  archivedInboxCount,
  searchQuery,
  setSearchQuery,
  searchInputRef,
  focusSearch,
  storyRail,
  onOpenStoryCard,
  onOpenFeed,
}: {
  insetTop: number;
  isPremium: boolean;
  onOpenPremium: () => void;
  activeFilter: InboxFilter;
  setActiveFilter: (next: InboxFilter) => void;
  unreadFilterCount: number;
  pendingRequestCount: number;
  archivedInboxCount: number;
  searchQuery: string;
  setSearchQuery: (next: string) => void;
  searchInputRef: React.RefObject<TextInput | null>;
  focusSearch: () => void;
  storyRail: StoryRailItem[];
  onOpenStoryCard: (item: StoryRailItem) => void;
  onOpenFeed: () => void;
}) {
  const handleSelectFilter = useCallback(
    (next: InboxFilter) => {
      setActiveFilter(next);
    },
    [setActiveFilter]
  );

  const renderStoryCard = ({ item }: { item: StoryRailItem }) => {
    const isAddState = item.isMine && !item.hasStory;
    const ringStyle = isAddState
      ? styles.storyRingNone
      : item.isMine
        ? styles.storyRingMine
        : item.viewedByMe
          ? styles.storyRingSeen
          : styles.storyRingUnseen;
    const labelText = item.authorName;

    return (
      <Pressable
        style={[styles.storyCard, isAddState && styles.storyCardAddState]}
        onPress={() => onOpenStoryCard(item)}
      >
        <View style={[styles.storyRing, ringStyle]}>
          <ChatAvatar
            uri={item.authorPhoto}
            name={item.authorName}
            size={58}
            imageStyle={styles.storyAvatar}
            initialsStyle={styles.storyInitials}
            logKey={`story:${item.authorId}`}
          />

          {item.isMine ? (
            <Pressable
              style={[
                styles.storyAddBadge,
                isAddState && styles.storyAddBadgeIdle,
              ]}
              onPress={(e) => {
                e.stopPropagation();
                router.push("/stories/create" as any);
              }}
              hitSlop={8}
            >
              <MaterialIcons name="add" size={12} color="#FFFFFF" />
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.storyLabel} numberOfLines={1}>
          {labelText}
        </Text>
        {isAddState ? (
          <Text style={styles.storyHint} numberOfLines={1}>
            Tap to add
          </Text>
        ) : null}
      </Pressable>
    );
  };

  const [storiesExpanded, setStoriesExpanded] = React.useState(false);
  const [searchRevealed, setSearchRevealed] = React.useState(false);

  // Keep the field on screen while a query is active, even if the header
  // remounts (it is rendered as a list header and can be recreated).
  const showSearchField = searchRevealed || !!searchQuery;

  const storyPreviewItems = storyRail.filter((item) => !item.isMine && item.hasStory);
  const storySummaryLabel =
    storyPreviewItems.length > 0
      ? `${storyPreviewItems.length} campus ${storyPreviewItems.length === 1 ? "story" : "stories"} today`
      : "Add to your story";

  const handleToggleSearch = useCallback(() => {
    setSearchRevealed((current) => {
      const next = !current;
      if (next) {
        setTimeout(focusSearch, 40);
      } else {
        setSearchQuery("");
      }
      return next;
    });
  }, [focusSearch, setSearchQuery]);

  const renderTab = (
    key: InboxFilter,
    label: string,
    count: number,
    badgeTone: "accent" | "soft"
  ) => {
    const selected = activeFilter === key;
    return (
      <Pressable
        key={key}
        style={[styles.inboxTab, selected && styles.inboxTabActive]}
        onPress={() => handleSelectFilter(key)}
        hitSlop={8}
        pressRetentionOffset={FILTER_CHIP_PRESS_RETENTION_OFFSET}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        accessibilityLabel={count > 0 ? `${label}, ${count}` : label}
      >
        <Text style={[styles.inboxTabText, selected && styles.inboxTabTextActive]}>
          {label}
        </Text>
        {count > 0 ? (
          <View
            style={[
              styles.inboxTabBadge,
              badgeTone === "soft" && styles.inboxTabBadgeSoft,
            ]}
          >
            <Text
              style={[
                styles.inboxTabBadgeText,
                badgeTone === "soft" && styles.inboxTabBadgeTextSoft,
              ]}
            >
              {formatUnreadBadgeCount(count)}
            </Text>
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    <View>
      <View style={[styles.heroHeader, { paddingTop: insetTop + 8 }]}>
        <Text style={styles.headerTitle}>Inbox</Text>
        <View style={styles.headerInlineActions}>
          {!isPremium ? (
            <Pressable
              style={({ pressed }) => [styles.goUnlimitedBtn, pressed && styles.goUnlimitedBtnPressed]}
              onPress={onOpenPremium}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Go unlimited with Premium"
            >
              <Feather name="zap" size={12} color="#FFFFFF" />
              <Text style={styles.goUnlimitedBtnText}>Unlimited</Text>
            </Pressable>
          ) : null}

          <Pressable
            style={({ pressed }) => [
              styles.headerRoundButton,
              showSearchField && styles.headerRoundButtonActive,
              pressed && styles.headerCompactIconPressed,
            ]}
            onPress={handleToggleSearch}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={showSearchField ? "Close search" : "Search conversations"}
          >
            <Feather
              name={showSearchField ? "x" : "search"}
              size={16}
              color={showSearchField ? "#FFFFFF" : AppPalette.brand.primary}
            />
          </Pressable>
        </View>
      </View>

      <View style={styles.inboxTabsRow}>
        {renderTab("all", "All", 0, "accent")}
        {renderTab("unread", "Unread", unreadFilterCount, "accent")}
        {renderTab("requests", "Requests", pendingRequestCount, "soft")}
        {archivedInboxCount > 0 ? renderTab("archived", "Archived", 0, "soft") : null}
      </View>

      {showSearchField ? (
        <Pressable style={styles.searchWrap} onPress={focusSearch}>
          <Feather name="search" size={16} color={COLORS.lightText} />
          <TextInput
            ref={searchInputRef}
            style={styles.searchInput}
            placeholder="Search chats, people, campus"
            placeholderTextColor={COLORS.lightText}
            value={searchQuery}
            onChangeText={setSearchQuery}
            blurOnSubmit={false}
            returnKeyType="search"
            autoFocus
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery("")} hitSlop={6}>
              <Feather name="x" size={16} color={COLORS.lightText} />
            </Pressable>
          ) : null}
        </Pressable>
      ) : null}

      {storiesExpanded ? (
        <>
          <View style={styles.storiesSectionHeader}>
            <Pressable
              style={styles.storiesCollapseTrigger}
              onPress={() => setStoriesExpanded(false)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Collapse campus stories"
            >
              <Text style={styles.storiesSectionTitle}>Campus circle</Text>
              <Feather name="chevron-up" size={16} color={AppPalette.text.secondary} />
            </Pressable>
            <Pressable onPress={onOpenFeed} hitSlop={8}>
              <Text style={styles.storiesSectionAction}>Open feed</Text>
            </Pressable>
          </View>

          <FlatList
            data={storyRail}
            renderItem={renderStoryCard}
            keyExtractor={(item) => item.key}
            horizontal
            keyboardShouldPersistTaps="always"
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.storiesRail}
            ListFooterComponent={
              storyRail.length <= 1 ? (
                <View style={styles.noStoriesCard}>
                  <Text style={styles.noStoriesTitle}>No active campus stories</Text>
                  <Text style={styles.noStoriesText}>Be the first to post what is happening around campus today.</Text>
                </View>
              ) : null
            }
          />
        </>
      ) : (
        <Pressable
          style={({ pressed }) => [styles.storySummaryRow, pressed && styles.storySummaryRowPressed]}
          onPress={() => setStoriesExpanded(true)}
          accessibilityRole="button"
          accessibilityLabel={`${storySummaryLabel}. Expand campus stories`}
        >
          <View style={styles.storySummaryAvatars}>
            {storyPreviewItems.length > 0 ? (
              storyPreviewItems.slice(0, 3).map((item, index) => (
                <View
                  key={item.key}
                  style={[styles.storySummaryAvatar, index > 0 && styles.storySummaryAvatarStacked]}
                >
                  <ChatAvatar
                    uri={item.authorPhoto}
                    name={item.authorName}
                    size={26}
                    imageStyle={styles.storySummaryAvatarImage}
                    initialsStyle={styles.storySummaryInitials}
                    logKey={`story-summary:${item.authorId}`}
                  />
                </View>
              ))
            ) : (
              <View style={[styles.storySummaryAvatar, styles.storySummaryAddAvatar]}>
                <Feather name="plus" size={13} color={AppPalette.brand.primary} />
              </View>
            )}
          </View>
          <Text style={styles.storySummaryLabel} numberOfLines={1}>
            {storySummaryLabel}
          </Text>
          <Feather name="chevron-right" size={16} color={AppPalette.text.muted} />
        </Pressable>
      )}
    </View>
  );
});

const InboxSelectionHeader = React.memo(function InboxSelectionHeader({
  insetTop,
  selectedCount,
  onClearSelection,
  onPin,
  onArchive,
  onDelete,
  canUnpin,
}: {
  insetTop: number;
  selectedCount: number;
  onClearSelection: () => void;
  onPin: () => void;
  onArchive: () => void;
  onDelete: () => void;
  canUnpin: boolean;
}) {
  return (
    <View style={[styles.selectionHeader, { paddingTop: insetTop + 8 }]}>
      <View style={styles.selectionHeaderTopRow}>
        <Pressable
          style={({ pressed }) => [styles.selectionCloseButton, pressed && styles.selectionCloseButtonPressed]}
          onPress={onClearSelection}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Exit selection"
        >
          <MaterialIcons name="close" size={20} color={COLORS.text} />
        </Pressable>
        <View style={styles.selectionHeaderTextWrap}>
          <Text style={styles.selectionHeaderTitle}>{selectedCount} selected</Text>
          <Text style={styles.selectionHeaderSubtitle}>Pin, archive, or delete from the toolbar.</Text>
        </View>
      </View>

      <View style={styles.selectionActionRow}>
        <Pressable
          style={({ pressed }) => [styles.selectionActionButton, pressed && styles.selectionActionButtonPressed]}
          onPress={onPin}
          accessibilityRole="button"
          accessibilityLabel={canUnpin ? "Unpin selected chats" : "Pin selected chats"}
        >
          <MaterialIcons name={canUnpin ? "push-pin" : "push-pin"} size={18} color="#8B5CF6" />
          <Text style={styles.selectionActionButtonText}>{canUnpin ? "Unpin" : "Pin"}</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.selectionActionButton, pressed && styles.selectionActionButtonPressed]}
          onPress={onArchive}
          accessibilityRole="button"
          accessibilityLabel="Archive selected chats"
        >
          <MaterialIcons name="archive" size={18} color="#8B5CF6" />
          <Text style={styles.selectionActionButtonText}>Archive</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.selectionActionButton, styles.selectionDeleteButton, pressed && styles.selectionActionButtonPressed]}
          onPress={onDelete}
          accessibilityRole="button"
          accessibilityLabel="Delete selected chats"
        >
          <MaterialIcons name="delete" size={18} color="#D92D20" />
          <Text style={[styles.selectionActionButtonText, styles.selectionDeleteButtonText]}>Delete</Text>
        </Pressable>
      </View>
    </View>
  );
});

export default function ChatScreen() {
  const MIN_FOCUS_REFRESH_INTERVAL_MS = 15000;
  const IDENTITY_REFRESH_MIN_INTERVAL_MS = 30000;
  const MIN_APP_ACTIVE_INBOX_REFRESH_INTERVAL_MS = 12000;
  const insets = useSafeAreaInsets();
  const fabScale = useRef(new Animated.Value(1)).current;
  const searchInputRef = useRef<TextInput>(null);
  const inboxListRef = useRef<FlatList<InboxListItem> | null>(null);
  const lastFocusRefreshAtRef = useRef(0);
  const lastIdentityRefreshAtRef = useRef(0);
  const lastAppActiveRefreshAtRef = useRef(0);
  const appStateRef = useRef(AppState.currentState);
  const isScreenFocused = useIsFocused();
  const [matches, setMatches] = useState<ChatMatch[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isPremium, setIsPremium] = useState(false);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [currentUserStoryPhoto, setCurrentUserStoryPhoto] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<InboxFilter>("all");
  const [, startFilterTransition] = useTransition();
  const deferredActiveFilter = useDeferredValue(activeFilter);
  const [requestInbox, setRequestInbox] = useState<MessageRequest[]>([]);
  const authUserId = useAuthStore((state) => state.authUserId);
  const unreadByMatchId = useChatUnreadStore((state) => state.unreadByMatchId);
  const clearUnread = useChatUnreadStore((state) => state.clearUnread);
  const markConversationRead = useChatUnreadStore((state) => state.markConversationRead);
  const refreshUnread = useChatUnreadStore((state) => state.refreshUnread);
  const setUnreadFromSummary = useChatUnreadStore((state) => state.setFromSummary);
  const storyFeedRevision = useStoryFeedStore((state) => state.revision);
  const inboxPreferences = useChatInboxPreferencesStore(
    useShallow(
      (state) =>
        authUserId ? state.byUserId[authUserId] || EMPTY_INBOX_PREFERENCES : EMPTY_INBOX_PREFERENCES,
    )
  );
  const {
    markMatchRead: clearManualUnread,
  } = useChatInboxPreferencesStore(
    useShallow((state) => ({
      markMatchRead: state.markMatchRead,
    }))
  );
  const {
    syncMatchPreferences,
    pinMatch,
    unpinMatch,
    archiveMatch,
    deleteMatch,
  } = useChatInboxPreferencesStore(
    useShallow((state) => ({
      syncMatchPreferences: state.syncMatchPreferences,
      pinMatch: state.pinMatch,
      unpinMatch: state.unpinMatch,
      archiveMatch: state.archiveMatch,
      deleteMatch: state.deleteMatch,
    }))
  );
  const archivedMatchIds = inboxPreferences.archivedMatchIds || EMPTY_INBOX_PREFERENCES.archivedMatchIds;
  const pinnedMatchIds = inboxPreferences.pinnedMatchIds || EMPTY_INBOX_PREFERENCES.pinnedMatchIds;
  const mutedMatchIds = inboxPreferences.mutedMatchIds || EMPTY_INBOX_PREFERENCES.mutedMatchIds;
  const deletedMatchIds = inboxPreferences.deletedMatchIds || EMPTY_INBOX_PREFERENCES.deletedMatchIds;
  const markedUnreadMatchIds =
    inboxPreferences.markedUnreadMatchIds || EMPTY_INBOX_PREFERENCES.markedUnreadMatchIds;
  const [selectedMatchIds, setSelectedMatchIds] = useState<Record<string, true>>({});

  const loadInbox = React.useCallback(async (showLoader: boolean = true) => {
    try {
      if (showLoader) setLoading(true);
      setError("");

      const [matchesResult, storiesResult, requestsResult] = await Promise.allSettled([
        getAllMatches(),
        getActiveStories(),
        getMyMessageRequests(),
      ]);

      const incomingMatches =
        matchesResult.status === "fulfilled" ? matchesResult.value || [] : [];
      const storiesResponse =
        storiesResult.status === "fulfilled" ? storiesResult.value : null;
      const incomingStories = storiesResponse
        ? storiesResponse.results || storiesResponse || []
        : [];
      const incomingRequests =
        requestsResult.status === "fulfilled"
          ? requestsResult.value?.inbox || []
          : [];

      if (matchesResult.status === "rejected") {
        const reason: any = matchesResult.reason;
        console.log("INBOX LOAD ERROR [matches]:", reason?.response?.data || reason?.message || reason);
      }
      if (storiesResult.status === "rejected") {
        const reason: any = storiesResult.reason;
        console.log("INBOX LOAD ERROR [stories]:", reason?.response?.data || reason?.message || reason);
      }
      if (requestsResult.status === "rejected") {
        const reason: any = requestsResult.reason;
        console.log("INBOX LOAD ERROR [requests]:", reason?.response?.data || reason?.message || reason);
      }

      setMatches(sortMatchesByRecency(incomingMatches));
      setStories(incomingStories);
      setRequestInbox(incomingRequests);

      if (authUserId && matchesResult.status === "fulfilled") {
        syncMatchPreferences(authUserId, {
          pinnedMatchIds: Object.fromEntries(
            incomingMatches
              .filter((item) => !!item.inbox_is_pinned)
              .map((item) => [String(item.id), true])
          ),
          archivedMatchIds: Object.fromEntries(
            incomingMatches
              .filter((item) => !!item.inbox_is_archived)
              .map((item) => [String(item.id), true])
          ),
          deletedMatchIds: Object.fromEntries(
            incomingMatches
              .filter((item) => !!item.inbox_is_deleted)
              .map((item) => [String(item.id), true])
          ),
        });
      }

      if (
        matchesResult.status === "rejected" &&
        storiesResult.status === "rejected" &&
        requestsResult.status === "rejected"
      ) {
        setError("Failed to load inbox");
      }

      if (authUserId) {
        setUnreadFromSummary(
          buildChatUnreadSummaryFromInbox(authUserId, incomingMatches, incomingRequests),
          { reason: "chat_inbox_load" }
        );
      }
    } catch (err: any) {
      console.log("INBOX LOAD ERROR:", err?.response?.data || err.message);
      setError("Failed to load inbox");
    } finally {
      if (showLoader) setLoading(false);
    }
  }, [authUserId, setUnreadFromSummary, syncMatchPreferences]);

  useEffect(() => {
    setMatches([]);
    setStories([]);
    setRequestInbox([]);
    setSearchQuery("");
    setActiveFilter("all");
    setSelectedMatchIds({});
    lastFocusRefreshAtRef.current = 0;
    lastIdentityRefreshAtRef.current = 0;
  }, [authUserId]);

  useEffect(() => {
    loadInbox(true);
  }, [loadInbox]);

  useEffect(() => {
    if (storyFeedRevision === 0) return;
    loadInbox(false);
  }, [loadInbox, storyFeedRevision]);

  useFocusEffect(
    React.useCallback(() => {
      const now = Date.now();
      if (now - lastFocusRefreshAtRef.current < MIN_FOCUS_REFRESH_INTERVAL_MS) {
        return undefined;
      }
      lastFocusRefreshAtRef.current = now;
      const unreadRefreshTask = authUserId
        ? InteractionManager.runAfterInteractions(() => {
            void refreshUnread(authUserId, "chat_tab_focus");
          })
        : null;
      const refreshTask = InteractionManager.runAfterInteractions(() => {
        void loadInbox(false);
      });
      return () => {
        unreadRefreshTask?.cancel();
        refreshTask.cancel();
      };
    }, [authUserId, loadInbox, refreshUnread])
  );

  const loadCurrentUserIdentity = useCallback(async () => {
    try {
      const [meResponse, profileResponse] = await Promise.all([
        getMe(),
        getProfile().catch(() => null),
      ]);
      setMe(meResponse);
      setIsPremium(!!meResponse.is_premium);
      setCurrentUserStoryPhoto(getPrimaryProfilePhoto(profileResponse));
    } catch (err: any) {
      console.log("CHAT ME ERROR:", err?.response?.data || err.message);
    }
  }, []);

  useEffect(() => {
    lastIdentityRefreshAtRef.current = Date.now();
    void loadCurrentUserIdentity();
  }, [loadCurrentUserIdentity]);

  useFocusEffect(
    React.useCallback(() => {
      const now = Date.now();
      if (now - lastIdentityRefreshAtRef.current < IDENTITY_REFRESH_MIN_INTERVAL_MS) {
        return undefined;
      }
      lastIdentityRefreshAtRef.current = now;
      const refreshTask = InteractionManager.runAfterInteractions(() => {
        void loadCurrentUserIdentity();
      });
      return () => {
        refreshTask.cancel();
      };
    }, [loadCurrentUserIdentity])
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      const wasActive = appStateRef.current === "active";
      appStateRef.current = nextState;

      if (nextState !== "active" || wasActive || !isScreenFocused) {
        return;
      }

      const now = Date.now();
      if (
        now - lastAppActiveRefreshAtRef.current <
        MIN_APP_ACTIVE_INBOX_REFRESH_INTERVAL_MS
      ) {
        return;
      }

      lastAppActiveRefreshAtRef.current = now;
      void loadInbox(false);
    });

    return () => {
      subscription.remove();
    };
  }, [isScreenFocused, loadInbox]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadInbox(false);
    setRefreshing(false);
  }, [loadInbox]);

  const handleFabPressIn = () => {
    Animated.spring(fabScale, {
      toValue: 0.93,
      useNativeDriver: true,
      speed: 30,
      bounciness: 8,
    }).start();
  };

  const handleFabPressOut = () => {
    Animated.spring(fabScale, {
      toValue: 1,
      useNativeDriver: true,
      speed: 26,
      bounciness: 8,
    }).start();
  };

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const getEffectiveUnreadCount = useCallback(
    (item: ChatMatch) => {
      const localUnread = Number(unreadByMatchId[item.id] || 0);
      if (localUnread > 0) {
        return localUnread;
      }

      const serverUnread = Number(item.unread_count || 0);
      if (serverUnread > 0) {
        return serverUnread;
      }

      return markedUnreadMatchIds[item.id] ? 1 : 0;
    },
    [markedUnreadMatchIds, unreadByMatchId]
  );

  const activeMatches = useMemo(
    () =>
      matches.filter(
        (item) => !deletedMatchIds[item.id] && !archivedMatchIds[item.id]
      ),
    [archivedMatchIds, deletedMatchIds, matches]
  );

  const archivedMatches = useMemo(
    () =>
      matches.filter(
        (item) => !deletedMatchIds[item.id] && !!archivedMatchIds[item.id]
      ),
    [archivedMatchIds, deletedMatchIds, matches]
  );

  const filterMatchesBySearch = useCallback((items: ChatMatch[]) => {
    if (!normalizedSearch) return items;

    return items.filter((item) => {
      const name = item.other_user_profile?.full_name?.toLowerCase() || "";
      const campus = item.other_user_profile?.campus?.toLowerCase() || "";
      const preview = (item.last_message || "").toLowerCase();
      return (
        name.includes(normalizedSearch) ||
        campus.includes(normalizedSearch) ||
        preview.includes(normalizedSearch)
      );
    });
  }, [normalizedSearch]);

  const filteredMatches = useMemo(
    () => filterMatchesBySearch(activeMatches),
    [activeMatches, filterMatchesBySearch]
  );

  const filteredArchivedMatches = useMemo(
    () => filterMatchesBySearch(archivedMatches),
    [archivedMatches, filterMatchesBySearch]
  );

  const pendingRequests = useMemo(
    () => (requestInbox || []).filter((request) => request.status === "pending"),
    [requestInbox]
  );

  const filterRequestsBySearch = useCallback((items: MessageRequest[]) => {
    if (!normalizedSearch) return items;

    return items.filter((request) => {
      const name = (request.sender_name || "").toLowerCase();
      const content = (request.content || "").toLowerCase();
      return name.includes(normalizedSearch) || content.includes(normalizedSearch);
    });
  }, [normalizedSearch]);

  const filteredPendingRequests = useMemo(
    () => filterRequestsBySearch(pendingRequests),
    [filterRequestsBySearch, pendingRequests]
  );

  const unreadMatches = useMemo(
    () =>
      sortMatchesByRecency(
        filteredMatches.filter((item) => getEffectiveUnreadCount(item) > 0)
      ),
    [filteredMatches, getEffectiveUnreadCount]
  );

  const visibleMatches = useMemo(() => sortMatchesByRecency(filteredMatches), [filteredMatches]);
  const visibleArchivedMatches = useMemo(
    () => sortMatchesByRecency(filteredArchivedMatches),
    [filteredArchivedMatches]
  );

  const visibleInboxItems = useMemo<InboxListItem[]>(() => {
    if (deferredActiveFilter === "requests") {
      return filteredPendingRequests.map((request) => ({ type: "request" as const, request }));
    }

    if (deferredActiveFilter === "unread") {
      return unreadMatches.map((match) => ({ type: "match" as const, match }));
    }

    if (deferredActiveFilter === "archived") {
      return visibleArchivedMatches.map((match) => ({ type: "match" as const, match }));
    }

    return visibleMatches.map((match) => ({ type: "match" as const, match }));
  }, [
    deferredActiveFilter,
    filteredPendingRequests,
    unreadMatches,
    visibleArchivedMatches,
    visibleMatches,
  ]);

  const archivedInboxCount = visibleArchivedMatches.length;
  const unreadFilterCount = unreadMatches.length;
  const pendingRequestCount = filteredPendingRequests.length;

  const formatTime = useCallback((isoDate: string | null | undefined, fallback: string) => {
    const target = isoDate || fallback;
    const date = new Date(target);

    // A missing or malformed timestamp previously produced NaN, which failed
    // every comparison below and rendered the literal string "Invalid Date".
    if (!target || Number.isNaN(date.getTime())) return "";

    const now = Date.now();
    // Clamp negatives so a server clock running ahead cannot yield "-3m".
    const diffMs = Math.max(0, now - date.getTime());
    const hour = 60 * 60 * 1000;
    const day = 24 * hour;

    if (diffMs < hour) {
      const mins = Math.max(1, Math.floor(diffMs / (60 * 1000)));
      return `${mins}m`;
    }

    if (diffMs < day) {
      return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }

    // Include the year once the message is from a previous calendar year,
    // otherwise "Apr 11" is ambiguous across years.
    if (date.getFullYear() !== new Date(now).getFullYear()) {
      return date.toLocaleDateString([], {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    }

    return date.toLocaleDateString([], { month: "short", day: "numeric" });
  }, []);

  const getMessagePreview = useCallback((item: ChatMatch) => {
    if (!item.last_message) return "Start a conversation";

    const preview = item.last_message.trim();
    const lower = preview.toLowerCase();
    if (lower.match(/\.(jpg|jpeg|png|gif|webp)$/)) return "Photo";
    if (lower.match(/\.(mp4|mov|avi|mkv)$/)) return "Video";
    if (lower.match(/\.(mp3|wav|m4a|aac)$/)) return "Voice note";
    if (lower.match(/\.(pdf|doc|docx|zip|ppt|pptx)$/)) return "File";
    return preview;
  }, []);

  const storyRail = useMemo(
    () => buildStoryRail(stories, me?.id || null, currentUserStoryPhoto),
    [currentUserStoryPhoto, me?.id, stories]
  );

  const openStory = React.useCallback((story: Story) => {
    if (me?.id && String(story.author_id) !== String(me.id)) {
      setStories((prev) =>
        prev.map((entry) =>
          entry.id === story.id
            ? {
                ...entry,
                viewed_by_me: true,
              }
            : entry
        )
      );
    }

    router.push(`/stories/${story.id}` as any);
  }, [me?.id]);

  const onPressStoryCard = React.useCallback((item: StoryRailItem) => {
    if (item.isMine && !item.hasStory) {
      router.push("/stories/create" as any);
      return;
    }

    if (!item.story) return;
    openStory(item.story);
  }, [openStory]);

  const onOpenFeed = React.useCallback(() => {
    router.push("/(tabs)/home" as any);
  }, []);

  const focusSearch = React.useCallback(() => {
    searchInputRef.current?.focus();
  }, []);

  const handleFilterChange = useCallback((next: InboxFilter) => {
    startFilterTransition(() => {
      setActiveFilter((current) => (current === next ? current : next));
    });
    inboxListRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, [startFilterTransition]);

  // The Archived tab only renders when there is something archived. If the
  // last archived thread is restored while that tab is active, the tab would
  // disappear and leave the user staring at a permanently empty list.
  useEffect(() => {
    if (activeFilter === "archived" && archivedInboxCount === 0) {
      setActiveFilter("all");
    }
  }, [activeFilter, archivedInboxCount]);

  const handleActiveTabReselect = useCallback(() => {
    searchInputRef.current?.blur();
    setSearchQuery("");
    startFilterTransition(() => {
      setActiveFilter("all");
    });
    inboxListRef.current?.scrollToOffset({ offset: 0, animated: true });
    void onRefresh();
  }, [onRefresh, startFilterTransition]);

  useTabReselect("chat", handleActiveTabReselect);

  const openRequestsInbox = useCallback(() => {
    void Haptics.selectionAsync().catch(() => null);
    router.push("/chat/requests" as any);
  }, []);

  const openPremiumEntry = useCallback(() => {
    void Haptics.selectionAsync().catch(() => null);
    router.push("/premium" as any);
  }, []);

  const openNewChat = useCallback(() => {
    void Haptics.selectionAsync().catch(() => null);
    router.push("/chat/new" as any);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedMatchIds({});
  }, []);

  const toggleSelection = useCallback((matchId: string) => {
    setSelectedMatchIds((current) => {
      const next = { ...current };
      if (next[matchId]) {
        delete next[matchId];
      } else {
        next[matchId] = true;
      }
      return next;
    });
  }, []);

  const enterSelectionMode = useCallback((matchId: string) => {
    setSelectedMatchIds({ [matchId]: true });
  }, []);

  const selectedMatchIdsList = useMemo(
    () => Object.keys(selectedMatchIds),
    [selectedMatchIds]
  );

  const selectedMatches = useMemo(
    () => matches.filter((item) => !!selectedMatchIds[item.id]),
    [matches, selectedMatchIds]
  );

  const isSelectionMode = selectedMatchIdsList.length > 0;
  const canUnpinSelected = selectedMatches.length > 0 && selectedMatches.every((item) => !!pinnedMatchIds[item.id]);

  const applyBulkAction = useCallback(
    async (action: "pin" | "unpin" | "archive" | "delete") => {
      if (!authUserId || selectedMatchIdsList.length === 0) return;

      const matchIds = [...selectedMatchIdsList];

      if (action === "pin") {
        matchIds.forEach((matchId) => pinMatch(authUserId, matchId));
      } else if (action === "unpin") {
        matchIds.forEach((matchId) => unpinMatch(authUserId, matchId));
      } else if (action === "archive") {
        matchIds.forEach((matchId) => archiveMatch(authUserId, matchId));
      } else if (action === "delete") {
        matchIds.forEach((matchId) => deleteMatch(authUserId, matchId));
      }

      try {
        await updateChatInboxPreferences(action, matchIds);
        clearSelection();
        await loadInbox(false);
        void refreshUnread(authUserId, "chat_inbox_bulk_action");
      } catch (err: any) {
        console.log("CHAT INBOX ACTION ERROR:", err?.response?.data || err?.message || err);
        await loadInbox(false);
      }
    },
    [
      archiveMatch,
      authUserId,
      clearSelection,
      deleteMatch,
      loadInbox,
      pinMatch,
      refreshUnread,
      selectedMatchIdsList,
      unpinMatch,
    ]
  );

  const confirmDeleteSelected = useCallback(() => {
    if (selectedMatchIdsList.length === 0) return;

    const label = selectedMatchIdsList.length === 1 ? "this chat" : `${selectedMatchIdsList.length} chats`;
    Alert.alert(
      "Delete chats?",
      `This will hide ${label} from your inbox on this device and account.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void applyBulkAction("delete");
          },
        },
      ]
    );
  }, [applyBulkAction, selectedMatchIdsList.length]);

  const handleSelectionPin = useCallback(() => {
    void applyBulkAction(canUnpinSelected ? "unpin" : "pin");
  }, [applyBulkAction, canUnpinSelected]);

  const handleSelectionArchive = useCallback(() => {
    void applyBulkAction("archive");
  }, [applyBulkAction]);

  const selectionHeader = useMemo(
    () => (
      <InboxSelectionHeader
        insetTop={insets.top}
        selectedCount={selectedMatchIdsList.length}
        onClearSelection={clearSelection}
        onPin={handleSelectionPin}
        onArchive={handleSelectionArchive}
        onDelete={confirmDeleteSelected}
        canUnpin={canUnpinSelected}
      />
    ),
    [
      canUnpinSelected,
      clearSelection,
      confirmDeleteSelected,
      handleSelectionArchive,
      handleSelectionPin,
      insets.top,
      selectedMatchIdsList.length,
    ]
  );

  useEffect(() => {
    if (!isSelectionMode) {
      return undefined;
    }

    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      clearSelection();
      return true;
    });

    return () => subscription.remove();
  }, [clearSelection, isSelectionMode]);

  const headerElement = useMemo(
    () => (
      isSelectionMode ? (
        selectionHeader
      ) : (
        <InboxHeader
          insetTop={insets.top}
          isPremium={isPremium}
          onOpenPremium={openPremiumEntry}
          activeFilter={activeFilter}
          setActiveFilter={handleFilterChange}
          unreadFilterCount={unreadFilterCount}
          pendingRequestCount={pendingRequestCount}
          archivedInboxCount={archivedInboxCount}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          searchInputRef={searchInputRef}
          focusSearch={focusSearch}
          storyRail={storyRail}
          onOpenStoryCard={onPressStoryCard}
          onOpenFeed={onOpenFeed}
        />
      )
    ),
    [
      activeFilter,
      archivedInboxCount,
      focusSearch,
      handleFilterChange,
      insets.top,
      isPremium,
      isSelectionMode,
      onOpenFeed,
      onPressStoryCard,
      openPremiumEntry,
      pendingRequestCount,
      searchQuery,
      selectionHeader,
      storyRail,
      unreadFilterCount,
    ]
  );

  const openMatchThread = useCallback((item: ChatMatch) => {
    void Haptics.selectionAsync().catch(() => null);

    if (authUserId) {
      clearManualUnread(authUserId, item.id);
    }

    if (getEffectiveUnreadCount(item) > 0) {
      clearUnread(item.id);
      markConversationRead(item.id);
      setMatches((current) =>
        current.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                unread_count: 0,
              }
            : entry
        )
      );
    }

    router.push({
      pathname: `/chat-thread/${encodeURIComponent(String(item.id || ""))}` as any,
      params: {
        name: item.other_user_profile?.full_name || "",
        campus: item.other_user_profile?.campus || "",
        photo: item.other_user_profile?.primary_photo || "",
      },
    });
  }, [authUserId, clearManualUnread, clearUnread, getEffectiveUnreadCount, markConversationRead]);

  const renderMatch = useCallback(({ item }: { item: ChatMatch }) => {
    const otherUserName = item.other_user_profile?.full_name || "Unknown";
    const otherUserPhoto = item.other_user_profile?.primary_photo || null;
    const isActiveNow = !!item.other_user_profile?.is_online;
    const unreadCount = getEffectiveUnreadCount(item);
    const isMuted = !!mutedMatchIds[item.id];
    const isArchived = !!archivedMatchIds[item.id];
    const isSelected = !!selectedMatchIds[item.id];
    const isLatestOutgoing =
      !!item.last_message_sender_id &&
      !!me?.id &&
      String(item.last_message_sender_id) === String(me.id);

    const handlePress = isSelectionMode
      ? () => toggleSelection(item.id)
      : () => openMatchThread(item);

    return (
      <Pressable
        onPress={handlePress}
        onLongPress={() => {
          void Haptics.selectionAsync().catch(() => null);
          if (isSelectionMode) {
            toggleSelection(item.id);
            return;
          }

          enterSelectionMode(item.id);
        }}
        delayLongPress={160}
        style={({ pressed }) => [
          styles.matchItem,
          unreadCount > 0 && styles.matchItemUnread,
          isArchived && styles.matchItemArchived,
          isSelected && styles.matchItemSelected,
          pressed && styles.matchItemPressed,
        ]}
        accessibilityLabel={isSelectionMode ? `Select chat with ${otherUserName}` : `Open chat with ${otherUserName}`}
        accessibilityState={{ selected: isSelected }}
      >
        <View
          style={[
            styles.matchItemInner,
            unreadCount > 0 && styles.matchItemInnerUnread,
          ]}
        >
          {unreadCount > 0 ? <View style={styles.rowAccent} /> : null}
          <View
            style={[
              styles.avatarContainer,
              unreadCount > 0 && styles.avatarContainerUnread,
              isActiveNow && styles.avatarContainerOnline,
            ]}
          >
            <ChatAvatar
              uri={otherUserPhoto}
              name={otherUserName}
              size={52}
              imageStyle={styles.avatar}
              logKey={`match:${item.id}`}
            />
            {isActiveNow ? <View style={styles.onlineDot} /> : null}
          </View>

          <View style={styles.matchInfo}>
            <View style={styles.matchTopRow}>
              <View style={styles.chatNameBadgeRow}>
                <Text style={styles.matchName}>{otherUserName}</Text>
                {item.other_user_profile?.is_verified && <VerifiedBadge variant="campus" size={13} />}
                {item.other_user_profile?.is_premium && <VerifiedBadge variant="premium" size={13} />}
              </View>
              <View style={styles.matchTopMeta}>
                <Text style={styles.timestamp}>{formatTime(item.last_message_time, item.created_at)}</Text>
                {unreadCount > 0 ? <View style={styles.unreadDot} /> : null}
                {item.inbox_is_pinned ? (
                  <MaterialCommunityIcons
                    name="pin"
                    size={14}
                    color="#94A3B8"
                    style={styles.pinIcon}
                  />
                ) : null}
              </View>
            </View>
            <View style={styles.previewRow}>
              {isLatestOutgoing ? (
                <View style={styles.previewTickInline}>
                  <OutgoingStatusIcon status={item.last_message_status} />
                </View>
              ) : null}
              <Text
                style={[styles.lastMessage, unreadCount > 0 && styles.lastMessageUnread]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {getMessagePreview(item)}
              </Text>
            </View>
            {isMuted || isArchived ? (
              <View style={styles.matchStatusRow}>
                {isMuted ? (
                  <View style={styles.matchStateChip}>
                    <MaterialIcons name="notifications-off" size={11} color="#7B61FF" />
                    <Text style={styles.matchStateChipText}>Muted</Text>
                  </View>
                ) : null}
                {isArchived ? (
                  <View style={styles.matchStateChip}>
                    <MaterialIcons name="archive" size={11} color="#7B61FF" />
                    <Text style={styles.matchStateChipText}>Archived</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>

          {isSelected ? (
            <View style={styles.selectionCheckBubble}>
              <MaterialIcons name="check" size={14} color="#FFFFFF" />
            </View>
          ) : null}

        </View>
      </Pressable>
    );
  }, [
    archivedMatchIds,
    enterSelectionMode,
    formatTime,
    getEffectiveUnreadCount,
    getMessagePreview,
    me?.id,
    mutedMatchIds,
    openMatchThread,
    isSelectionMode,
    selectedMatchIds,
    toggleSelection,
  ]);

  const renderRequestItem = useCallback(({ item }: { item: MessageRequest }) => {
    const name = item.sender_name || "Unknown";
    const requestPreview = item.story_context
      ? `Status reply: ${item.content || "Sent a reply to your status"}`
      : item.content || "Incoming message request";

    return (
      <Pressable
        onPress={openRequestsInbox}
        style={({ pressed }) => [
          styles.requestUnreadItem,
          pressed && styles.matchItemPressed,
        ]}
        accessibilityLabel={`Open message request from ${name}`}
      >
        <View style={styles.matchItemInner}>
          <View style={[styles.rowAccent, styles.rowAccentRequest]} />
          <View style={[styles.requestUnreadAvatarWrap, styles.requestUnreadAvatarWrapPriority]}>
            <ChatAvatar
              uri={item.sender_primary_photo}
              name={name}
              size={52}
              imageStyle={styles.avatar}
              logKey={`request:${item.id}`}
            />
          </View>
          <View style={styles.requestUnreadInfo}>
            <View style={styles.requestUnreadTopRow}>
              <Text style={styles.requestUnreadName}>{name}</Text>
              <View style={styles.requestUnreadTag}>
                <Text style={styles.requestUnreadTagText}>Message request</Text>
              </View>
            </View>
            <Text style={styles.requestUnreadMessage} numberOfLines={1} ellipsizeMode="tail">
              {requestPreview}
            </Text>
          </View>

          <View style={styles.requestUnreadMeta}>
            <Text style={styles.requestUnreadTime}>
              {formatTime(item.created_at, item.created_at)}
            </Text>
            <View style={styles.requestUnreadPill}>
              <Text style={styles.requestUnreadPillText}>Review</Text>
            </View>
          </View>
        </View>
      </Pressable>
    );
  }, [
    formatTime,
    openRequestsInbox,
  ]);

  const renderInboxItem = useCallback(({ item }: { item: InboxListItem }) => {
    if (item.type === "request") {
      return renderRequestItem({ item: item.request });
    }

    return renderMatch({ item: item.match });
  }, [renderMatch, renderRequestItem]);

  const inboxKeyExtractor = useCallback(
    (item: InboxListItem) =>
      item.type === "request" ? `request-${item.request.id}` : `match-${item.match.id}`,
    []
  );

  if (loading) {
    return (
      <View style={styles.screenRoot}>
        <LinearGradient
          colors={[DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={[styles.loadingContainer, { zIndex: 1 }]}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.screenRoot}>
        <LinearGradient
          colors={[DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={[styles.errorContainer, { zIndex: 1 }]}>
          <MaterialIcons name="error-outline" size={48} color={COLORS.primary} />
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.retryButton} onPress={() => loadInbox(true)}>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screenRoot}>
      <LinearGradient
        colors={[DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFillObject}
      />
      <View style={[styles.container, { zIndex: 1 }]}>
      <FlatList
        ref={inboxListRef}
        style={styles.inboxList}
        data={visibleInboxItems}
        extraData={[deferredActiveFilter, pinnedMatchIds]}
        renderItem={renderInboxItem}
        keyExtractor={inboxKeyExtractor}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={8}
        updateCellsBatchingPeriod={50}
        removeClippedSubviews
        scrollEventThrottle={16}
        contentContainerStyle={styles.chatListContent}
        ListHeaderComponent={headerElement}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <MaterialIcons name="chat-bubble-outline" size={64} color={COLORS.border} />
            <Text style={styles.emptyTitle}>
              {searchQuery
                ? "No chats found"
                : deferredActiveFilter === "requests"
                  ? "No message requests"
                  : "No campus chats yet"}
            </Text>
            <Text style={styles.emptyText}>
              {searchQuery
                ? "Try a different name, campus, or message keyword."
                : deferredActiveFilter === "archived"
                  ? "Archived chats will show up here when you archive a conversation from its chat menu."
                : deferredActiveFilter === "requests"
                  ? "Message requests from people you have not matched with will appear here."
                : deferredActiveFilter === "unread"
                  ? "No unread chats right now."
                : "Matches and campus conversations will show up here. Start with Discovery or post a story to get noticed."}
            </Text>
            {!searchQuery ? (
              <View style={styles.emptyActions}>
                <Pressable style={styles.emptyActionButton} onPress={() => router.push("/(tabs)/explore" as any)}>
                  <MaterialIcons name="travel-explore" size={16} color="#FFFFFF" />
                  <Text style={styles.emptyActionText}>Discover</Text>
                </Pressable>
                <Pressable style={[styles.emptyActionButton, styles.secondaryEmptyAction]} onPress={() => router.push("/stories/create" as any)}>
                  <MaterialIcons name="add-circle" size={16} color={COLORS.primary} />
                  <Text style={styles.secondaryEmptyActionText}>Add Story</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        }
      />
      <Animated.View
        style={[
          styles.newChatFabWrap,
          {
            bottom: insets.bottom + TAB_BAR_HEIGHT + FAB_TAB_BAR_GAP,
            transform: [{ scale: fabScale }],
          },
        ]}
      >
        <Pressable
          onPress={openNewChat}
          onPressIn={handleFabPressIn}
          onPressOut={handleFabPressOut}
          android_ripple={{ color: "rgba(255,255,255,0.24)", borderless: false }}
          style={styles.newChatFabPressable}
        >
          <SolidSurface intensity={40} tint="light" style={styles.newChatFabBlur}>
            <LinearGradient
              colors={[AppPalette.brand.primaryDark, AppPalette.brand.primary]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.newChatFabGradient}
            >
              <MaterialIcons name="chat-bubble" size={24} color="#FFFFFF" />
            </LinearGradient>
          </SolidSurface>
        </Pressable>
      </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: "transparent",
    position: "relative",
  },
  container: {
    flex: 1,
    backgroundColor: "transparent",
  },
  inboxList: {
    backgroundColor: "transparent",
  },
  heroHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 10,
    backgroundColor: SCREEN_TINT_CHAT,
  },
  selectionHeader: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    alignItems: "stretch",
    backgroundColor: SCREEN_TINT_CHAT,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(0,0,0,0.06)",
  },
  selectionHeaderTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  selectionCloseButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: AppPalette.background.tintBlue,
    borderWidth: 1,
    borderColor: "rgba(109, 93, 246, 0.12)",
  },
  selectionCloseButtonPressed: {
    transform: [{ scale: 0.97 }],
  },
  selectionHeaderTextWrap: {
    flex: 1,
  },
  selectionHeaderTitle: {
    fontSize: 24,
    fontWeight: "800",
    color: "#1E293B",
  },
  selectionHeaderSubtitle: {
    marginTop: 2,
    color: COLORS.lightText,
    fontSize: 12,
    lineHeight: 17,
  },
  selectionActionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
  },
  selectionActionButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 16,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: AppPalette.background.tintPurple,
    borderWidth: 1,
    borderColor: "rgba(109, 93, 246, 0.14)",
  },
  selectionActionButtonPressed: {
    transform: [{ scale: 0.985 }],
  },
  selectionDeleteButton: {
    borderColor: "rgba(248,180,180,0.95)",
    backgroundColor: "rgba(255,243,243,0.94)",
  },
  selectionActionButtonText: {
    color: "#4C1D95",
    fontSize: 13,
    fontWeight: "800",
  },
  selectionDeleteButtonText: {
    color: "#D92D20",
  },
  heroHeaderTextWrap: {
    width: "100%",
  },
  headerEyebrow: {
    color: "#8B5CF6",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    marginBottom: 4,
  },
  headerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  headerTitle: {
    flex: 1,
    fontFamily: AppFonts.heading,
    fontSize: 24,
    letterSpacing: -0.4,
    color: AppPalette.text.primary,
  },
  headerInlineActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerSubtitle: {
    marginTop: 4,
    color: COLORS.lightText,
    fontSize: 13,
    lineHeight: 19,
    maxWidth: 280,
  },
  goUnlimitedBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    backgroundColor: AppPalette.brand.primary,
    paddingHorizontal: 13,
    paddingVertical: 8,
    shadowColor: AppPalette.brand.primary,
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  goUnlimitedBtnPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
  goUnlimitedBtnText: {
    fontFamily: AppFonts.bodySemiBold,
    color: "#FFFFFF",
    fontSize: 11,
    letterSpacing: 0.1,
  },
  headerRoundButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E4DCF5",
  },
  headerRoundButtonActive: {
    backgroundColor: AppPalette.brand.primary,
    borderColor: AppPalette.brand.primary,
  },
  inboxTabsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 18,
    paddingHorizontal: 16,
    backgroundColor: SCREEN_TINT_CHAT,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(0,0,0,0.05)",
  },
  inboxTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingBottom: 9,
    paddingTop: 2,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  inboxTabActive: {
    borderBottomColor: AppPalette.brand.primary,
  },
  inboxTabText: {
    fontFamily: AppFonts.bodyMedium,
    fontSize: 13,
    color: AppPalette.text.secondary,
  },
  inboxTabTextActive: {
    fontFamily: AppFonts.bodySemiBold,
    color: AppPalette.brand.primary,
  },
  inboxTabBadge: {
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    backgroundColor: "#F45F7A",
    alignItems: "center",
    justifyContent: "center",
  },
  inboxTabBadgeSoft: {
    backgroundColor: "#EDE7FF",
  },
  inboxTabBadgeText: {
    fontFamily: AppFonts.bodySemiBold,
    fontSize: 9,
    lineHeight: 12,
    color: "#FFFFFF",
  },
  inboxTabBadgeTextSoft: {
    color: AppPalette.brand.primary,
  },
  storySummaryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 4,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "#E9E1F5",
  },
  storySummaryRowPressed: {
    opacity: 0.85,
  },
  storySummaryAvatars: {
    flexDirection: "row",
    alignItems: "center",
  },
  storySummaryAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EFEAFD",
  },
  storySummaryAvatarStacked: {
    marginLeft: -10,
  },
  storySummaryAddAvatar: {
    borderColor: "#DCD2F2",
    borderStyle: "dashed",
    backgroundColor: "#F7F4FF",
  },
  storySummaryAvatarImage: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  storySummaryInitials: {
    fontFamily: AppFonts.bodySemiBold,
    fontSize: 10,
    color: AppPalette.brand.primary,
  },
  storySummaryLabel: {
    flex: 1,
    fontFamily: AppFonts.bodyMedium,
    fontSize: 12,
    color: "#5B4C6E",
  },
  storiesCollapseTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  newChatHeaderIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#DDD6FE",
    backgroundColor: "#F5F3FF",
    shadowColor: "#8B5CF6",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 2,
  },
  headerCompactIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    position: "relative",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 2,
  },
  headerPremiumIcon: {
    backgroundColor: AppPalette.background.surfaceSolid,
    borderColor: AppPalette.neutral.borderSubtle,
    shadowColor: AppPalette.brand.accentPurple,
  },
  headerRequestsIcon: {
    backgroundColor: AppPalette.background.surfaceSoft,
    borderColor: AppPalette.neutral.borderSubtle,
    shadowColor: "#BFC8E6",
  },
  headerCompactIconPressed: {
    transform: [{ scale: 0.96 }],
    opacity: 0.94,
  },
  headerRequestsBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: AppPalette.state.danger,
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  headerRequestsBadgeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "800",
  },
  storyCreateButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.primary,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 9,
    shadowColor: AppPalette.brand.primarySoft,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 14,
    elevation: 2,
  },
  headerActionsCol: {
    gap: 8,
    alignItems: "flex-end",
  },
  newChatButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#253A88",
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
    shadowColor: "#4A62C9",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 2,
  },
  newChatButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  storyCreateText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  pulseRow: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  pulseCard: {
    flex: 1,
    backgroundColor: AppPalette.background.tintBlue,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(109, 93, 246, 0.1)",
    paddingHorizontal: 12,
    paddingVertical: 14,
  },
  pulseCardWarm: {
    backgroundColor: COLORS.panel,
    borderColor: COLORS.panelBorder,
  },
  pulseValue: {
    color: COLORS.text,
    fontSize: 22,
    fontWeight: "700",
  },
  pulseLabel: {
    color: COLORS.lightText,
    fontSize: 12,
    marginTop: 4,
  },
  filterRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: 10,
    zIndex: 1,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 12,
    paddingVertical: 7,
    minHeight: 36,
    justifyContent: "center",
  },
  filterChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  filterChipText: {
    color: COLORS.lightText,
    fontSize: 12,
    fontWeight: "700",
  },
  filterChipTextActive: {
    color: "#FFFFFF",
  },
  searchWrap: {
    marginHorizontal: 16,
    marginBottom: 14,
    paddingHorizontal: 12,
    minHeight: 46,
    borderWidth: 1,
    borderColor: "rgba(109, 93, 246, 0.1)",
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: AppPalette.background.tintBlue,
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 14,
  },
  storiesSectionHeader: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  storiesSectionTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "700",
  },
  storiesSectionAction: {
    color: COLORS.accentBlue,
    fontSize: 13,
    fontWeight: "700",
  },
  storiesRail: {
    paddingHorizontal: 12,
    paddingBottom: 8,
    gap: 12,
  },
  storyCard: {
    width: 72,
    alignItems: "center",
  },
  storyCardAddState: {
    width: 76,
  },
  storyRing: {
    width: 70,
    height: 70,
    borderRadius: 35,
    padding: 3,
    marginBottom: 6,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2.5,
    backgroundColor: "rgba(255,255,255,0.7)",
    position: "relative",
  },
  storyRingNone: {
    borderWidth: 0,
    padding: 4,
    backgroundColor: "rgba(255,255,255,0.78)",
    shadowColor: "#D99FC3",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 2,
  },
  storyRingSeen: {
    borderColor: "#C4CAD0",
  },
  storyRingMine: {
    borderColor: "rgba(255,126,182,0.88)",
    shadowColor: "#FF7AB7",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 4,
  },
  storyRingUnseen: {
    borderColor: COLORS.primary,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 6,
    elevation: 4,
  },
  storyAvatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
  },
  storyAddBadge: {
    position: "absolute",
    right: 1,
    bottom: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: COLORS.primary,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.18,
    shadowRadius: 3,
    elevation: 3,
  },
  storyAddBadgeIdle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    right: 0,
    bottom: 2,
    shadowColor: AppPalette.brand.primary,
    shadowOpacity: 0.24,
    shadowRadius: 5,
    elevation: 4,
  },
  chatListContent: {
    paddingTop: 4,
    paddingBottom: 108,
    backgroundColor: "transparent",
  },
  newChatFabWrap: {
    position: "absolute",
    right: 18,
    bottom: 24,
    zIndex: 20,
    shadowColor: AppPalette.brand.primary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 6,
  },
  newChatFabPressable: {
    width: 60,
    height: 60,
    borderRadius: 30,
    overflow: "hidden",
  },
  newChatFabBlur: {
    flex: 1,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    backgroundColor: "rgba(255,255,255,0.32)",
  },
  newChatFabGradient: {
    flex: 1,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  storyInitials: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 18,
  },
  storyLabel: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: "700",
    width: "100%",
    textAlign: "center",
  },
  storyHint: {
    color: COLORS.lightText,
    fontSize: 10,
    fontWeight: "600",
    marginTop: 2,
    width: "100%",
    textAlign: "center",
  },
  noStoriesCard: {
    width: 220,
    borderWidth: 1,
    borderColor: "rgba(109, 93, 246, 0.1)",
    borderRadius: 12,
    padding: 14,
    justifyContent: "center",
    backgroundColor: AppPalette.background.tintBlue,
  },
  noStoriesTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 4,
  },
  noStoriesText: {
    color: COLORS.lightText,
    fontSize: 12,
    lineHeight: 18,
  },
  inboxSectionHeader: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    flexDirection: "row",
    justifyContent: "flex-start",
    alignItems: "center",
  },
  inboxSectionTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "700",
  },
  requestListWrap: {
    paddingHorizontal: 16,
    gap: 8,
    marginBottom: 10,
  },
  requestCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(109, 93, 246, 0.1)",
    backgroundColor: AppPalette.background.tintBlue,
    padding: 10,
  },
  requestCardMuted: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(109, 93, 246, 0.1)",
    backgroundColor: AppPalette.background.tintBlue,
    padding: 10,
  },
  requestTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  requestName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  requestTag: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: "700",
  },
  requestTagMuted: {
    color: COLORS.lightText,
    fontSize: 11,
    fontWeight: "700",
  },
  requestPreview: {
    color: COLORS.lightText,
    fontSize: 12,
    lineHeight: 18,
  },
  requestButtonsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
  },
  requestRejectButton: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: AppPalette.background.surfaceSolid,
    alignItems: "center",
    paddingVertical: 8,
  },
  requestApproveButton: {
    flex: 1,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    paddingVertical: 8,
  },
  requestRejectText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "700",
  },
  requestApproveText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  requestButtonDisabled: {
    opacity: 0.7,
  },
  requestsEmptyCard: {
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(109, 93, 246, 0.1)",
    backgroundColor: AppPalette.background.tintBlue,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  requestsEmptyText: {
    color: COLORS.lightText,
    fontSize: 12,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  errorContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  errorText: {
    color: COLORS.text,
    fontSize: 16,
    marginTop: 12,
    marginBottom: 16,
  },
  retryButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  retryText: {
    color: COLORS.background,
    fontWeight: "600",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  legacyHeaderTitle: {
    fontSize: 28,
    fontWeight: "700",
    color: COLORS.text,
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 80,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: COLORS.text,
    marginTop: 16,
  },
  emptyText: {
    fontSize: 14,
    color: COLORS.lightText,
    marginTop: 8,
    textAlign: "center",
    paddingHorizontal: 24,
  },
  emptyActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 16,
  },
  emptyActionButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
  },
  emptyActionText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  secondaryEmptyAction: {
    backgroundColor: AppPalette.brand.primarySoft,
  },
  secondaryEmptyActionText: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: "700",
  },
  matchItem: {
    marginHorizontal: 16,
    position: "relative",
    backgroundColor: "transparent",
  },
  matchItemSelected: {
    backgroundColor: "rgba(139,92,246,0.08)",
  },
  matchItemInner: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
    backgroundColor: "transparent",
  },
  matchItemInnerUnread: {
    backgroundColor: "#FFFFFF",
  },
  matchItemUnread: {
    backgroundColor: "rgba(109,93,246,0.045)",
  },
  matchItemArchived: {
    opacity: 0.92,
  },
  matchItemPressed: {
    backgroundColor: "rgba(109,93,246,0.04)",
    transform: [{ scale: 0.992 }],
  },
  selectionCheckBubble: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.primary,
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  rowAccent: {
    position: "absolute",
    left: 0,
    top: 15,
    bottom: 15,
    width: 3,
    borderRadius: 999,
    backgroundColor: COLORS.primary,
  },
  rowAccentRequest: {
    backgroundColor: "rgba(109,93,246,0.58)",
  },
  avatarContainer: {
    position: "relative",
    marginRight: 12,
    borderRadius: 999,
  },
  avatarContainerUnread: {
    padding: 2,
    backgroundColor: "rgba(109,93,246,0.12)",
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 2,
  },
  avatarContainerOnline: {
    padding: 1.5,
    backgroundColor: "rgba(76,175,80,0.14)",
  },
  avatarBase: {
    overflow: "hidden",
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
  },
  avatarPlaceholder: {
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
  },
  initials: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 18,
  },
  onlineDot: {
    width: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: COLORS.online,
    borderWidth: 2.5,
    borderColor: "#FFFFFF",
    position: "absolute",
    bottom: 0,
    right: 0,
  },
  matchInfo: {
    flex: 1,
  },
  matchTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 4,
  },
  matchTopMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginLeft: 8,
    flexShrink: 0,
  },
  pinIcon: {
    marginLeft: 2,
    opacity: 0.92,
  },
  chatNameBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
  },
  matchName: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text,
  },
  lastMessage: {
    fontSize: 13,
    color: COLORS.lightText,
    flex: 1,
  },
  lastMessageUnread: {
    color: COLORS.text,
    fontWeight: "700",
  },
  previewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 18,
  },
  matchPresenceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 5,
    minHeight: 16,
  },
  matchPresenceDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  matchPresenceDotOnline: {
    backgroundColor: COLORS.online,
    shadowColor: COLORS.online,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.28,
    shadowRadius: 4,
  },
  matchPresenceDotOffline: {
    backgroundColor: "rgba(156,163,175,0.46)",
  },
  matchPresenceText: {
    flex: 1,
    fontSize: 11.5,
    color: COLORS.muted,
    fontWeight: "600",
  },
  matchPresenceTextOnline: {
    color: "#2E8B57",
  },
  previewTickInline: {
    width: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  matchStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 4,
  },
  matchStateChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(109,93,246,0.08)",
    borderWidth: 1,
    borderColor: "rgba(109,93,246,0.14)",
  },
  matchStateChipText: {
    color: COLORS.primary,
    fontSize: 10,
    fontWeight: "700",
  },
  timestamp: {
    fontSize: 10.5,
    color: COLORS.muted,
    fontWeight: "600",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: AppPalette.background.surfaceSoft,
    overflow: "hidden",
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: "#8B5CF6",
  },
  requestUnreadItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginHorizontal: 16,
    position: "relative",
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
    backgroundColor: "transparent",
  },
  requestUnreadAvatarWrap: {
    marginRight: 12,
    borderRadius: 999,
  },
  requestUnreadAvatarWrapPriority: {
    padding: 2,
    backgroundColor: "rgba(109,93,246,0.1)",
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 2,
  },
  requestUnreadInfo: {
    flex: 1,
  },
  requestUnreadTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 3,
  },
  requestUnreadName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
    flexShrink: 1,
  },
  requestUnreadTag: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: "rgba(109,93,246,0.07)",
    borderWidth: 1,
    borderColor: "rgba(109,93,246,0.14)",
  },
  requestUnreadTagText: {
    color: COLORS.requestPurple,
    fontSize: 10,
    fontWeight: "700",
  },
  requestUnreadMessage: {
    color: COLORS.lightText,
    fontSize: 12.5,
    lineHeight: 17,
  },
  requestUnreadMeta: {
    alignItems: "flex-end",
    justifyContent: "flex-start",
    alignSelf: "flex-start",
    marginLeft: 12,
    minWidth: 68,
    paddingTop: 2,
    gap: 8,
  },
  requestUnreadTime: {
    fontSize: 10.5,
    color: COLORS.muted,
    fontWeight: "600",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: AppPalette.background.surfaceSoft,
    overflow: "hidden",
  },
  requestUnreadPill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: "rgba(109,93,246,0.08)",
    borderWidth: 1,
    borderColor: "rgba(109,93,246,0.14)",
  },
  requestUnreadPillText: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: "800",
  },
});
