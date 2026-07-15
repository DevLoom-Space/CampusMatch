import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppAvatar } from "@/components/ui/app-avatar";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { AppPalette, THEME_BG } from "@/constants/palette";
import {
  EligibleChatConnection,
  getEligibleChatConnections,
  startOrOpenConversation,
} from "@/src/api/chat";
import { goBackOrFallback } from "@/src/navigation/go-back";

const COLORS = {
  text: AppPalette.text.primary,
  lightText: AppPalette.text.secondary,
  border: "rgba(79, 70, 229, 0.12)",
  primary: AppPalette.brand.primary,
  surface: AppPalette.background.surfaceSolid,
  panel: "rgba(242, 244, 255, 0.9)",
  panelBorder: "rgba(129, 140, 248, 0.28)",
  online: AppPalette.state.success,
};

export default function StartNewChatScreen() {
  const [connections, setConnections] = useState<EligibleChatConnection[]>([]);
  const [loading, setLoading] = useState(true);
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  const [openingUserId, setOpeningUserId] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const loadConnections = React.useCallback(async (showLoader: boolean = true) => {
    try {
      if (showLoader) setLoading(true);
      const response = await getEligibleChatConnections();
      setConnections(response.results || []);
    } catch (error: any) {
      console.log("ELIGIBLE CONNECTIONS ERROR:", error?.response?.data || error.message);
      setConnections([]);
    } finally {
      if (showLoader) setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadConnections(true);
  }, [loadConnections]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadConnections(false);
    setRefreshing(false);
  };

  const normalizedSearch = search.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!normalizedSearch) return connections;
    return connections.filter((entry) => {
      const name = (entry.full_name || "").toLowerCase();
      const username = (entry.username || "").toLowerCase();
      const campus = (entry.campus || "").toLowerCase();
      return (
        name.includes(normalizedSearch) ||
        username.includes(normalizedSearch) ||
        campus.includes(normalizedSearch)
      );
    });
  }, [connections, normalizedSearch]);

  const handleOpenChat = async (item: EligibleChatConnection) => {
    if (openingUserId) return;
    try {
      setOpeningUserId(item.user_id);
      const response = await startOrOpenConversation(item.user_id);
      router.replace({
        pathname: `/chat-thread/${encodeURIComponent(String(response.match_id || ""))}` as any,
        params: {
          name: item.full_name || "",
          campus: item.campus || "",
          photo: item.primary_photo || "",
        },
      });
    } catch (error: any) {
      console.log("START CHAT ERROR:", error?.response?.data || error.message);
    } finally {
      setOpeningUserId(null);
    }
  };

  const renderConnection = ({ item }: { item: EligibleChatConnection }) => {
    const isOpening = openingUserId === item.user_id;
    const connectionLabel = item.connection_type === "match" ? "Matched" : "Mutual follow";

    return (
      <Pressable
        style={styles.connectionCard}
        onPress={() => handleOpenChat(item)}
        disabled={isOpening}
      >
        <View style={styles.avatarWrap}>
          <AppAvatar
            uri={item.primary_photo}
            name={item.full_name}
            size={56}
            imageStyle={styles.avatar}
            fallbackStyle={styles.avatarPlaceholder}
            initialsStyle={styles.avatarInitial}
            logKey={`new-chat:${item.user_id}`}
          />
          {item.is_online ? <View style={styles.onlineDot} /> : null}
        </View>

        <View style={styles.connectionInfo}>
          <View style={styles.nameRow}>
            <Text style={styles.connectionName} numberOfLines={1}>
              {item.full_name || "Campus User"}
            </Text>
            {item.is_verified ? <VerifiedBadge variant="campus" size={13} /> : null}
            {item.is_premium ? <VerifiedBadge variant="premium" size={13} /> : null}
          </View>
          <Text style={styles.connectionMeta} numberOfLines={1}>
            {item.username || "No username"}
            {item.campus ? ` • ${item.campus}` : ""}
          </Text>
          <View style={styles.connectionTagRow}>
            <Text style={styles.connectionTag}>{connectionLabel}</Text>
            {item.existing_match_id ? (
              <Text style={styles.connectionTagMuted}>Existing chat</Text>
            ) : (
              <Text style={styles.connectionTagMuted}>New conversation</Text>
            )}
          </View>
        </View>

        <View style={styles.openAction}>
          {isOpening ? (
            <ActivityIndicator size="small" color={COLORS.primary} />
          ) : (
            <MaterialIcons name="arrow-forward" size={18} color={COLORS.primary} />
          )}
        </View>
      </Pressable>
    );
  };

  if (loading) {
    return (
      <AuroraBackground variant="romantic">
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      </AuroraBackground>
    );
  }

  return (
    <AuroraBackground variant="romantic">
      <View style={styles.container}>
        <View style={[styles.header, { paddingTop: Math.max(insets.top + 8, 12) }]}>
          <Pressable
            style={styles.headerIcon}
            onPress={() =>
              goBackOrFallback({
                signedInFallback: "/(tabs)/chat",
                signedOutFallback: "/login",
              })
            }
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <MaterialIcons name="arrow-back" size={20} color={COLORS.text} />
          </Pressable>
          <View style={styles.headerTextWrap}>
            <Text style={styles.headerSubtitle}>Matches and mutual follows</Text>
          </View>
        </View>

        <View style={styles.searchWrap}>
          <MaterialIcons name="search" size={18} color={COLORS.lightText} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by name, username, campus"
            placeholderTextColor={COLORS.lightText}
            value={search}
            onChangeText={setSearch}
          />
          {search ? (
            <Pressable onPress={() => setSearch("")}>
              <MaterialIcons name="close" size={18} color={COLORS.lightText} />
            </Pressable>
          ) : null}
        </View>

        <FlatList
          data={filtered}
          keyExtractor={(item) => item.user_id}
          renderItem={renderConnection}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <MaterialIcons name="chat-bubble-outline" size={56} color={COLORS.primary} />
              <Text style={styles.emptyTitle}>No eligible people yet</Text>
              <Text style={styles.emptyText}>
                Start by matching in Discovery or creating a mutual follow from campus profiles.
              </Text>
            </View>
          }
        />
      </View>
    </AuroraBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME_BG,
  },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
  },
  headerIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTextWrap: {
    flex: 1,
  },
  headerTitle: {
    color: COLORS.text,
    fontSize: 21,
    fontWeight: "700",
  },
  headerSubtitle: {
    color: COLORS.lightText,
    fontSize: 12,
    marginTop: 2,
  },
  searchWrap: {
    marginHorizontal: 14,
    marginBottom: 8,
    minHeight: 46,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 14,
  },
  listContent: {
    paddingHorizontal: 12,
    paddingBottom: 24,
    gap: 10,
    backgroundColor: THEME_BG,
  },
  connectionCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  avatarWrap: {
    position: "relative",
    marginRight: 10,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
  },
  avatarPlaceholder: {
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "700",
  },
  onlineDot: {
    width: 13,
    height: 13,
    borderRadius: 6.5,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    backgroundColor: COLORS.online,
    position: "absolute",
    right: -1,
    bottom: -1,
  },
  connectionInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  connectionName: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "700",
    maxWidth: "72%",
  },
  connectionMeta: {
    marginTop: 2,
    color: COLORS.lightText,
    fontSize: 12,
  },
  connectionTagRow: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  connectionTag: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: "700",
    backgroundColor: COLORS.panel,
    borderColor: COLORS.panelBorder,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: "hidden",
  },
  connectionTagMuted: {
    color: COLORS.lightText,
    fontSize: 11,
    fontWeight: "600",
  },
  openAction: {
    width: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 80,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "700",
    marginTop: 14,
  },
  emptyText: {
    color: COLORS.lightText,
    fontSize: 13,
    textAlign: "center",
    marginTop: 8,
    lineHeight: 20,
  },
});
