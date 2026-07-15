import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  ViewStyle,
} from "react-native";
import { AppPalette } from "@/constants/palette";

type FollowButtonProps = {
  isFollowing: boolean;
  busy?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  variant?: "default" | "outline";
  followLabel?: string;
  followingLabel?: string;
};

export function FollowButton({
  isFollowing,
  busy,
  onPress,
  style,
  variant = "default",
  followLabel = "Follow",
  followingLabel = "Following",
}: FollowButtonProps) {
  const useOutline = variant === "outline";

  return (
    <Pressable
      style={({ pressed }) => [
        styles.button,
        useOutline
          ? isFollowing
            ? styles.buttonFollowingOutline
            : styles.buttonFollowOutline
          : isFollowing
            ? styles.buttonFollowing
            : styles.buttonFollow,
        pressed && styles.buttonPressed,
        style,
      ]}
      onPress={onPress}
      disabled={busy}
    >
      {busy ? (
        <ActivityIndicator
          size="small"
          color={
            useOutline
              ? "#8B5CF6"
              : isFollowing
                ? AppPalette.text.secondary
                : "#FFFFFF"
          }
        />
      ) : (
        <Text
          style={[
            styles.text,
            useOutline
              ? isFollowing
                ? styles.textFollowingOutline
                : styles.textFollowOutline
              : isFollowing
                ? styles.textFollowing
                : styles.textFollow,
          ]}
        >
          {isFollowing ? followingLabel : followLabel}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minWidth: 92,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 15,
    paddingVertical: 8,
  },
  buttonFollow: {
    borderColor: AppPalette.brand.primary,
    backgroundColor: AppPalette.brand.primary,
    shadowColor: AppPalette.brand.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 3,
  },
  buttonFollowing: {
    borderColor: AppPalette.neutral.borderSubtle,
    backgroundColor: AppPalette.background.surfaceSoft,
  },
  buttonFollowOutline: {
    borderColor: "#8B5CF6",
    borderWidth: 1.5,
    backgroundColor: "transparent",
    shadowOpacity: 0,
    elevation: 0,
  },
  buttonFollowingOutline: {
    borderColor: "#8B5CF6",
    borderWidth: 1.5,
    backgroundColor: "#FFFFFF",
    shadowOpacity: 0,
    elevation: 0,
  },
  buttonPressed: {
    transform: [{ scale: 0.97 }],
  },
  text: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  textFollow: {
    color: "#FFFFFF",
  },
  textFollowing: {
    color: AppPalette.text.secondary,
  },
  textFollowOutline: {
    color: "#8B5CF6",
    fontSize: 14,
    fontWeight: "800",
  },
  textFollowingOutline: {
    color: "#8B5CF6",
    fontSize: 14,
    fontWeight: "800",
  },
});
