import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { router } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";
import { MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppAvatar } from "@/components/ui/app-avatar";
import { StoryReplyPreview } from "@/components/chat/story-reply-preview";
import {
  getMyMessageRequests,
  approveMessageRequest,
  rejectMessageRequest,
  MessageRequest,
} from "../../src/api/chat";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { AppPalette, THEME_BG } from "@/constants/palette";
import { useChatUnreadStore } from "@/src/chat/chat-unread-store";
import { useAuthStore } from "@/src/api/store/authStore";
import { goBackOrFallback } from "@/src/navigation/go-back";

const COLORS = {
  text: AppPalette.text.primary,
  lightText: AppPalette.text.secondary,
  border: "rgba(79, 70, 229, 0.12)",
  card: AppPalette.background.surfaceSolid,
  primary: AppPalette.brand.primary,
  muted: "#EEF5FF",
};

type RequestRow =
  | { type: "incoming"; data: MessageRequest }
  | { type: "sent"; data: MessageRequest };

export default function MessageRequestsScreen() {
  const insets = useSafeAreaInsets();
  const authUserId = useAuthStore((state) => state.authUserId);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [incoming, setIncoming] = useState<MessageRequest[]>([]);
  const [sent, setSent] = useState<MessageRequest[]>([]);
  const [actingId, setActingId] = useState<string | null>(null);
  const refreshUnread = useChatUnreadStore((state) => state.refreshUnread);

  const loadRequests = useCallback(async (showLoader: boolean = true) => {
    try {
      if (showLoader) setLoading(true);
      const response = await getMyMessageRequests();
      const inbox = (response.inbox || []).filter((entry) => entry.status === "pending");
      setIncoming(inbox);
      setSent(response.sent || []);
      await refreshUnread(authUserId, "requests_screen_load");
    } catch (err: any) {
      console.log("REQUESTS LOAD ERROR:", err?.response?.data || err.message);
    } finally {
      if (showLoader) setLoading(false);
    }
  }, [authUserId, refreshUnread]);

  useEffect(() => {
    loadRequests(true);
  }, [loadRequests]);

  useFocusEffect(
    useCallback(() => {
      if (!authUserId) return undefined;
      void loadRequests(false);
      return undefined;
    }, [authUserId, loadRequests])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadRequests(false);
    setRefreshing(false);
  };

  const handleApprove = async (id: string) => {
    try {
      setActingId(id);
      const response = await approveMessageRequest(id);
      await loadRequests(false);
      if (response.match_id) {
        router.replace(`/chat-thread/${encodeURIComponent(String(response.match_id))}` as any);
      }
    } catch (err: any) {
      console.log("REQUEST APPROVE ERROR:", err?.response?.data || err.message);
    } finally {
      setActingId(null);
    }
  };

  const handleReject = async (id: string) => {
    try {
      setActingId(id);
      await rejectMessageRequest(id);
      await loadRequests(false);
    } catch (err: any) {
      console.log("REQUEST REJECT ERROR:", err?.response?.data || err.message);
    } finally {
      setActingId(null);
    }
  };

  const rows: RequestRow[] = [
    ...incoming.map((data) => ({ type: "incoming", data }) as const),
    ...sent.map((data) => ({ type: "sent", data }) as const),
  ];

  const renderItem = ({ item }: { item: RequestRow }) => {
    const isIncoming = item.type === "incoming";
    const request = item.data;
    const name = isIncoming
      ? request.sender_name || "Unknown"
      : request.recipient_name || "Unknown";
    const avatar = isIncoming
      ? request.sender_primary_photo
      : request.recipient_primary_photo;
    const canOpenStoryContext = (() => {
      const expiresAt = request.story_context?.expires_at;
      if (!expiresAt) return false;
      const expiresAtMs = new Date(expiresAt).getTime();
      return Number.isFinite(expiresAtMs) && expiresAtMs > Date.now();
    })();

    return (
      <View style={styles.card}>
        <View style={styles.rowTop}>
          <View style={styles.nameWrap}>
            <AppAvatar
              uri={avatar}
              name={name}
              size={48}
              imageStyle={styles.avatar}
              fallbackStyle={styles.avatarFallback}
              initialsStyle={styles.avatarInitial}
              logKey={`message-request:${request.id}`}
            />
            <View>
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.tag}>{isIncoming ? "Incoming request" : "Sent request"}</Text>
            </View>
          </View>
        </View>

        <Text style={styles.preview} numberOfLines={3}>
          {request.content || "Message request"}
        </Text>

        {request.story_context ? (
          <Pressable
            style={[
              styles.storyPreviewWrap,
              !canOpenStoryContext && styles.storyPreviewWrapDisabled,
            ]}
            onPress={() => {
              if (!canOpenStoryContext || !request.story_context) return;
              router.push({
                pathname: "/stories/[storyId]" as any,
                params: {
                  storyId: request.story_context.story_id,
                  statusOwnerId: request.story_context.author_id,
                },
              });
            }}
            disabled={!canOpenStoryContext}
          >
            <StoryReplyPreview story={request.story_context} tone="card" />
          </Pressable>
        ) : null}

        {isIncoming ? (
          <View style={styles.actions}>
            <Pressable
              style={[styles.rejectBtn, actingId === request.id && styles.disabled]}
              disabled={actingId === request.id}
              onPress={() => handleReject(request.id)}
            >
              <Text style={styles.rejectText}>Decline</Text>
            </Pressable>
            <Pressable
              style={[styles.acceptBtn, actingId === request.id && styles.disabled]}
              disabled={actingId === request.id}
              onPress={() => handleApprove(request.id)}
            >
              <Text style={styles.acceptText}>Accept</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.pendingPill}>
            <Text style={styles.pendingText}>Pending approval</Text>
          </View>
        )}
      </View>
    );
  };

  if (loading) {
    return (
      <AuroraBackground variant="romantic">
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      </AuroraBackground>
    );
  }

  return (
    <AuroraBackground variant="romantic">
      <View style={styles.container}>
        <View style={[styles.header, { marginTop: Math.max(insets.top + 8, 12) }]}>
          <Pressable
            onPress={() =>
              goBackOrFallback({
                signedInFallback: "/(tabs)/chat",
                signedOutFallback: "/login",
              })
            }
            style={styles.backBtn}
            hitSlop={{ top: 14, right: 14, bottom: 14, left: 14 }}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <MaterialIcons name="arrow-back" size={20} color={COLORS.text} />
          </Pressable>
          <Text style={styles.title}>Message Requests</Text>
          <View style={styles.backBtn} />
        </View>

        <FlatList
          data={rows}
          keyExtractor={(item) => `${item.type}-${item.data.id}`}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No pending requests</Text>
              <Text style={styles.emptySub}>Incoming and sent requests will appear here.</Text>
            </View>
          }
        />
      </View>
    </AuroraBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME_BG },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  header: {
    marginHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.62)",
  },
  title: { color: COLORS.text, fontSize: 18, fontWeight: "700" },
  list: { padding: 14, gap: 10, paddingBottom: 28 },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
    padding: 12,
  },
  rowTop: { marginBottom: 8 },
  nameWrap: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 42, height: 42, borderRadius: 21 },
  avatarFallback: { backgroundColor: COLORS.primary, alignItems: "center", justifyContent: "center" },
  avatarInitial: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  name: { color: COLORS.text, fontSize: 14, fontWeight: "700" },
  tag: { color: COLORS.lightText, fontSize: 12 },
  preview: { color: COLORS.lightText, fontSize: 13, lineHeight: 19 },
  storyPreviewWrap: {
    marginTop: 10,
  },
  storyPreviewWrapDisabled: {
    opacity: 0.78,
  },
  actions: { flexDirection: "row", gap: 8, marginTop: 10 },
  rejectBtn: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: "rgba(255,255,255,0.8)",
    alignItems: "center",
    paddingVertical: 9,
  },
  acceptBtn: {
    flex: 1,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    paddingVertical: 9,
  },
  rejectText: { color: COLORS.text, fontSize: 12, fontWeight: "700" },
  acceptText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  pendingPill: {
    marginTop: 10,
    borderRadius: 999,
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: COLORS.muted,
  },
  pendingText: { color: "#2757C8", fontSize: 11, fontWeight: "700" },
  empty: {
    marginTop: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
    padding: 14,
    alignItems: "center",
  },
  emptyTitle: { color: COLORS.text, fontSize: 15, fontWeight: "700" },
  emptySub: { marginTop: 4, color: COLORS.lightText, fontSize: 12, textAlign: "center" },
  disabled: { opacity: 0.7 },
});
