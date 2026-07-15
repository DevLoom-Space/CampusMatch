import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";
import { MaterialIcons, MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { THEME_BG } from "@/constants/palette";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { getMe } from "@/src/api/auth";
import { getProfile } from "@/src/api/profile";
import { getPremiumPlansForUser , PremiumPlan } from "@/src/subscriptions/plans";
import { goBackOrFallback } from "@/src/navigation/go-back";

// Render GlassCard as a plain View here to remove glass effects in premium screens
const GlassCard = ({ children, style }: { children?: any; style?: any }) => (
  <View style={style}>{children}</View>
);

export default function PremiumScreen() {
  const insets = useSafeAreaInsets();
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [isVerified, setIsVerified] = useState(false);
  const [firstName, setFirstName] = useState("CampusMatch");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const loadStatus = async () => {
      try {
        const [meResult, profileResult] = await Promise.allSettled([getMe(), getProfile()]);

        if (cancelled) return;

        const me = meResult.status === "fulfilled" ? meResult.value : null;
        const profile = profileResult.status === "fulfilled" ? profileResult.value : null;

        setIsVerified(!!me?.is_verified);
        const fullName = String(profile?.full_name || "").trim();
        const nextFirstName = fullName ? fullName.split(" ")[0] : "CampusMatch";
        setFirstName(nextFirstName);
        setAvatarUrl(profile?.avatar_image_url || null);
      } catch (error: any) {
        console.log("PREMIUM STATUS ERROR:", error?.response?.data || error.message);
      } finally {
        if (!cancelled) setLoadingStatus(false);
      }
    };

    void loadStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  const activePlans = useMemo<PremiumPlan[]>(() => getPremiumPlansForUser(isVerified), [isVerified]);

  const handleOpenCheckout = useCallback((planCode: PremiumPlan["plan_code"]) => {
    router.push({
      pathname: "/premium-checkout",
      params: { planCode },
    } as any);
  }, []);

  return (
    <AuroraBackground variant="romantic">
      <ScrollView
        style={styles.container}
        contentContainerStyle={[styles.content, { paddingTop: Math.max(insets.top + 8, 18) }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topBar}>
          <Pressable
            style={styles.iconButton}
            onPress={() =>
              goBackOrFallback({
                signedInFallback: "/(tabs)/profile",
                signedOutFallback: "/login",
              })
            }
            hitSlop={{ top: 14, right: 14, bottom: 14, left: 14 }}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <MaterialIcons name="arrow-back" size={20} color="#6E4E83" />
          </Pressable>
          <View style={styles.topBadgePill}>
            <MaterialIcons name="workspace-premium" size={14} color="#8B5AA7" />
            <Text style={styles.topBadgeText}>CampusMatch Premium</Text>
          </View>
          <View style={styles.iconButtonGhost} />
        </View>

        <GlassCard style={[styles.heroCard, styles.cardSolid]}>
          <LinearGradient
            colors={["rgba(255,255,255,0.86)", "rgba(252,245,255,0.8)", "rgba(255,239,250,0.74)"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroGlow}
          />

          <View style={styles.avatarOuter}>
            <LinearGradient
              colors={["#B88DFF", "#F396C5", "#FFFFFF"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.avatarRing}
            >
              {avatarUrl ? (
                <Image source={{ uri: avatarUrl }} style={styles.avatarImage} />
              ) : (
                <LinearGradient
                  colors={["#9E6CFF", "#E56AAE"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.avatarImage, styles.avatarFallback]}
                >
                  <Text style={styles.avatarFallbackText}>{firstName.charAt(0).toUpperCase()}</Text>
                </LinearGradient>
              )}
            </LinearGradient>
          </View>

          <View style={styles.statusRow}>
            {isVerified ? <VerifiedBadge variant="campus" size={15} /> : null}
            <View style={styles.premiumMiniPill}>
              <MaterialIcons name="workspace-premium" size={13} color="#A85EB6" />
              <Text style={styles.premiumMiniPillText}>Premium</Text>
            </View>
          </View>

          <Text style={styles.title}>{firstName}, unlock full CampusMatch Premium</Text>
          <Text style={styles.subtitle}>
            {isVerified
              ? "Verified pricing is unlocked for you. Keep your dating momentum with the full premium experience."
              : "Go beyond the free experience with stronger visibility, discovery power, and richer chat access."}
          </Text>

          <Text style={styles.ruleHint}>
            Basic chat on free still works by backend rules: verified users can chat with verified users (up to 3 messages per match), and non-verified users can chat when both users follow each other.
          </Text>

          <Text style={styles.tapHint}>Tap any plan to open the payment page.</Text>

          {loadingStatus ? <ActivityIndicator style={styles.statusLoader} color="#9B527A" /> : null}
        </GlassCard>

        {activePlans.map((plan, index) => {
          const isFeatured = plan.label === "7 days";
          const cardStyle = isFeatured
            ? ({ ...styles.planCard, ...styles.planCardFeatured } as const)
            : styles.planCard;
          return (
            <Pressable
              key={`${plan.label}-${plan.price}`}
              onPress={() => handleOpenCheckout(plan.plan_code)}
              style={({ pressed }) => [
                styles.planCardPressable,
                pressed && styles.planCardPressed,
              ]}
            >
              <GlassCard
                style={[cardStyle, styles.cardSolid]}
                    >
                <LinearGradient
                  colors={
                    isFeatured
                      ? ["rgba(255,247,254,0.78)", "rgba(248,236,255,0.76)"]
                      : ["rgba(255,255,255,0.72)", "rgba(252,246,255,0.64)"]
                  }
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.planCardGlow}
                />

                <View style={styles.planHead}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.planTitle}>{plan.label}</Text>
                    <Text style={styles.planPrice}>{plan.price}</Text>
                  </View>
                  <View style={styles.planHeadRight}>
                    {isFeatured ? (
                      <View style={styles.recommendedPill}>
                        <MaterialIcons name="auto-awesome" size={13} color="#8A4FA9" />
                        <Text style={styles.recommendedText}>Popular</Text>
                      </View>
                    ) : null}
                    <MaterialIcons name="chevron-right" size={20} color="#7A8A96" />
                  </View>
                </View>

                <View style={styles.planPerksWrap}>
                  {plan.perks.map((perk) => (
                    <View key={`${plan.label}-${perk}`} style={styles.benefitRow}>
                      <MaterialIcons name="check-circle" size={16} color="#46A67B" />
                      <Text style={styles.benefitText}>{perk}</Text>
                    </View>
                  ))}
                </View>

                {index === 0 ? (
                  <Text style={styles.planMeta}>Great for trying Premium without a long commitment.</Text>
                ) : null}
              </GlassCard>
            </Pressable>
          );
        })}

        {!isVerified ? (
          <Pressable style={styles.verifyLinkCard} onPress={() => router.push("/verify-campus")}> 
            <MaterialIcons name="verified-user" size={15} color="#6439BA" />
            <Text style={styles.verifyLinkText}>Verify campus to unlock lower Premium rates</Text>
          </Pressable>
        ) : null}

        <Pressable
          style={styles.primaryButtonOuter}
          onPress={() => handleOpenCheckout("7d")}
        >
          <LinearGradient
            colors={["#1F9D63", "#14704A"]}
            start={{ x: 0, y: 0.2 }}
            end={{ x: 1, y: 1 }}
            style={styles.primaryButton}
          >
            <MaterialCommunityIcons name="cellphone-arrow-down" size={18} color="#FFFFFF" />
            <Text style={styles.primaryButtonText}>Continue to payment</Text>
          </LinearGradient>
        </Pressable>

        <Pressable
          style={styles.secondaryButton}
          onPress={() =>
            goBackOrFallback({
              signedInFallback: "/(tabs)/profile",
              signedOutFallback: "/login",
            })
          }
        >
          <Text style={styles.secondaryButtonText}>Maybe later</Text>
        </Pressable>
      </ScrollView>

    </AuroraBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME_BG,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 30,
    gap: 12,
    backgroundColor: THEME_BG,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 2,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.76)",
    backgroundColor: "rgba(255,255,255,0.54)",
    alignItems: "center",
    justifyContent: "center",
  },
  iconButtonGhost: {
    width: 38,
    height: 38,
  },
  topBadgePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.82)",
    backgroundColor: "rgba(255,255,255,0.58)",
  },
  topBadgeText: {
    color: "#7B4B9F",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.35,
  },
  heroCard: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.78)",
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: "rgba(255,255,255,0.5)",
    overflow: "hidden",
    alignItems: "center",
  },
  cardSolid: {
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
  heroGlow: {
    ...StyleSheet.absoluteFillObject,
  },
  avatarOuter: {
    width: 116,
    height: 116,
    borderRadius: 58,
    backgroundColor: "rgba(213,171,255,0.26)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  avatarRing: {
    width: 106,
    height: 106,
    borderRadius: 53,
    padding: 4,
  },
  avatarImage: {
    width: "100%",
    height: "100%",
    borderRadius: 50,
  },
  avatarFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  avatarFallbackText: {
    color: "#FFFFFF",
    fontSize: 30,
    fontWeight: "800",
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  premiumMiniPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.76)",
    backgroundColor: "rgba(255,255,255,0.54)",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  premiumMiniPillText: {
    color: "#8B4F9B",
    fontSize: 11,
    fontWeight: "800",
  },
  title: {
    color: "#2D1A36",
    fontSize: 28,
    fontWeight: "900",
    lineHeight: 34,
    letterSpacing: -0.4,
    textAlign: "center",
  },
  subtitle: {
    marginTop: 8,
    color: "#6E5E79",
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  ruleHint: {
    marginTop: 8,
    color: "#7B6686",
    fontSize: 11,
    lineHeight: 15,
    textAlign: "center",
    fontWeight: "700",
  },
  tapHint: {
    marginTop: 8,
    color: "#31735A",
    fontSize: 12,
    lineHeight: 16,
    textAlign: "center",
    fontWeight: "800",
  },
  statusLoader: {
    marginTop: 10,
  },
  planCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.78)",
    backgroundColor: "rgba(255,255,255,0.5)",
    padding: 14,
    overflow: "hidden",
  },
  planCardFeatured: {
    borderColor: "rgba(218,132,198,0.6)",
    shadowColor: "#E66AB3",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 5,
  },
  planCardGlow: {
    ...StyleSheet.absoluteFillObject,
  },
  planHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  planTitle: {
    color: "#8B4C76",
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  planPrice: {
    marginTop: 4,
    color: "#2D1A36",
    fontSize: 25,
    fontWeight: "900",
  },
  recommendedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.76)",
    backgroundColor: "rgba(255,255,255,0.58)",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  recommendedText: {
    color: "#8A4FA9",
    fontSize: 11,
    fontWeight: "800",
  },
  planPerksWrap: {
    marginTop: 8,
    gap: 7,
  },
  benefitRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  benefitText: {
    color: "#2D1A36",
    fontSize: 13,
    fontWeight: "600",
    flex: 1,
  },
  planCardPressable: {
    overflow: "hidden",
    borderRadius: 18,
  },
  planCardSelected: {
    borderColor: "#FF7CA8",
    shadowColor: "#FF7CA8",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  planCardPressed: {
    opacity: 0.85,
  },
  planHeadRight: {
    flexDirection: "column",
    alignItems: "flex-end",
    gap: 8,
  },
  selectedCheckmark: {
    width: 32,
    height: 32,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 16,
    backgroundColor: "rgba(255, 124, 168, 0.1)",
  },
  planMeta: {
    marginTop: 8,
    color: "#6E5E79",
    fontSize: 12,
    fontWeight: "600",
  },
  verifyLinkCard: {
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "rgba(124,58,237,0.3)",
    backgroundColor: "rgba(124,58,237,0.12)",
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
  },
  verifyLinkText: {
    color: "#5B35B6",
    fontSize: 13,
    fontWeight: "700",
  },
  primaryButtonOuter: {
    marginTop: 4,
    borderRadius: 16,
    overflow: "hidden",
    shadowColor: "#D456A2",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 8,
  },
  primaryButton: {
    borderRadius: 16,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
  secondaryButton: {
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.76)",
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.54)",
  },
  secondaryButtonText: {
    color: "#7A4B69",
    fontSize: 14,
    fontWeight: "700",
  },
});
