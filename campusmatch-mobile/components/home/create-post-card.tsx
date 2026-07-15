import React, { useEffect, useMemo, useRef } from "react";
import {
  Animated,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";

type CreatePostCardProps = {
  userInitial: string;
  profileImageUri?: string | null;
  hasTrendingPosts?: boolean;
  onPressComposer: () => void;
  onPressPost: () => void;
};

const PURPLE = "#8B5CF6";

export function CreatePostCard({
  userInitial,
  profileImageUri,
  hasTrendingPosts = false,
  onPressComposer,
  onPressPost,
}: CreatePostCardProps) {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!hasTrendingPosts) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 900,
          useNativeDriver: true,
        }),
      ])
    );

    loop.start();

    return () => {
      loop.stop();
    };
  }, [hasTrendingPosts, pulse]);

  const ringPulseStyle = useMemo(
    () => ({
      transform: [
        {
          scale: pulse.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 1.1],
          }),
        },
      ],
      opacity: pulse.interpolate({
        inputRange: [0, 1],
        outputRange: [0.6, 1],
      }),
    }),
    [pulse]
  );

  return (
    <View style={styles.row}>
      <View style={styles.avatarWrap}>
        {hasTrendingPosts ? (
          <Animated.View style={[styles.trendPulse, ringPulseStyle]} />
        ) : null}
        <View style={styles.avatarRing}>
          {profileImageUri ? (
            <Image source={{ uri: profileImageUri }} style={styles.avatarImage} />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={styles.avatarInitial}>{userInitial}</Text>
            </View>
          )}
        </View>
      </View>

      <Pressable
        onPress={onPressComposer}
        style={({ pressed }) => [styles.inputArea, pressed && styles.inputAreaPressed]}
      >
        <Text style={styles.inputText}>What&apos;s happening on campus?</Text>
      </Pressable>

      <Pressable
        onPress={onPressPost}
        hitSlop={8}
        android_ripple={{ color: "rgba(139, 92, 246, 0.12)", borderless: false }}
        style={({ pressed }) => [styles.postButton, pressed && styles.postButtonPressed]}
      >
        <View style={styles.postButtonInner}>
          <MaterialIcons name="add" size={18} color={PURPLE} />
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  avatarWrap: {
    width: 45,
    height: 45,
    alignItems: "center",
    justifyContent: "center",
  },
  trendPulse: {
    position: "absolute",
    width: 53,
    height: 53,
    borderRadius: 26.5,
    backgroundColor: "rgba(139, 92, 246, 0.28)",
  },
  avatarRing: {
    width: 45,
    height: 45,
    borderRadius: 22.5,
    borderWidth: 2,
    borderColor: PURPLE,
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
  },
  avatarFallback: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F5F3FF",
  },
  avatarInitial: {
    color: "#4C1D95",
    fontSize: 17,
    fontWeight: "700",
  },
  inputArea: {
    flex: 1,
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 12,
    paddingHorizontal: 2,
  },
  inputAreaPressed: {
    opacity: 0.8,
  },
  inputText: {
    fontSize: 18,
    lineHeight: 20,
    fontWeight: "600",
    color: "#1E293B",
  },
  postButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#F3F4F6",
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  postButtonPressed: {
    opacity: 0.85,
  },
  postButtonInner: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
});
