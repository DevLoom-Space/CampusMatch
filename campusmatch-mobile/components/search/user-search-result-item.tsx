import React, { memo, useMemo } from "react";
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { AppAvatar } from "@/components/ui/app-avatar";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { FollowButton } from "@/components/profile-view/follow-button";
import { useFollowState } from "@/src/social/use-follow-state";
import type { PeopleSearchResult } from "@/src/api/search";
import { AppPalette } from "@/constants/palette";
import { AppFonts } from "@/constants/fonts";
import { formatHandle } from "@/src/profile/format-handle";

type UserSearchResultItemProps = {
  item: PeopleSearchResult;
  onPress: (item: PeopleSearchResult) => void;
  showFollowButton?: boolean;
  showChevron?: boolean;
  footerLabel?: string | null;
  onRemove?: (item: PeopleSearchResult) => void;
};

type ContextChip = {
  key: string;
  label: string;
  chipStyle?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
};

function UserSearchResultItemComponent({
  item,
  onPress,
  showFollowButton = true,
  showChevron = false,
  footerLabel,
  onRemove,
}: UserSearchResultItemProps) {
  const follow = useFollowState(item.user_id, !!item.is_following);

  const name = item.display_name || item.full_name || item.username || "CampusMatch Member";
  const handle = formatHandle(item.display_handle, item.username) || "";
  const supportingMeta = useMemo(() => {
    const campus = item.campus_name || item.campus || "";
    return [handle, campus].filter(Boolean).join(" • ");
  }, [handle, item.campus, item.campus_name]);
  const contextChips = useMemo<ContextChip[]>(() => {
    const chips: ContextChip[] = [];

    if (item.is_matched) {
      chips.push({
        key: "matched",
        label: "Matched",
        chipStyle: styles.matchedContextChip,
        textStyle: styles.matchedContextChipText,
      });
    }

    if (item.follows_me) {
      chips.push({
        key: "follows-you",
        label: "Follows you",
        chipStyle: styles.socialContextChip,
        textStyle: styles.socialContextChipText,
      });
    }

    if (item.is_following) {
      chips.push({
        key: "you-follow",
        label: "You follow",
        chipStyle: styles.secondaryContextChip,
        textStyle: styles.secondaryContextChipText,
      });
    }

    if (item.is_same_campus) {
      chips.push({
        key: "same-campus",
        label: "Same campus",
      });
    }

    return chips.slice(0, 2);
  }, [item.follows_me, item.is_following, item.is_matched, item.is_same_campus]);

  return (
    <View style={styles.row}>
      <Pressable
        style={({ pressed }) => [styles.rowMain, pressed && styles.rowPressed]}
        onPress={() => onPress(item)}
      >
        <View style={styles.avatarShell}>
          <AppAvatar
            uri={item.primary_photo || undefined}
            name={name}
            size={56}
            imageStyle={styles.avatarImage}
            fallbackStyle={styles.avatarFallback}
            initialsStyle={styles.avatarInitials}
            logKey={`user-search:${item.user_id}`}
          />
        </View>

        <View style={styles.content}>
          <View style={styles.nameRow}>
            <Text style={styles.nameText} numberOfLines={1}>
              {name}
            </Text>
            {item.is_verified ? <VerifiedBadge variant="campus" size={12} /> : null}
            {item.is_premium ? <VerifiedBadge variant="premium" size={12} /> : null}
          </View>

          <Text style={styles.handleText} numberOfLines={1}>
            {supportingMeta || "CampusMatch member"}
          </Text>

          {contextChips.length > 0 || footerLabel ? (
            <View style={styles.metaFooterRow}>
              {contextChips.map((chip) => (
                <View key={chip.key} style={[styles.contextChip, chip.chipStyle]}>
                  <Text style={[styles.contextChipText, chip.textStyle]}>{chip.label}</Text>
                </View>
              ))}
              {footerLabel ? (
                <Text style={styles.footerLabel} numberOfLines={1}>
                  {footerLabel}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      </Pressable>

      {onRemove ? (
        <Pressable
          style={({ pressed }) => [styles.removeButton, pressed && styles.removeButtonPressed]}
          onPress={() => onRemove(item)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${name} from recent searches`}
        >
          <MaterialIcons name="close" size={16} color={AppPalette.text.secondary} />
        </Pressable>
      ) : showFollowButton ? (
        <FollowButton
          isFollowing={follow.isFollowing}
          busy={follow.isBusy}
          onPress={() => {
            void follow.toggle();
          }}
          style={styles.followButton}
        />
      ) : showChevron ? (
        <View style={styles.chevronWrap}>
          <MaterialIcons name="chevron-right" size={18} color={AppPalette.text.secondary} />
        </View>
      ) : null}
    </View>
  );
}

export const UserSearchResultItem = memo(UserSearchResultItemComponent);

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 4,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: AppPalette.neutral.borderSubtle,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  rowPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.99 }],
  },
  avatarShell: {
    width: 60,
    height: 60,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: AppPalette.background.surfaceSoft,
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
  },
  avatarImage: {
    borderRadius: 18,
  },
  avatarFallback: {
    backgroundColor: AppPalette.brand.primarySoft,
  },
  avatarInitials: {
    color: AppPalette.anchor.dark,
  },
  content: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  nameText: {
    flexShrink: 1,
    fontFamily: AppFonts.bodySemiBold,
    fontSize: 15,
    color: AppPalette.text.primary,
  },
  handleText: {
    fontFamily: AppFonts.body,
    fontSize: 13,
    color: AppPalette.text.secondary,
  },
  metaFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 20,
  },
  contextChip: {
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: AppPalette.brand.primarySoft,
    borderWidth: 1,
    borderColor: "rgba(108, 92, 231, 0.22)",
  },
  contextChipText: {
    fontFamily: AppFonts.bodySemiBold,
    fontSize: 11,
    color: AppPalette.brand.primary,
  },
  matchedContextChip: {
    backgroundColor: AppPalette.accent.lilac,
    borderColor: AppPalette.accent.lavender,
  },
  matchedContextChipText: {
    color: AppPalette.anchor.dark,
  },
  socialContextChip: {
    backgroundColor: AppPalette.accent.sky,
    borderColor: "rgba(125, 211, 252, 0.5)",
  },
  socialContextChipText: {
    color: AppPalette.anchor.dark,
  },
  secondaryContextChip: {
    backgroundColor: AppPalette.brand.primarySoft,
    borderColor: "rgba(108, 92, 231, 0.24)",
  },
  secondaryContextChipText: {
    color: AppPalette.brand.primary,
  },
  footerLabel: {
    flexShrink: 1,
    fontFamily: AppFonts.bodyMedium,
    fontSize: 11,
    color: AppPalette.text.secondary,
  },
  followButton: {
    minWidth: 86,
  },
  chevronWrap: {
    width: 18,
    alignItems: "flex-end",
  },
  removeButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: AppPalette.background.surfaceSoft,
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
  },
  removeButtonPressed: {
    transform: [{ scale: 0.95 }],
    opacity: 0.88,
  },
});
