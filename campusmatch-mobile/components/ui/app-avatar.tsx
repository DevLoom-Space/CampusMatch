import React, { useEffect, useMemo, useState } from "react";
import { StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle, ImageStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Image as ExpoImage } from "expo-image";
import { AppPalette } from "@/constants/palette";

const failedAvatarUris = new Set<string>();
const loggedAvatarFailures = new Set<string>();

function getAvatarInitials(name?: string | null) {
  const parts = (name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) {
    return "?";
  }

  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function normalizeAvatarUri(uri?: string | null) {
  if (typeof uri !== "string") {
    return null;
  }

  const trimmed = uri.trim();
  if (!trimmed || /^(null|undefined)$/i.test(trimmed)) {
    return null;
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("http://") ||
    lower.startsWith("https://") ||
    trimmed.startsWith("file://") ||
    trimmed.startsWith("content://") ||
    trimmed.startsWith("data:")
  ) {
    return trimmed;
  }

  return null;
}

function logAvatarFailureOnce(uri: string, logKey?: string) {
  if (!__DEV__) {
    return;
  }

  const key = `${logKey || "avatar"}:${uri}`;
  if (loggedAvatarFailures.has(key)) {
    return;
  }

  loggedAvatarFailures.add(key);
  console.log("[avatar] image load failed", {
    logKey: logKey || "avatar",
    uri,
  });
}

interface AppAvatarProps {
  uri?: string | null;
  name?: string | null;
  size: number;
  containerStyle?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  fallbackStyle?: StyleProp<ViewStyle>;
  initialsStyle?: StyleProp<TextStyle>;
  logKey?: string;
}

export function AppAvatar({
  uri,
  name,
  size,
  containerStyle,
  imageStyle,
  fallbackStyle,
  initialsStyle,
  logKey,
}: AppAvatarProps) {
  const normalizedUri = normalizeAvatarUri(uri);
  const [failed, setFailed] = useState(() =>
    normalizedUri ? failedAvatarUris.has(normalizedUri) : false
  );
  const initials = useMemo(() => getAvatarInitials(name), [name]);

  useEffect(() => {
    setFailed(normalizedUri ? failedAvatarUris.has(normalizedUri) : false);
  }, [normalizedUri]);

  const sizeStyle = {
    width: size,
    height: size,
    borderRadius: size / 2,
  } as const;

  if (normalizedUri && !failed) {
    return (
      <ExpoImage
        source={{ uri: normalizedUri }}
        contentFit="cover"
        cachePolicy="memory-disk"
        transition={120}
        style={[styles.base, sizeStyle, imageStyle]}
        onError={() => {
          failedAvatarUris.add(normalizedUri);
          setFailed(true);
          logAvatarFailureOnce(normalizedUri, logKey);
        }}
      />
    );
  }

  return (
    <View style={[styles.base, sizeStyle, containerStyle, styles.fallbackShell, fallbackStyle]}>
      <LinearGradient
        colors={[AppPalette.accent.sky, AppPalette.accent.lilac, AppPalette.accent.lavender]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFillObject}
      />
      <Text style={[styles.initials, initialsStyle]}>{initials}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    overflow: "hidden",
  },
  fallbackShell: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
    backgroundColor: "#FFFFFF",
  },
  initials: {
    color: AppPalette.anchor.dark,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
});
