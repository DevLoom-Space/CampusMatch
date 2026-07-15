import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { AppAvatar } from "@/components/ui/app-avatar";
import { FollowButton } from "@/components/profile-view/follow-button";
import { AppPalette, THEME_BG } from "@/constants/palette";
import { formatHandle } from "@/src/profile/format-handle";
import {
  followUser,
  getFollowers,
  getFollowing,
  unfollowUser,
} from "@/src/api/discovery";
import { getProfile } from "@/src/api/profile";

type FollowListType = "followers" | "following";

type FollowListItem = {
  user_id: string;
  username?: string | null;
  display_handle?: string | null;
  full_name?: string | null;
  primary_photo?: string | null;
  is_following?: boolean;
  follows_me?: boolean;
};

function normalizeType(value: string | string[] | undefined): FollowListType {
  const resolved = Array.isArray(value) ? value[0] : value;
  return resolved === "following" ? "following" : "followers";
}

function getDisplayHandle(item: FollowListItem) {
  const formatted = formatHandle(item.display_handle, item.username);
  if (formatted) return formatted;
  return item.full_name || "@campusmatch";
}

function FollowListRow({
  item,
  type,
  busy,
  onPress,
}: {
  item: FollowListItem;
  type: FollowListType;
  busy: boolean;
  onPress: (item: FollowListItem) => void;
}) {
  const isFollowing = !!item.is_following;
  const shouldShowFollowingStyle = type === "followers" && isFollowing;

  return (
    <View style={styles.row}>
      <View style={styles.rowLeft}>
        <AppAvatar
          uri={item.primary_photo || null}
          name={item.full_name || item.username || "CampusMatch Member"}
          size={44}
          imageStyle={styles.avatar}
          fallbackStyle={[styles.avatar, styles.avatarFallback]}
          initialsStyle={styles.avatarInitial}
          logKey={`follow-list:${item.user_id}`}
        />

        <View style={styles.rowTextWrap}>
          <Text style={styles.rowName} numberOfLines={1}>
            {item.full_name || item.username || "CampusMatch Member"}
          </Text>
          <Text style={styles.rowHandle} numberOfLines={1}>
            {getDisplayHandle(item)}
          </Text>
        </View>
      </View>

      <FollowButton
        isFollowing={shouldShowFollowingStyle}
        busy={busy}
        onPress={() => onPress(item)}
        variant="outline"
        followingLabel={type === "following" ? "Unfollow" : "Following"}
        followLabel={type === "following" ? "Unfollow" : "Follow Back"}
        style={styles.rowAction}
      />
    </View>
  );
}

const MemoFollowListRow = React.memo(FollowListRow);

export default function FollowListScreen() {
  const params = useLocalSearchParams<{ type?: string; userId?: string; known?: string }>();
  const listType = normalizeType(params.type);
  const [targetUserId, setTargetUserId] = useState<string | null>(
    params.userId ? String(params.userId) : null
  );
  const insets = useSafeAreaInsets();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [items, setItems] = useState<FollowListItem[]>([]);
  const [busyById, setBusyById] = useState<Record<string, boolean>>({});

  const title = listType === "followers" ? "Followers" : "Following";
  const emptyText =
    listType === "followers" ? "No followers yet" : "Not following anyone yet";

  const fetchList = useCallback(
    async (refresh = false) => {
      let resolvedUserId = targetUserId;
      if (!resolvedUserId) {
        try {
          const profile = await getProfile();
          resolvedUserId = profile?.user_id ? String(profile.user_id) : null;
          if (resolvedUserId) {
            setTargetUserId(resolvedUserId);
          }
        } catch {
          resolvedUserId = null;
        }
      }

      if (!resolvedUserId) {
        setItems([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (refresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const response =
          listType === "followers"
            ? await getFollowers(resolvedUserId, params.known ? { known: params.known } : undefined)
            : await getFollowing(resolvedUserId);

        const nextItems = Array.isArray(response?.results)
          ? (response.results as FollowListItem[])
          : [];
        setItems(nextItems);
      } catch {
        Alert.alert("Could not load list", "Please try again in a moment.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [listType, targetUserId, params.known]
  );

  useEffect(() => {
    void fetchList(false);
  }, [fetchList]);

  const handleActionPress = useCallback(
    async (item: FollowListItem) => {
      const userId = String(item.user_id);
      if (!userId || busyById[userId]) {
        return;
      }

      setBusyById((prev) => ({ ...prev, [userId]: true }));

      if (listType === "following") {
        const previousItems = items;
        setItems((prev) => prev.filter((entry) => String(entry.user_id) !== userId));

        try {
          await unfollowUser(userId);
        } catch {
          setItems(previousItems);
          Alert.alert("Action failed", "Could not unfollow right now.");
        } finally {
          setBusyById((prev) => ({ ...prev, [userId]: false }));
        }
        return;
      }

      const previousIsFollowing = !!item.is_following;
      setItems((prev) =>
        prev.map((entry) =>
          String(entry.user_id) === userId
            ? {
                ...entry,
                is_following: !previousIsFollowing,
              }
            : entry
        )
      );

      try {
        if (previousIsFollowing) {
          await unfollowUser(userId);
        } else {
          await followUser(userId);
        }
      } catch {
        setItems((prev) =>
          prev.map((entry) =>
            String(entry.user_id) === userId
              ? {
                  ...entry,
                  is_following: previousIsFollowing,
                }
              : entry
          )
        );
        Alert.alert("Action failed", "Could not update follow status.");
      } finally {
        setBusyById((prev) => ({ ...prev, [userId]: false }));
      }
    },
    [busyById, items, listType]
  );

  const keyExtractor = useCallback((item: FollowListItem) => String(item.user_id), []);

  const renderItem = useCallback(
    ({ item }: { item: FollowListItem }) => (
      <MemoFollowListRow
        item={item}
        type={listType}
        busy={!!busyById[String(item.user_id)]}
        onPress={handleActionPress}
      />
    ),
    [busyById, handleActionPress, listType]
  );

  const listHeader = useMemo(
    () => (
      <View style={styles.headerRow}>
        <Pressable
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <MaterialIcons name="arrow-back" size={20} color={AppPalette.text.primary} />
        </Pressable>
        <Text style={styles.headerTitle}>{title}</Text>
        <View style={styles.backButton} />
      </View>
    ),
    [title]
  );

  return (
    <AuroraBackground variant="romantic">
      <Stack.Screen options={{ headerShown: false, animation: "slide_from_right" }} />
      <View style={[styles.container, { paddingTop: insets.top + 8 }]}> 
        {listHeader}

        {loading ? (
          <View style={styles.stateWrap}>
            <ActivityIndicator size="small" color={AppPalette.brand.primary} />
          </View>
        ) : (
          <FlatList
            data={items}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            contentContainerStyle={[
              styles.listContent,
              items.length === 0 ? styles.listContentEmpty : null,
              { paddingBottom: Math.max(18, insets.bottom + 10) },
            ]}
            refreshing={refreshing}
            onRefresh={() => void fetchList(true)}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={styles.emptyText}>{emptyText}</Text>}
          />
        )}
      </View>
    </AuroraBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 14,
    backgroundColor: THEME_BG,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(223,204,237,0.62)",
    backgroundColor: "rgba(255,255,255,0.58)",
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  backButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.62)",
  },
  headerTitle: {
    color: AppPalette.text.primary,
    fontSize: 20,
    fontWeight: "700",
  },
  listContent: {
    paddingTop: 12,
    gap: 0,
    backgroundColor: THEME_BG,
  },
  listContentEmpty: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  row: {
    borderBottomWidth: 1,
    borderBottomColor: "rgba(223,204,237,0.62)",
    backgroundColor: "transparent",
    paddingHorizontal: 4,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  rowLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  avatarFallback: {
    borderColor: "rgba(220,201,237,0.96)",
    backgroundColor: "rgba(255,255,255,0.9)",
  },
  avatarInitial: {
    color: AppPalette.anchor.dark,
    fontWeight: "800",
  },
  rowTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  rowName: {
    color: AppPalette.text.primary,
    fontSize: 15,
    fontWeight: "700",
  },
  rowHandle: {
    marginTop: 2,
    color: AppPalette.text.secondary,
    fontSize: 12,
    fontWeight: "700",
  },
  rowAction: {
    minWidth: 90,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  stateWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: {
    color: AppPalette.text.secondary,
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
  },
});
