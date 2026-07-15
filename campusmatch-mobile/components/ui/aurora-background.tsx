import React from "react";
import { View, StyleSheet, ViewStyle } from "react-native";
import { THEME_BG } from "@/constants/palette";

type AuroraVariant = "romantic" | "chat" | "calm";

type AuroraBackgroundProps = {
  children: React.ReactNode;
  style?: ViewStyle;
  variant?: AuroraVariant;
};

export function AuroraBackground({ children, style, variant = "romantic" }: AuroraBackgroundProps) {
  void variant;

  return (
    <View style={[styles.container, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME_BG,
  },
});
