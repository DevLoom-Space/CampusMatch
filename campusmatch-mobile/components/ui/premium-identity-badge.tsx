import React from "react";
import { StyleSheet, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";

type PremiumIdentityBadgeProps = {
  size?: number;
};

export function PremiumIdentityBadge({
  size = 72,
}: PremiumIdentityBadgeProps) {
  const outerSize = size;
  const middleSize = Math.max(size - 8, 24);
  const innerSize = Math.max(size - 20, 20);
  const iconSize = Math.max(16, Math.round(size * 0.3));

  return (
    <View
      style={[
        styles.shadowWrap,
        {
          width: outerSize,
          height: outerSize,
          borderRadius: outerSize / 2,
        },
      ]}
    >
      <LinearGradient
        colors={["#F7EACD", "#D1A95D", "#AA7D34"]}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={[
          styles.outerRing,
          {
            width: outerSize,
            height: outerSize,
            borderRadius: outerSize / 2,
          },
        ]}
      >
        <View
          style={[
            styles.middleRing,
            {
              width: middleSize,
              height: middleSize,
              borderRadius: middleSize / 2,
            },
          ]}
        >
          <LinearGradient
            colors={["#FFF8EC", "#ECD3A0"]}
            start={{ x: 0.2, y: 0.1 }}
            end={{ x: 1, y: 1 }}
            style={[
              styles.innerCore,
              {
                width: innerSize,
                height: innerSize,
                borderRadius: innerSize / 2,
              },
            ]}
          >
            <View style={styles.shine} />
            <MaterialIcons
              name="workspace-premium"
              size={iconSize}
              color="#A7792E"
            />
          </LinearGradient>
        </View>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  shadowWrap: {
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "rgba(200,161,91,0.42)",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.46,
    shadowRadius: 14,
    elevation: 8,
  },
  outerRing: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
  },
  middleRing: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.66)",
  },
  innerCore: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  shine: {
    position: "absolute",
    top: 6,
    left: 8,
    width: "42%",
    height: "26%",
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.34)",
    transform: [{ rotate: "-18deg" }],
  },
});
