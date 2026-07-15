import React from "react";
import { StyleSheet, Text, View, Pressable } from "react-native";
import { router } from "expo-router";
import { AppAvatar } from "@/components/ui/app-avatar";
import { AppPalette } from "@/constants/palette";

type MutualUser = {
  id: string;
  username?: string | null;
  full_name?: string | null;
  avatar?: string | null;
};

type MutualConnectionsProps = {
  mutuals?: MutualUser[];
  mutualCount?: number | null;
  targetUserId?: string | null;
};

function getMutualName(user: MutualUser) {
  return (user.full_name || user.username || "CampusMatch Member").trim();
}

function formatMutualText(mutuals: MutualUser[], mutualCount: number) {
  if (mutualCount <= 0 || mutuals.length === 0) {
    return "";
  }

  const names = mutuals.map(getMutualName).filter(Boolean);
  if (mutualCount === 1) {
    return `Followed by ${names[0] || "someone"}`;
  }

  if (mutualCount === 2) {
    return `Followed by ${names[0] || "someone"} and ${names[1] || "someone"}`;
  }

  const firstName = names[0] || "someone";
  const secondName = names[1] || "someone";
  const remainingCount = Math.max(0, mutualCount - 2);
  return `Followed by ${firstName}, ${secondName} and ${remainingCount} others`;
}

export const MutualConnections = React.memo(function MutualConnections({
  mutuals = [],
  mutualCount = 0,
  targetUserId = null,
}: MutualConnectionsProps) {
  const compactMutuals = mutuals.slice(0, 3);

  if (!mutualCount || compactMutuals.length === 0) {
    return null;
  }

  const mutualText = formatMutualText(compactMutuals, mutualCount);

  const handlePress = () => {
    if (!targetUserId) return;

    router.push({
      pathname: "/follow-list",
      params: { type: "followers", userId: targetUserId, known: "1" },
    } as any);
  };

  return (
    <Pressable style={styles.row} onPress={handlePress} accessibilityRole="button">
      <View style={styles.avatarRow}>
        {compactMutuals.map((mutual, index) => (
          <View
            key={mutual.id}
            style={[styles.avatarSlot, index > 0 && styles.avatarOverlap]}
          >
            <AppAvatar
              uri={mutual.avatar || null}
              name={getMutualName(mutual)}
              size={20}
              containerStyle={styles.avatarContainer}
              imageStyle={styles.avatarImage}
              fallbackStyle={styles.avatarFallback}
              initialsStyle={styles.avatarInitials}
              logKey={`mutual:${mutual.id}`}
            />
          </View>
        ))}
      </View>

      <Text style={styles.text} numberOfLines={1}>
        {mutualText}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 2,
    paddingBottom: 2,
  },
  avatarRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  avatarSlot: {
    marginLeft: 0,
  },
  avatarOverlap: {
    marginLeft: -6,
  },
  avatarContainer: {
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  avatarImage: {
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  avatarFallback: {
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  avatarInitials: {
    fontSize: 8,
    color: AppPalette.anchor.dark,
  },
  text: {
    flex: 1,
    color: AppPalette.text.secondary,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    opacity: 0.9,
  },
});
