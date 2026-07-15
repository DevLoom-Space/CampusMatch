import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { SettingsScreenShell, SETTINGS_COLORS } from "./_components";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { getMe } from "@/src/api/auth";
import { getProfile } from "@/src/api/profile";
import {
  BASIC_NON_VERIFIED_BENEFITS,
  BASIC_VERIFIED_BENEFITS,
  NON_VERIFIED_PREMIUM_PLANS,
  VERIFIED_PREMIUM_PLANS,
} from "@/src/subscriptions/plans";

function BenefitList({ benefits }: { benefits: string[] }) {
  return (
    <View style={styles.benefitsListWrap}>
      {benefits.map((benefit) => (
        <View key={benefit} style={styles.benefitRow}>
          <MaterialIcons name="check" size={18} color="#4DAE78" />
          <Text style={styles.benefitText}>{benefit}</Text>
        </View>
      ))}
    </View>
  );
}

function PlanColumn({
  title,
  price,
  perks,
}: {
  title: string;
  price: string;
  perks: string[];
}) {
  return (
    <View style={styles.planColumn}>
      <Text style={styles.planTitle}>{title}</Text>
      <Text style={styles.planPrice}>{price}</Text>
      {perks.map((perk) => (
        <View key={`${title}-${perk}`} style={styles.perkRow}>
          <MaterialIcons name="check" size={16} color="#4DAE78" />
          <Text style={styles.perkText}>{perk}</Text>
        </View>
      ))}
    </View>
  );
}

export default function CampusVerifiedScreen() {
  const { verified, campus } = useLocalSearchParams<{ verified?: string; campus?: string }>();
  const [loading, setLoading] = useState(true);
  const [displayName, setDisplayName] = useState("Friend");
  const [isVerified, setIsVerified] = useState(verified === "1");
  const [isPremium, setIsPremium] = useState(false);
  const [campusName, setCampusName] = useState<string | null>(campus || null);

  useEffect(() => {
    const hydrate = async () => {
      try {
        const [me, profile] = await Promise.all([getMe(), getProfile()]);
        setIsVerified(!!me.is_verified);
        setIsPremium(!!me.is_premium);
        setCampusName(me.campus || campus || null);

        const firstName = (profile.full_name || "").trim().split(" ")[0];
        if (firstName) setDisplayName(firstName);
      } catch (error: any) {
        console.log("CAMPUS VERIFIED SETTINGS ERROR:", error?.response?.data || error.message);
      } finally {
        setLoading(false);
      }
    };

    hydrate();
  }, [campus]);

  const heroText = useMemo(() => {
    if (isVerified) {
      return `${displayName}, your account is verified${campusName ? ` for ${campusName}` : ""}.`;
    }
    return `${displayName}, verify your account for more trust, better chat access, and premium savings.`;
  }, [displayName, isVerified, campusName]);

  return (
    <SettingsScreenShell title="Campus Verified">
      <View style={styles.heroCard}>
        <View style={styles.heroStatusRow}>
          <Text style={styles.heroTitle}>Account Status</Text>
          <View style={styles.badgesWrap}>
            {isVerified ? <VerifiedBadge variant="campus" size={15} /> : null}
            {isPremium ? <VerifiedBadge variant="premium" size={15} /> : null}
          </View>
        </View>
        <Text style={styles.heroBody}>{heroText}</Text>
        {loading ? <ActivityIndicator style={styles.loader} color={SETTINGS_COLORS.primary} /> : null}

        {!isVerified ? (
          <Pressable style={styles.primaryButton} onPress={() => router.push("/verify-campus") as any}>
            <Text style={styles.primaryButtonText}>Verify campus now</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeadingRow}>
          <VerifiedBadge variant="campus" size={15} />
          <Text style={styles.sectionTitle}>Basic Verified (Free)</Text>
        </View>
        <BenefitList benefits={BASIC_VERIFIED_BENEFITS} />
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeadingRow}>
          <MaterialIcons name="person-outline" size={16} color="#7A6B8C" />
          <Text style={styles.sectionTitle}>Basic Non-Verified</Text>
        </View>
        <BenefitList benefits={BASIC_NON_VERIFIED_BENEFITS} />
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeadingRow}>
          <VerifiedBadge variant="premium" size={15} />
          <Text style={styles.sectionTitle}>Verified Premium Plans</Text>
        </View>
        <View style={styles.planListWrap}>
          {VERIFIED_PREMIUM_PLANS.map((plan) => (
            <PlanColumn key={`verified-${plan.label}`} title={plan.label} price={plan.price} perks={plan.perks} />
          ))}
        </View>
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeadingRow}>
          <MaterialIcons name="workspace-premium" size={16} color="#9CA3AF" />
          <Text style={styles.sectionTitle}>Non-Verified Premium Plans</Text>
        </View>
        <View style={styles.planListWrap}>
          {NON_VERIFIED_PREMIUM_PLANS.map((plan) => (
            <PlanColumn
              key={`non-verified-${plan.label}`}
              title={plan.label}
              price={plan.price}
              perks={plan.perks}
            />
          ))}
        </View>
      </View>

      <Pressable style={styles.secondaryButton} onPress={() => router.push("/premium") as any}>
        <Text style={styles.secondaryButtonText}>Go to premium checkout</Text>
      </Pressable>

      <View style={styles.helperCard}>
        <Text style={styles.helperText}>
          Verified users pay less for premium and unlock smoother trust-based messaging.
        </Text>
      </View>
    </SettingsScreenShell>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.border,
    backgroundColor: SETTINGS_COLORS.surface,
    padding: 14,
  },
  heroStatusRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  heroTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 17,
    fontWeight: "800",
  },
  badgesWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  heroBody: {
    marginTop: 8,
    color: SETTINGS_COLORS.lightText,
    fontSize: 14,
    lineHeight: 20,
  },
  loader: {
    marginTop: 10,
  },
  primaryButton: {
    marginTop: 12,
    borderRadius: 10,
    backgroundColor: "#7C3AED",
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  sectionCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.border,
    backgroundColor: "rgba(255,255,255,0.52)",
    padding: 12,
  },
  sectionHeadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  sectionTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 15,
    fontWeight: "800",
  },
  benefitsListWrap: {
    gap: 8,
  },
  benefitRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  benefitText: {
    color: SETTINGS_COLORS.text,
    fontSize: 13,
    flex: 1,
  },
  planListWrap: {
    gap: 10,
  },
  planColumn: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.74)",
    backgroundColor: "rgba(255,255,255,0.64)",
    padding: 10,
    gap: 6,
  },
  planTitle: {
    color: "#6D4F83",
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  planPrice: {
    color: SETTINGS_COLORS.text,
    fontSize: 20,
    fontWeight: "800",
  },
  perkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  perkText: {
    color: SETTINGS_COLORS.text,
    fontSize: 13,
    flex: 1,
  },
  secondaryButton: {
    borderRadius: 12,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(124,58,237,0.12)",
    borderWidth: 1,
    borderColor: "rgba(124,58,237,0.26)",
  },
  secondaryButtonText: {
    color: "#5B35B6",
    fontSize: 14,
    fontWeight: "800",
  },
  helperCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.68)",
    backgroundColor: "rgba(255,255,255,0.5)",
    padding: 10,
  },
  helperText: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  title: {
    marginTop: 10,
    color: SETTINGS_COLORS.text,
    fontSize: 20,
    fontWeight: "700",
  },
});
