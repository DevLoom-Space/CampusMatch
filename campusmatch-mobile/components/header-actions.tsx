import React, { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";

import { AppAvatar } from "@/components/ui/app-avatar";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { getProfile } from "@/src/api/profile";
import { AppPalette } from "@/constants/palette";

export function HeaderActions({
  size = 38,
  notificationTint = AppPalette.brand.primary,
}: {
  size?: number;
  notificationTint?: string;
}) {
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [avatarName, setAvatarName] = useState<string | null>(null);

  const loadIdentity = useCallback(async () => {
    try {
      const profile = await getProfile();
      setAvatarName(profile.full_name?.trim() || profile.display_handle || null);
      setAvatarUri(
        profile.avatar_image_url?.trim() ||
        profile.photos?.[0]?.image_url?.trim() ||
        null
      );
    } catch {
      // The avatar falls back to its existing initials treatment.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadIdentity();
    }, [loadIdentity])
  );

  return (
    <View style={styles.root}>
      <NotificationBell size={22} tintColor={notificationTint} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open your profile"
        hitSlop={6}
        onPress={() => router.push("/Profile" as any)}
        style={[styles.avatarButton, { width: size, height: size, borderRadius: size / 2 }]}
      >
        <AppAvatar
          uri={avatarUri}
          name={avatarName}
          size={size}
          logKey="header-owner-avatar"
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  avatarButton: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
  },
});
