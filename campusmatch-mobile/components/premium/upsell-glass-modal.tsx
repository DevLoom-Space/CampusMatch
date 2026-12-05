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
import { MaterialIcons } from "@expo/vector-icons";
import { SolidSurface } from "@/components/ui/solid-surface";
import { LinearGradient } from "expo-linear-gradient";
import { GlassCard } from "@/components/ui/glass-card";
import { AppPalette } from "@/constants/palette";

type UpsellGlassModalProps = {
  visible: boolean;
  title: string;
  description: string;
  icon?: keyof typeof MaterialIcons.glyphMap;
  featureType?: string;
  primaryCtaText: string;
  secondaryCtaText: string;
  onPrimaryAction: () => void;
  onSecondaryAction: () => void;
  onRequestClose: () => void;
  children?: React.ReactNode;
};

export function UpsellGlassModal({
  visible,
  title,
  description,
  icon = "workspace-premium",
  featureType = "Premium feature",
  primaryCtaText,
  secondaryCtaText,
  onPrimaryAction,
  onSecondaryAction,
  onRequestClose,
  children,
}: UpsellGlassModalProps) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(16)).current;
  const scale = useRef(new Animated.Value(0.95)).current;

  useEffect(() => {
    if (!visible) {
      opacity.setValue(0);
      translateY.setValue(16);
      scale.setValue(0.95);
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
        stiffness: 240,
        mass: 0.9,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        damping: 17,
        stiffness: 240,
        mass: 0.9,
        useNativeDriver: true,
      }),
    ]).start();
  }, [opacity, scale, translateY, visible]);

  const badgeText = useMemo(() => featureType.toUpperCase(), [featureType]);

  if (!visible) return null;

  return (
    <Modal transparent animationType="none" visible onRequestClose={onRequestClose}>
      <View style={styles.root} pointerEvents="box-none">
        <Pressable style={styles.backdropPressable} onPress={onRequestClose}>
          {Platform.OS === "ios" ? (
            <SolidSurface intensity={30} tint="light" style={styles.backdropBlur}>
              <View style={styles.backdropTint} />
            </SolidSurface>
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
          pointerEvents="box-none"
        >
          <GlassCard style={[styles.card, styles.cardSolid]} intensity={58}>

            <View style={styles.headerRow}>
              <View style={styles.badgeWrap}>
                <MaterialIcons name="workspace-premium" size={13} color="#7B4B9F" />
                <Text style={styles.badgeText}>{badgeText}</Text>
              </View>
              <Pressable style={styles.closeBtn} onPress={onRequestClose}>
                <MaterialIcons name="close" size={18} color="#5F4E70" />
              </Pressable>
            </View>

            <View style={styles.iconWrap}>
              <LinearGradient
                colors={["#BD72FF", "#F45FA2"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.iconGradient}
              >
                <MaterialIcons name={icon} size={18} color="#FFFFFF" />
              </LinearGradient>
            </View>

            <Text style={styles.title}>{title}</Text>
            <Text style={styles.description}>{description}</Text>

            {children ? <View style={styles.contentSlot}>{children}</View> : null}

            <Pressable onPress={onPrimaryAction} style={styles.primaryBtnWrap}>
              <LinearGradient
                colors={["#BD72FF", "#F45F7A"]}
                start={{ x: 0, y: 0.2 }}
                end={{ x: 1, y: 1 }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>{primaryCtaText}</Text>
              </LinearGradient>
            </Pressable>

            <Pressable style={styles.secondaryBtn} onPress={onSecondaryAction}>
              <Text style={styles.secondaryBtnText}>{secondaryCtaText}</Text>
            </Pressable>
          </GlassCard>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  backdropPressable: {
    ...StyleSheet.absoluteFillObject,
  },
  backdropBlur: {
    ...StyleSheet.absoluteFillObject,
  },
  backdropAndroidBase: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(247,243,250,0.95)",
  },
  backdropTint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(54,32,72,0.22)",
  },
  cardWrap: {
    width: "100%",
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.84)",
    backgroundColor: "rgba(255,248,254,0.9)",
    paddingHorizontal: 18,
    paddingVertical: 17,
    overflow: "hidden",
    shadowColor: "#B17BCE",
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.24,
    shadowRadius: 24,
    elevation: 11,
  },
  cardSolid: {
    backgroundColor: AppPalette.background.surfaceSolid,
    borderColor: AppPalette.neutral.borderSubtle,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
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
    marginBottom: 10,
  },
  badgeWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(208,180,230,0.65)",
    backgroundColor: "rgba(255,255,255,0.72)",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  badgeText: {
    color: "#7B4B9F",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.35,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "rgba(228,210,242,0.92)",
    backgroundColor: "rgba(255,255,255,0.85)",
    alignItems: "center",
    justifyContent: "center",
  },
  iconWrap: {
    alignItems: "center",
    marginBottom: 10,
  },
  iconGradient: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#D16BAE",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.32,
    shadowRadius: 10,
    elevation: 5,
  },
  title: {
    color: "#2D1A36",
    textAlign: "center",
    fontSize: 21,
    lineHeight: 26,
    fontWeight: "800",
  },
  description: {
    marginTop: 8,
    color: "#6F5D7D",
    textAlign: "center",
    fontSize: 13,
    lineHeight: 19,
  },
  contentSlot: {
    marginTop: 12,
  },
  primaryBtnWrap: {
    marginTop: 14,
    borderRadius: 14,
    overflow: "hidden",
    shadowColor: "#BD72FF",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 7,
  },
  primaryBtn: {
    minHeight: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  secondaryBtn: {
    marginTop: 9,
    minHeight: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: {
    color: "#756482",
    fontSize: 13,
    fontWeight: "700",
  },
});
