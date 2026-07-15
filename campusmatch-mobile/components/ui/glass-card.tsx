import React from "react";
import { View, StyleSheet, ViewStyle } from "react-native";
import { AppPalette } from "@/constants/palette";

type GlassCardProps = {
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  intensity?: number;
  useBlur?: boolean;
};

// For the Layered Signature rollout we render a solid, non-blurred card everywhere.
// This preserves the existing `GlassCard` API while removing translucent blur visuals.
export function GlassCard({ children, style }: GlassCardProps) {
  return <View style={[styles.card, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 15,
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
    backgroundColor: AppPalette.background.surfaceSolid,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    overflow: "hidden",
  },
});