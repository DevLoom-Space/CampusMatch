import React from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { MaterialCommunityIcons, MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppPalette, DYNAMIC_MESH_BOTTOM_RIGHT, DYNAMIC_MESH_TOP_LEFT_STRONG } from "@/constants/palette";
type WinkoraFeature = {
  title: string;
  description: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
};

const features: WinkoraFeature[] = [
  {
    title: "Break the Ice",
    description: "Get natural conversation starters.",
    icon: "chat-processing-outline",
  },
  {
    title: "Flirty Replies",
    description: "Find playful, charming ways to respond.",
    icon: "heart-outline",
  },
  {
    title: "Keep It Going",
    description: "Get ideas when a conversation slows down.",
    icon: "chat-plus-outline",
  },
  {
    title: "Dating Advice",
    description: "Get thoughtful relationship guidance.",
    icon: "compass-outline",
  },
  {
    title: "Profile Glow-Up",
    description: "Improve your bio and profile presentation.",
    icon: "camera-iris",
  },
  {
    title: "Decode the Vibe",
    description: "Understand tone and social signals without guessing private thoughts.",
    icon: "chat-question-outline",
  },
];

export default function WinkoraScreen() {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={[
          DYNAMIC_MESH_TOP_LEFT_STRONG,
          "rgba(246,243,255,0.94)",
          DYNAMIC_MESH_BOTTOM_RIGHT,
        ]}
        style={StyleSheet.absoluteFillObject}
      />

      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <View>
          <Text style={styles.eyebrow}>CAMPUSMATCH AI</Text>
          <Text style={styles.title}>Winkora</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.introCard}>
          <View style={styles.introIconWrap}>
            <MaterialCommunityIcons
              name="creation"
              size={28}
              color={AppPalette.brand.primary}
            />
          </View>
          <Text style={styles.introTitle}>Meet Winkora</Text>
          <Text style={styles.introDescription}>
            Your little secret to better connections.
          </Text>
          <View style={styles.comingSoonPill}>
            <MaterialIcons name="schedule" size={14} color={AppPalette.brand.primary} />
            <Text style={styles.comingSoonText}>AI experiences coming soon</Text>
          </View>
        </View>

        <View style={styles.featureGrid}>
          {features.map((feature) => (
            <Pressable
              key={feature.title}
              accessibilityRole="button"
              accessibilityLabel={`${feature.title}. Coming soon`}
              onPress={() => undefined}
              style={({ pressed }) => [
                styles.featureCard,
                pressed && styles.featureCardPressed,
              ]}
            >
              <View style={styles.featureIconWrap}>
                <MaterialCommunityIcons
                  name={feature.icon}
                  size={22}
                  color={AppPalette.brand.primary}
                />
              </View>
              <Text style={styles.featureTitle}>{feature.title}</Text>
              <Text style={styles.featureDescription}>{feature.description}</Text>
              <View style={styles.featureStatus}>
                <Text style={styles.featureStatusText}>Coming soon</Text>
                <MaterialIcons
                  name="chevron-right"
                  size={18}
                  color={AppPalette.text.secondary}
                />
              </View>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: AppPalette.background.surfaceSoft,
  },
  header: {
    minHeight: 78,
    paddingHorizontal: 18,
    paddingBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  eyebrow: {
    color: AppPalette.brand.primary,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  title: {
    color: AppPalette.text.primary,
    fontSize: 25,
    fontWeight: "800",
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 110,
  },
  introCard: {
    alignItems: "center",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
    backgroundColor: AppPalette.background.surfaceSolid,
    paddingHorizontal: 18,
    paddingVertical: 22,
  },
  introIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: AppPalette.brand.primarySoft,
  },
  introTitle: {
    marginTop: 10,
    color: AppPalette.text.primary,
    fontSize: 22,
    fontWeight: "800",
  },
  introDescription: {
    marginTop: 4,
    color: AppPalette.text.secondary,
    fontSize: 14,
  },
  comingSoonPill: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    backgroundColor: AppPalette.brand.primarySoft,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  comingSoonText: {
    color: AppPalette.brand.primary,
    fontSize: 12,
    fontWeight: "800",
  },
  featureGrid: {
    marginTop: 14,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 10,
  },
  featureCard: {
    width: "48.5%",
    minHeight: 154,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
    backgroundColor: AppPalette.background.surfaceSolid,
    padding: 13,
  },
  featureCardPressed: {
    opacity: 0.82,
  },
  featureIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: AppPalette.brand.primarySoft,
  },
  featureTitle: {
    marginTop: 9,
    color: AppPalette.text.primary,
    fontSize: 14,
    fontWeight: "800",
  },
  featureDescription: {
    marginTop: 4,
    color: AppPalette.text.secondary,
    fontSize: 12,
    lineHeight: 17,
  },
  featureStatus: {
    marginTop: "auto",
    paddingTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  featureStatusText: {
    color: AppPalette.text.muted,
    fontSize: 11,
    fontWeight: "700",
  },
});
