import React from "react";
import { MaterialIcons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { FollowButton } from "@/components/profile-view/follow-button";

type ProfileMetaSectionProps = {
  fullName: string;
  age: number | null;
  isVerified?: boolean;
  isPremium?: boolean;
  campus?: string | null;
  yearOfStudy?: string;
  major?: string;
  lastActiveStatus?: string;
  bio?: string;
  follow?: {
    isFollowing: boolean;
    busy: boolean;
    onPress: () => void;
  };
  contextBadge?: React.ReactNode;
  layout?: "discovery" | "profile";
  children?: React.ReactNode;
};

export const ProfileMetaSection = React.memo(function ProfileMetaSection({
  fullName,
  age,
  isVerified,
  isPremium,
  campus,
  yearOfStudy,
  major,
  lastActiveStatus,
  bio,
  follow,
  contextBadge,
  layout = "profile",
  children,
}: ProfileMetaSectionProps) {
  const isProfileLayout = layout === "profile";
  const metaLine = [
    campus,
    typeof age === "number" ? String(age) : null,
    yearOfStudy,
    major,
  ]
    .filter(Boolean)
    .join(" \u00b7 ");

  const chips = [
    campus ? { key: "campus", icon: "location-on" as const, label: campus } : null,
    yearOfStudy ? { key: "year", icon: "school" as const, label: yearOfStudy } : null,
    major ? { key: "major", icon: "menu-book" as const, label: major } : null,
  ].filter(Boolean) as {
    key: string;
    icon: keyof typeof MaterialIcons.glyphMap;
    label: string;
  }[];
  const shouldShowMetaLine = isProfileLayout || chips.length === 0;
  const discoveryInfoRow = chips.length ? (
    <View style={[styles.infoRow, !isProfileLayout && styles.infoRowDiscoveryTop]}>
      {chips.map((chip) => (
        <View
          key={chip.key}
          style={[styles.infoChip, !isProfileLayout && styles.infoChipDiscovery]}
        >
          <MaterialIcons name={chip.icon} size={14} color="#8E5AAE" />
          <Text style={styles.infoChipText} numberOfLines={1}>
            {chip.label}
          </Text>
        </View>
      ))}
    </View>
  ) : null;

  return (
    <View
      style={[
        styles.metaSection,
        isProfileLayout ? styles.metaSectionProfile : styles.metaSectionDiscovery,
      ]}
    >
      <View style={styles.topBlock}>
        <View style={[styles.nameRow, !isProfileLayout && styles.nameRowDiscovery]}>
          <View style={styles.nameBadgeGroup}>
            <Text
              style={[styles.nameText, !isProfileLayout && styles.nameTextCompact]}
              numberOfLines={2}
            >
              {fullName}
            </Text>

            {isVerified || isPremium ? (
              <View style={styles.badgeCluster}>
                {isVerified ? <VerifiedBadge variant="campus" size={16} /> : null}
                {isPremium ? <VerifiedBadge variant="premium" size={16} /> : null}
              </View>
            ) : null}
          </View>

          {follow ? (
            <FollowButton
              isFollowing={follow.isFollowing}
              busy={follow.busy}
              onPress={follow.onPress}
              variant={!isProfileLayout ? "outline" : "default"}
              style={[
                styles.followButton,
                !isProfileLayout && styles.followButtonCompact,
              ]}
            />
          ) : null}
        </View>

        {metaLine && shouldShowMetaLine ? (
          <Text style={styles.metaLineText}>{metaLine}</Text>
        ) : null}

        {contextBadge ? (
          <View
            style={[
              styles.contextBadgeRow,
              !isProfileLayout && styles.contextBadgeRowDiscovery,
            ]}
          >
            {contextBadge}
          </View>
        ) : null}

        {isProfileLayout && lastActiveStatus ? (
          <View style={styles.statusRow}>
            <View style={styles.activityPill}>
              <View style={styles.activityDot} />
              <Text style={styles.lastActiveText}>
                {lastActiveStatus}
              </Text>
            </View>
          </View>
        ) : null}
      </View>

      {bio ? (
        <View style={[styles.bioBlock, !isProfileLayout && styles.bioBlockDiscovery]}>
          <Text style={styles.sectionLabel}>About</Text>
          <Text style={styles.bioText}>{bio}</Text>
        </View>
      ) : null}

      {!isProfileLayout ? discoveryInfoRow : null}

      {isProfileLayout && chips.length ? (
        <View style={styles.infoRow}>
          {chips.map((chip) => (
            <View
              key={chip.key}
              style={[styles.infoChip, !isProfileLayout && styles.infoChipDiscovery]}
            >
              <MaterialIcons name={chip.icon} size={14} color="#8E5AAE" />
              <Text style={styles.infoChipText} numberOfLines={1}>
                {chip.label}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {children ? (
        <View style={[styles.actionsWrap, !isProfileLayout && styles.actionsWrapDiscovery]}>
          {children}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  metaSection: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  metaSectionProfile: {
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 22,
  },
  metaSectionDiscovery: {
    paddingHorizontal: 16,
    paddingTop: 0,
    paddingBottom: 16,
  },
  topBlock: {
    gap: 6,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  nameRowDiscovery: {
    alignItems: "center",
  },
  nameBadgeGroup: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: 6,
    rowGap: 6,
    paddingRight: 6,
  },
  badgeCluster: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  nameText: {
    color: "#2E1E36",
    fontSize: 28,
    fontWeight: "800",
    flexShrink: 1,
    letterSpacing: -0.35,
    lineHeight: 30,
  },
  nameTextCompact: {
    fontSize: 23,
    lineHeight: 28,
  },
  followButton: {
    minWidth: 108,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignSelf: "flex-start",
    marginTop: 0,
  },
  followButtonCompact: {
    minWidth: 88,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1.5,
    borderColor: "#8B5CF6",
    backgroundColor: "transparent",
  },
  metaLineText: {
    color: "#6A5978",
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 18,
    marginTop: 2,
  },
  statusRow: {
    marginTop: 0,
  },
  contextBadgeRow: {
    marginTop: 8,
  },
  contextBadgeRowDiscovery: {
    marginTop: 10,
  },
  activityPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(226,205,240,0.72)",
    backgroundColor: "rgba(255,255,255,0.72)",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  activityDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: "#F45F9F",
    shadowColor: "#F45F9F",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 6,
    elevation: 2,
  },
  lastActiveText: {
    color: "#7B6B89",
    fontSize: 12,
    fontWeight: "600",
  },
  bioBlock: {
    marginTop: 16,
    gap: 8,
  },
  bioBlockDiscovery: {
    marginTop: 12,
    paddingTop: 0,
    borderTopWidth: 0,
  },
  sectionLabel: {
    color: "#9B6CA9",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.7,
    textTransform: "uppercase",
  },
  bioText: {
    color: "#3F3150",
    fontSize: 14,
    lineHeight: 22,
  },
  infoRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 16,
  },
  infoRowDiscoveryTop: {
    marginTop: 12,
  },
  infoChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(228,206,243,0.82)",
    backgroundColor: "rgba(255,255,255,0.74)",
    paddingHorizontal: 11,
    paddingVertical: 7,
    minHeight: 32,
    maxWidth: "100%",
    shadowColor: "#E0B7EF",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 1,
  },
  infoChipDiscovery: {
    backgroundColor: "rgba(255,255,255,0.54)",
    borderColor: "rgba(228,206,243,0.64)",
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  infoChipText: {
    color: "#78658D",
    fontSize: 11,
    fontWeight: "700",
    flexShrink: 1,
  },
  actionsWrap: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "rgba(235,220,244,0.9)",
  },
  actionsWrapDiscovery: {
    marginTop: 12,
    paddingTop: 10,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
});
