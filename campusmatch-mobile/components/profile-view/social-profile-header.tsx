import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { MaterialIcons } from "@expo/vector-icons";
import { AppPalette } from "@/constants/palette";
import { FollowButton } from "@/components/profile-view/follow-button";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { ProgressiveImage, buildProgressiveThumbnailUri } from "@/components/ui/progressive-image";
import { usernameGlowStyle } from "@/src/profile/username-style";

type SocialProfileHeaderProps = {
  avatarUri?: string | null;
  fullName: string;
  displayHandle?: string | null;
  age: number | null;
  isVerified?: boolean;
  isPremium?: boolean;
  campus?: string | null;
  yearOfStudy?: string;
  major?: string;
  lastActiveStatus?: string;
  bio?: string | null;
  follow?: {
    isFollowing: boolean;
    busy: boolean;
    onPress: () => void;
  };
  messageBusy?: boolean;
  onMessage?: () => void;
  showAvatar?: boolean;
  showActivityStatus?: boolean;
};

function SocialProfileHeaderBase({
  avatarUri,
  fullName,
  displayHandle,
  age,
  isVerified,
  isPremium,
  campus,
  yearOfStudy,
  major,
  lastActiveStatus,
  bio,
  follow,
  messageBusy,
  onMessage,
  showAvatar = true,
  showActivityStatus = true,
}: SocialProfileHeaderProps) {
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
  const shouldShowMetaLine = chips.length === 0;

  // Compact, left-aligned social header for profile screen (showAvatar=false path)
  if (!showAvatar) {
    return (
      <View style={[styles.content, styles.contentCompact]}>
        <View style={styles.rowTop}>
          <View style={styles.identityBlockCompact}>
            <View style={styles.nameRowCompact}>
              <Text style={styles.nameTextCompact} numberOfLines={1}>
                {fullName}
              </Text>
              {isVerified || isPremium ? (
                <View style={styles.badgeCluster}>
                  {isVerified ? <VerifiedBadge variant="campus" size={14} /> : null}
                  {isPremium ? <VerifiedBadge variant="premium" size={14} /> : null}
                </View>
              ) : null}
            </View>

            {displayHandle ? (
              <Text style={styles.handleTextCompact} numberOfLines={1}>
                {displayHandle}
              </Text>
            ) : null}

            {bio ? <Text style={styles.bioTextCompact}>{bio}</Text> : null}

            {chips.length ? (
              <View style={styles.chipsRowCompact}>
                {chips.map((chip) => (
                  <View key={chip.key} style={styles.chipCompact}>
                    <MaterialIcons name={chip.icon} size={12} color="#6D5DF6" />
                    <Text style={styles.chipTextCompact} numberOfLines={1}>
                      {chip.label}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          <View style={styles.actionRowCompact}>
            {follow ? (
              <FollowButton
                isFollowing={follow.isFollowing}
                busy={follow.busy}
                onPress={follow.onPress}
                style={styles.followButtonCompact}
                variant="default"
              />
            ) : null}

            {onMessage ? (
              <Pressable
                onPress={onMessage}
                disabled={messageBusy}
                style={({ pressed }) => [
                  styles.messageButtonCompact,
                  pressed && styles.messageButtonPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Message"
              >
                {messageBusy ? (
                  <ActivityIndicator size="small" color="#6D5DF6" />
                ) : (
                  <MaterialIcons name="chat-bubble-outline" size={16} color="#111111" />
                )}
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    );
  }

  // Fallback to original (avatar-first) layout when showAvatar=true
  return (
    <View style={[styles.content, styles.contentWithAvatar]}>
      <View style={styles.avatarWrap}>
        <LinearGradient
          colors={["#C99CFF", "#F6A6D4", "#FFF7FB"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.avatarOuter}
        >
          <View style={styles.avatarInner}>
            {avatarUri ? (
              <ProgressiveImage
                sourceUri={avatarUri}
                thumbnailUri={buildProgressiveThumbnailUri(avatarUri, 72)}
                style={styles.avatarImage}
                contentFit="cover"
                recycleKey={`social-avatar:${avatarUri}`}
              />
            ) : (
              <View style={styles.avatarFallback}>
                <MaterialIcons name="person" size={34} color="#9C79AF" />
              </View>
            )}
          </View>
        </LinearGradient>
      </View>

      <View style={styles.identityBlock}>
        <View style={styles.nameRow}>
          <Text style={styles.nameText} numberOfLines={2}>
            {fullName}
          </Text>
          {isVerified || isPremium ? (
            <View style={styles.badgeCluster}>
              {isVerified ? <VerifiedBadge variant="campus" size={16} /> : null}
              {isPremium ? <VerifiedBadge variant="premium" size={16} /> : null}
            </View>
          ) : null}
        </View>

        {displayHandle ? (
          <Text style={styles.handleText} numberOfLines={1}>
            {displayHandle}
          </Text>
        ) : null}

        {follow || onMessage ? (
          <View style={styles.actionRow}>
            {follow ? (
              <FollowButton
                isFollowing={follow.isFollowing}
                busy={follow.busy}
                onPress={follow.onPress}
                style={styles.followButton}
              />
            ) : null}

            {onMessage ? (
              <Pressable
                onPress={onMessage}
                disabled={messageBusy}
                style={({ pressed }) => [
                  styles.messageButton,
                  pressed && styles.messageButtonPressed,
                ]}
              >
                {messageBusy ? (
                  <ActivityIndicator size="small" color="#6D5DF6" />
                ) : (
                  <>
                    <MaterialIcons
                      name="chat-bubble-outline"
                      size={16}
                      color="#6D5DF6"
                    />
                    <Text style={styles.messageButtonText}>Message</Text>
                  </>
                )}
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {chips.length ? (
          <View style={styles.chipsRow}>
            {chips.map((chip) => (
              <View key={chip.key} style={styles.chip}>
                <MaterialIcons name={chip.icon} size={13} color="#6D5DF6" />
                <Text style={styles.chipText} numberOfLines={1}>
                  {chip.label}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {metaLine && shouldShowMetaLine ? <Text style={styles.metaLine}>{metaLine}</Text> : null}

        {showActivityStatus && lastActiveStatus ? (
          <View style={styles.statusRow}>
            <View style={styles.activityPill}>
              <View style={styles.activityDot} />
              <Text style={styles.activityText}>{lastActiveStatus}</Text>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

export const SocialProfileHeader = React.memo(SocialProfileHeaderBase);

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
  },
  contentCompact: {
    paddingTop: 6,
    paddingBottom: 6,
  },
  contentWithAvatar: {
    paddingTop: 12,
  },
  avatarWrap: {
    alignItems: "center",
    marginBottom: 8,
  },
  avatarOuter: {
    width: 96,
    height: 96,
    borderRadius: 48,
    padding: 4,
    shadowColor: "#6D5DF6",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 4,
  },
  avatarInner: {
    flex: 1,
    borderRadius: 999,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.78)",
    backgroundColor: "rgba(255,255,255,0.88)",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
  },
  avatarFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(248,239,252,0.98)",
  },
  rowTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  identityBlockCompact: {
    flex: 1,
    alignItems: "flex-start",
  },
  identityBlock: {
    alignItems: "center",
  },
  nameRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    columnGap: 6,
    rowGap: 4,
  },
  nameRowCompact: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  nameText: {
    color: "#2F1E39",
    fontSize: 24,
    lineHeight: 30,
    fontWeight: "800",
    letterSpacing: 0,
    textAlign: "center",
    flexShrink: 1,
  },
  nameTextCompact: {
    color: "#2F1E39",
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "800",
    letterSpacing: 0,
  },
  badgeCluster: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  actionRowCompact: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 8,
    flexShrink: 0,
    alignSelf: "flex-start",
    marginLeft: 12,
  },
  followButton: {
    minWidth: 116,
    minHeight: 40,
    paddingHorizontal: 20,
    paddingVertical: 7,
  },
  followButtonCompact: {
    minWidth: 96,
    minHeight: 36,
    paddingHorizontal: 16,
    paddingVertical: 6,
    backgroundColor: AppPalette.brand.primary,
    borderColor: AppPalette.brand.primary,
    shadowColor: AppPalette.brand.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 2,
  },
  messageButton: {
    minWidth: 116,
    minHeight: 40,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(109,93,246,0.22)",
    backgroundColor: "rgba(255,255,255,0.86)",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 7,
  },
  messageButtonPressed: {
    transform: [{ scale: 0.98 }],
  },
  messageButtonCompact: {
    width: 36,
    minHeight: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: AppPalette.brand.primary,
    backgroundColor: "rgba(255,255,255,0.92)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  messageButtonText: {
    color: "#6D5DF6",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0,
  },
  messageButtonTextCompact: {
    color: AppPalette.brand.primary,
    fontSize: 12,
    fontWeight: "800",
  },
  handleText: {
    ...usernameGlowStyle,
    marginTop: 2,
    color: "#7C7486",
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0,
    opacity: 1,
    textShadowColor: "transparent",
    textShadowRadius: 0,
    textAlign: "center",
  },
  handleTextCompact: {
    ...usernameGlowStyle,
    marginTop: 4,
    color: "#7C7486",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0,
    opacity: 1,
    textShadowColor: "transparent",
    textShadowRadius: 0,
    textAlign: "left",
  },
  metaLine: {
    marginTop: 10,
    color: "#72607E",
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
    textAlign: "center",
  },
  statusRow: {
    marginTop: 8,
    alignItems: "center",
  },
  activityPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(226,205,240,0.72)",
    backgroundColor: "rgba(255,255,255,0.74)",
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  activityDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: "#F45F9F",
    shadowColor: "#F45F9F",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 2,
  },
  activityText: {
    color: "#7B6B89",
    fontSize: 12,
    fontWeight: "700",
  },
  bioBlock: {
    width: "100%",
    maxWidth: 340,
    alignSelf: "center",
    marginTop: 12,
    alignItems: "flex-start",
    gap: 4,
    paddingHorizontal: 4,
  },
  bioTextCompact: {
    color: "#5E536A",
    fontSize: 13,
    lineHeight: 18,
    textAlign: "left",
    marginTop: 6,
    maxWidth: 420,
  },
  chipsRow: {
    marginTop: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 6,
  },
  chipsRowCompact: {
    marginTop: 8,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
    gap: 6,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    maxWidth: "100%",
    minHeight: 28,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(109,93,246,0.14)",
    backgroundColor: "rgba(109,93,246,0.06)",
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  chipCompact: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(109,93,246,0.12)",
    backgroundColor: "rgba(109,93,246,0.04)",
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  chipText: {
    color: "#6B6176",
    fontSize: 11,
    fontWeight: "700",
    flexShrink: 1,
  },
  chipTextCompact: {
    color: "#6B6176",
    fontSize: 11,
    fontWeight: "700",
  },
});
