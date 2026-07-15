import React, { useRef } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";

type ProfileActionRowProps = {
  onPass: () => void;
  onLike: () => void;
  onMessage: () => void;
  passBusy?: boolean;
  likeBusy?: boolean;
  messageBusy?: boolean;
  layout?: "profile" | "discovery";
};

function CompactActionButton({
  label,
  icon,
  onPress,
  variant,
  busy,
  layout,
}: {
  label: string;
  icon: keyof typeof MaterialIcons.glyphMap;
  onPress: () => void;
  variant: "pass" | "message" | "like";
  busy?: boolean;
  layout: "profile" | "discovery";
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const isDiscovery = layout === "discovery";

  return (
    <Animated.View
      style={[
        styles.buttonSlot,
        isDiscovery && styles.buttonSlotDiscovery,
        { transform: [{ scale }] },
      ]}
    >
      <Pressable
        onPressIn={() => {
          Animated.timing(scale, { toValue: 0.97, duration: 90, useNativeDriver: true }).start();
        }}
        onPressOut={() => {
          Animated.spring(scale, { toValue: 1, useNativeDriver: true, damping: 16, stiffness: 230 }).start();
        }}
        onPress={onPress}
        disabled={busy}
        style={styles.buttonPressable}
      >
        {variant === "like" ? (
          <LinearGradient
            colors={["#F78DB7", "#F45F9F", "#E14C97"]}
            start={{ x: 0, y: 0.35 }}
            end={{ x: 1, y: 1 }}
            style={[
              styles.buttonFace,
              isDiscovery && styles.buttonFaceDiscovery,
              styles.gradientButton,
              isDiscovery && styles.gradientButtonDiscovery,
            ]}
          >
            {busy ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <MaterialIcons name={icon} size={15} color="#FFFFFF" />
                <Text numberOfLines={1} style={styles.gradientButtonText}>
                  {label}
                </Text>
              </>
            )}
          </LinearGradient>
        ) : variant === "message" ? (
          <View
            style={[
              styles.buttonFace,
              isDiscovery && styles.buttonFaceDiscovery,
              styles.messageButton,
              isDiscovery && styles.messageButtonDiscovery,
            ]}
          >
            {busy ? (
              <ActivityIndicator size="small" color={isDiscovery ? "#8B5CF6" : "#8B4FAF"} />
            ) : (
              <>
                <MaterialIcons
                  name={icon}
                  size={15}
                  color={isDiscovery ? "#8B5CF6" : "#8B4FAF"}
                />
                <Text
                  numberOfLines={1}
                  style={[styles.messageButtonText, isDiscovery && styles.messageButtonTextDiscovery]}
                >
                  {label}
                </Text>
              </>
            )}
          </View>
        ) : (
          <View
            style={[
              styles.buttonFace,
              isDiscovery && styles.buttonFaceDiscovery,
              styles.passButton,
              isDiscovery && styles.passButtonDiscovery,
            ]}
          >
            {busy ? (
              <ActivityIndicator size="small" color={isDiscovery ? "#8B5CF6" : "#9A8AAA"} />
            ) : (
              <>
                <MaterialIcons
                  name={icon}
                  size={15}
                  color={isDiscovery ? "#8B5CF6" : "#8C7A9B"}
                />
                <Text
                  numberOfLines={1}
                  style={[styles.passButtonText, isDiscovery && styles.passButtonTextDiscovery]}
                >
                  {label}
                </Text>
              </>
            )}
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

export const ProfileActionRow = React.memo(function ProfileActionRow({
  onPass,
  onLike,
  onMessage,
  passBusy,
  likeBusy,
  messageBusy,
  layout = "profile",
}: ProfileActionRowProps) {
  const isDiscovery = layout === "discovery";
  return (
    <View style={[styles.row, isDiscovery && styles.rowDiscovery]}>
      <CompactActionButton label="Pass" icon="close" onPress={onPass} variant="pass" busy={passBusy} layout={layout} />
      <CompactActionButton label="Like" icon="favorite" onPress={onLike} variant="like" busy={likeBusy} layout={layout} />
      <CompactActionButton label="Message" icon="chat-bubble-outline" onPress={onMessage} variant="message" busy={messageBusy} layout={layout} />
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 10,
  },
  rowDiscovery: {
    gap: 7,
  },
  buttonSlot: {
    flex: 1,
    minWidth: 0,
  },
  buttonSlotDiscovery: {
    flex: 1,
  },
  buttonPressable: {
    width: "100%",
    borderRadius: 16,
  },
  buttonFace: {
    minHeight: 48,
    borderRadius: 16,
    paddingHorizontal: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  buttonFaceDiscovery: {
    minHeight: 44,
    borderRadius: 15,
    gap: 4,
  },
  gradientButton: {
    shadowColor: "#D35D9E",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 5,
  },
  gradientButtonDiscovery: {
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 2,
  },
  gradientButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
    flexShrink: 1,
  },
  messageButton: {
    borderWidth: 1,
    borderColor: "rgba(190,151,215,0.46)",
    backgroundColor: "rgba(255,255,255,0.76)",
    shadowColor: "#C78BE2",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 2,
  },
  messageButtonDiscovery: {
    backgroundColor: "#FFFFFF",
    borderColor: "#8B5CF6",
    borderWidth: 1.5,
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  messageButtonTextDiscovery: {
    color: "#8B5CF6",
  },
  messageButtonText: {
    color: "#8B4FAF",
    fontSize: 12,
    fontWeight: "700",
    flexShrink: 1,
  },
  passButton: {
    borderWidth: 1,
    borderColor: "rgba(201,185,214,0.36)",
    backgroundColor: "rgba(255,255,255,0.64)",
  },
  passButtonDiscovery: {
    backgroundColor: "#FFFFFF",
    borderColor: "#8B5CF6",
    borderWidth: 1.5,
  },
  passButtonTextDiscovery: {
    color: "#8B5CF6",
  },
  passButtonText: {
    color: "#8C7A9B",
    fontSize: 12,
    fontWeight: "700",
    flexShrink: 1,
  },
});
