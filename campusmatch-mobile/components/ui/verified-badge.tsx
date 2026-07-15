import React, { useMemo, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { GlassCard } from "@/components/ui/glass-card";

/**
 * VerifiedBadge
 *
 * variant="campus"  → purple glow badge (campus-verified)
 * variant="premium" → gold glow badge (premium member)
 *
 * Tap to see a glass popup explaining the badge.
 */
type BadgeVariant = "campus" | "premium";

interface VerifiedBadgeProps {
  variant: BadgeVariant;
  size?: number;
}

export function VerifiedBadge({ variant, size = 16 }: VerifiedBadgeProps) {
  const isCampus = variant === "campus";
  const [showInfo, setShowInfo] = useState(false);

  const info = useMemo(
    () =>
      isCampus
        ? {
            title: "🎓 Campus Verified",
            description: "This user verified their university identity.",
          }
        : {
            title: "⭐ Premium",
            description: "This user has an active premium membership.",
          },
    [isCampus]
  );

  const badgeVariantStyle = isCampus ? styles.badgeCampus : styles.badgePremium;
  const iconName = isCampus ? "verified" : "workspace-premium";
  const iconSize = Math.max(11, size - 1);

  return (
    <>
      <Pressable
        onPress={() => setShowInfo(true)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={info.title}
      >
        <View
          style={[
            styles.badge,
            badgeVariantStyle,
            {
              width: size + 4,
              height: size + 4,
              borderRadius: (size + 4) / 2,
            },
          ]}
        >
          <MaterialIcons name={iconName} size={iconSize} color="#FFFFFF" />
        </View>
      </Pressable>

      <Modal
        visible={showInfo}
        transparent
        animationType="fade"
        onRequestClose={() => setShowInfo(false)}
      >
        <Pressable style={styles.popupBackdrop} onPress={() => setShowInfo(false)}>
          <Pressable onPress={() => {}}>
            <GlassCard style={styles.popupCard} intensity={45}>
              <Text style={styles.popupTitle}>{info.title}</Text>
              <Text style={styles.popupDescription}>{info.description}</Text>
            </GlassCard>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    borderWidth: 1.5,
  },
  badgeCampus: {
    backgroundColor: "#7C3AED",
    borderColor: "rgba(220,190,255,0.95)",
    shadowColor: "#7C3AED",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.75,
    shadowRadius: 10,
    elevation: 10,
  },
  badgePremium: {
    backgroundColor: "#D4870A",
    borderColor: "rgba(255,235,150,0.95)",
    shadowColor: "#F4B942",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.72,
    shadowRadius: 10,
    elevation: 10,
  },
  popupBackdrop: {
    flex: 1,
    backgroundColor: "rgba(11,9,18,0.2)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  popupCard: {
    width: "100%",
    maxWidth: 320,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: "rgba(255,255,255,0.55)",
  },
  popupTitle: {
    color: "#2A1A35",
    fontSize: 15,
    fontWeight: "800",
  },
  popupDescription: {
    marginTop: 6,
    color: "#4A3C55",
    fontSize: 13,
    lineHeight: 18,
  },
});
