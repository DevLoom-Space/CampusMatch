import React, { useEffect, useMemo, useRef } from "react";
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type ProfileViewPremiumModalProps = {
  visible: boolean;
  title: string;
  subtitle: string;
  supportLine?: string | null;
  viewerFirstName?: string | null;
  viewerCampus?: string | null;
  teaserLine?: string | null;
  onClose: () => void;
  onUpgrade: () => void;
};

export function ProfileViewPremiumModal({
  visible,
  title,
  subtitle,
  supportLine,
  viewerFirstName,
  viewerCampus,
  teaserLine,
  onClose,
  onUpgrade,
}: ProfileViewPremiumModalProps) {
  const insets = useSafeAreaInsets();
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(18)).current;
  const scale = useRef(new Animated.Value(0.95)).current;
  const ctaPulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      opacity.setValue(0);
      translateY.setValue(18);
      scale.setValue(0.95);
      ctaPulse.stopAnimation();
      ctaPulse.setValue(0);
      return;
    }

    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        damping: 16,
        stiffness: 220,
        mass: 0.9,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        damping: 17,
        stiffness: 220,
        mass: 0.9,
        useNativeDriver: true,
      }),
    ]).start();

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(ctaPulse, {
          toValue: 1,
          duration: 1400,
          useNativeDriver: true,
        }),
        Animated.timing(ctaPulse, {
          toValue: 0,
          duration: 1400,
          useNativeDriver: true,
        }),
      ])
    );
    pulseLoop.start();

    return () => {
      pulseLoop.stop();
      ctaPulse.stopAnimation();
    };
  }, [ctaPulse, opacity, scale, translateY, visible]);

  const viewerLabel = useMemo(() => {
    const name = viewerFirstName?.trim();
    return name || "Someone";
  }, [viewerFirstName]);

  const teaserAvatarInitial = useMemo(
    () => viewerLabel.charAt(0).toUpperCase() || "?",
    [viewerLabel]
  );

  const pulseStyle = useMemo(
    () => ({
      transform: [
        {
          scale: ctaPulse.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 1.025],
          }),
        },
      ],
    }),
    [ctaPulse]
  );

  if (!visible) {
    return null;
  }

  return (
    <Modal transparent animationType="none" visible onRequestClose={onClose}>
      <View
        style={[
          styles.root,
          {
            paddingTop: Math.max(insets.top, 24),
            paddingBottom: Math.max(insets.bottom, 20),
          },
        ]}
      >
        <Pressable style={styles.backdropPressable} onPress={onClose}>
          {Platform.OS === "ios" ? (
            <View style={styles.backdropBlur}>
              <View style={styles.backdropTint} />
            </View>
          ) : (
            <View style={styles.backdropBlur}>
              <View style={styles.backdropAndroidBase} />
              <View style={styles.backdropTint} />
            </View>
          )}
        </Pressable>

        <Animated.View
          style={[
            styles.cardWrap,
            {
              opacity,
              transform: [{ translateY }, { scale }],
            },
          ]}
        >
          <View style={styles.card}>
            <LinearGradient
              colors={[
                "rgba(255,255,255,0.98)",
                "rgba(251,245,255,0.96)",
                "rgba(255,240,250,0.93)",
              ]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.surfaceLayer}
            />
            <LinearGradient
              colors={[
                "rgba(188,128,255,0.16)",
                "rgba(245,103,171,0.14)",
                "rgba(255,255,255,0)",
              ]}
              start={{ x: 0.08, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.tintLayer}
            />

            <View style={styles.headerRow}>
              <View style={styles.badgePill}>
                <MaterialIcons
                  name="workspace-premium"
                  size={13}
                  color="#7C4DA3"
                />
                <Text style={styles.badgeText}>PROFILE VIEWERS</Text>
              </View>
              <Pressable style={styles.closeButton} onPress={onClose}>
                <MaterialIcons name="close" size={18} color="#684F7D" />
              </Pressable>
            </View>

            <View style={styles.heroIconWrap}>
              <LinearGradient
                colors={["#C67BFF", "#F45F9D"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.heroIconGradient}
              >
                <Text style={styles.heroEmoji}>👀</Text>
              </LinearGradient>
            </View>

            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
            {supportLine ? (
              <Text style={styles.supportLine}>{supportLine}</Text>
            ) : null}

            <View style={styles.teaserCard}>
              <View style={styles.teaserAvatarShell}>
                <LinearGradient
                  colors={["#D995FF", "#F68CB7"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.teaserAvatarGradient}
                />
                <Text style={styles.teaserAvatarInitial}>
                  {teaserAvatarInitial}
                </Text>
                <View style={styles.teaserAvatarBlur} />
              </View>

              <View style={styles.teaserBody}>
                <View style={styles.teaserTitleRow}>
                  <Text style={styles.teaserName}>{viewerLabel}</Text>
                  <View style={styles.lockPill}>
                    <MaterialIcons name="lock-outline" size={12} color="#8B4FA9" />
                    <Text style={styles.lockPillText}>Hidden until Premium</Text>
                  </View>
                </View>
                <Text style={styles.teaserLine}>
                  {teaserLine?.trim() || "viewed your profile"}
                </Text>
                {viewerCampus ? (
                  <View style={styles.campusPill}>
                    <MaterialIcons name="school" size={12} color="#7A4A9E" />
                    <Text style={styles.campusPillText}>
                      Someone from {viewerCampus}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>

            <Animated.View style={[styles.primaryButtonWrap, pulseStyle]}>
              <Pressable onPress={onUpgrade}>
                <LinearGradient
                  colors={["#FF85B0", "#F365A2", "#E34F94"]}
                  start={{ x: 0, y: 0.15 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.primaryButton}
                >
                  <Text style={styles.primaryButtonText}>Reveal now ✨</Text>
                </LinearGradient>
              </Pressable>
            </Animated.View>

            <Pressable style={styles.secondaryButton} onPress={onClose}>
              <Text style={styles.secondaryButtonText}>Maybe later</Text>
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  backdropPressable: {
    ...StyleSheet.absoluteFillObject,
  },
  backdropBlur: {
    ...StyleSheet.absoluteFillObject,
  },
  backdropAndroidBase: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(246,241,250,0.95)",
  },
  backdropTint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(67,36,97,0.22)",
  },
  cardWrap: {
    width: "100%",
  },
  card: {
    overflow: "hidden",
    borderRadius: 28,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.82)",
    backgroundColor: "rgba(255,250,254,0.9)",
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 18,
    shadowColor: "#BA73D7",
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.2,
    shadowRadius: 28,
    elevation: 14,
  },
  surfaceLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  tintLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  badgePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(226,204,241,0.9)",
    backgroundColor: "rgba(255,255,255,0.72)",
  },
  badgeText: {
    color: "#7C4DA3",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.35,
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(234,217,244,0.9)",
    backgroundColor: "rgba(255,255,255,0.78)",
  },
  heroIconWrap: {
    alignItems: "center",
    marginTop: 14,
  },
  heroIconGradient: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#E66CAB",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.26,
    shadowRadius: 16,
    elevation: 8,
  },
  heroEmoji: {
    fontSize: 34,
  },
  title: {
    marginTop: 16,
    color: "#2A1837",
    fontSize: 25,
    lineHeight: 30,
    textAlign: "center",
    fontWeight: "800",
  },
  subtitle: {
    marginTop: 10,
    color: "#695B77",
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
  },
  supportLine: {
    marginTop: 10,
    color: "#8A5CAC",
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
    fontWeight: "700",
  },
  teaserCard: {
    marginTop: 18,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(231,210,243,0.92)",
    backgroundColor: "rgba(255,255,255,0.62)",
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  teaserAvatarShell: {
    width: 68,
    height: 68,
    borderRadius: 34,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.85)",
  },
  teaserAvatarGradient: {
    ...StyleSheet.absoluteFillObject,
  },
  teaserAvatarInitial: {
    color: "#FFFFFF",
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  teaserAvatarBlur: {
    ...StyleSheet.absoluteFillObject,
  },
  teaserBody: {
    flex: 1,
    gap: 6,
  },
  teaserTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  teaserName: {
    color: "#291A33",
    fontSize: 17,
    fontWeight: "800",
  },
  lockPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(211,181,236,0.84)",
    backgroundColor: "rgba(252,245,255,0.88)",
  },
  lockPillText: {
    color: "#8B4FA9",
    fontSize: 11,
    fontWeight: "700",
  },
  teaserLine: {
    color: "#6B5A79",
    fontSize: 14,
    lineHeight: 20,
  },
  campusPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(242,232,250,0.92)",
    borderWidth: 1,
    borderColor: "rgba(218,191,237,0.92)",
  },
  campusPillText: {
    color: "#7A4A9E",
    fontSize: 12,
    fontWeight: "700",
  },
  primaryButtonWrap: {
    marginTop: 18,
    borderRadius: 18,
    shadowColor: "#EE6DA7",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 8,
  },
  primaryButton: {
    minHeight: 54,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  secondaryButton: {
    minHeight: 42,
    marginTop: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryButtonText: {
    color: "#756583",
    fontSize: 14,
    fontWeight: "700",
  },
});
