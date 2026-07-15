import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { PremiumIdentityBadge } from "@/components/ui/premium-identity-badge";
import { getMe, SubscriptionPlan, type MeResponse } from "../../src/api/auth";
import { getProfile, type MyProfile } from "../../src/api/profile";
import { formatHandle } from "@/src/profile/format-handle";
import { SettingsScreenShell } from "./_components";

const PLAN_COLORS = {
  text: "#251A2B",
  mutedText: "#70657E",
  purple: "#7C5EDB",
  purpleDeep: "#5F49B3",
  purpleSoft: "rgba(124,94,219,0.14)",
  purpleBorder: "rgba(124,94,219,0.18)",
  surface: "rgba(255,255,255,0.76)",
  surfaceStrong: "rgba(255,255,255,0.86)",
  line: "rgba(104,91,138,0.12)",
};

function formatPlanDate(isoDate: string | null): string {
  if (!isoDate) return "Not set";
  return new Date(isoDate).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function formatPlanDuration(durationDays: number | null | undefined): string {
  if (!durationDays || durationDays <= 0) {
    return "Flexible access";
  }
  return durationDays === 1 ? "1 day" : `${durationDays} days`;
}

function inferPlanDuration(plan: SubscriptionPlan | null): string {
  if (!plan || plan.plan_code === "free") {
    return "Basic access";
  }

  if (plan.duration_days) {
    return formatPlanDuration(plan.duration_days);
  }

  const source = `${plan.plan_name} ${plan.plan_code}`.toLowerCase();
  const match = source.match(/(\d+)\s*day/);
  if (match) {
    return formatPlanDuration(Number(match[1]));
  }

  return "Premium access";
}

function buildInitials(name: string) {
  const tokens = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  if (!tokens.length) {
    return "CM";
  }

  return tokens.map((token) => token.charAt(0).toUpperCase()).join("");
}

function resolveMemberName(profile: MyProfile | null, me: MeResponse | null) {
  return (
    profile?.full_name?.trim() ||
    formatHandle(me?.display_handle, me?.username) ||
    me?.username?.trim() ||
    "CampusMatch Member"
  );
}

function resolvePlanDisplayName(plan: SubscriptionPlan | null) {
  if (!plan || plan.plan_code === "free") {
    return "Free";
  }

  const planName = plan.plan_name?.trim();
  if (!planName) {
    return "Premium";
  }

  return planName;
}

function resolveCampusPhrase(campus: string | null | undefined) {
  if (!campus) {
    return "your CampusMatch profile";
  }

  return /campus/i.test(campus)
    ? `your ${campus} profile`
    : `your ${campus} campus profile`;
}

const premiumBenefits = [
  {
    icon: "chat-bubble-outline" as const,
    title: "Unlimited messages",
    description: "Keep conversations flowing without basic-plan caps or early cutoffs.",
  },
  {
    icon: "favorite-border" as const,
    title: "See who liked you",
    description: "Reveal incoming interest sooner and move on strong matches faster.",
  },
  {
    icon: "trending-up" as const,
    title: "Boost your profile",
    description: "Turn up your visibility when you want extra discovery momentum.",
  },
  {
    icon: "visibility" as const,
    title: "Priority visibility",
    description: "Show up more confidently in discovery and across premium surfaces.",
  },
  {
    icon: "auto-awesome" as const,
    title: "Weekly AI matches",
    description: "Get curated suggestions designed to feel smarter and more relevant.",
  },
];

export default function SubscriptionScreen() {
  const [plan, setPlan] = useState<SubscriptionPlan | null>(null);
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const [meResult, profileResult] = await Promise.allSettled([
          getMe(),
          getProfile(),
        ]);

        if (cancelled) {
          return;
        }

        const nextMe = meResult.status === "fulfilled" ? meResult.value : null;
        const nextProfile =
          profileResult.status === "fulfilled" ? profileResult.value : null;

        setMe(nextMe);
        setProfile(nextProfile);

        if (nextMe?.subscription_plan) {
          setPlan(nextMe.subscription_plan);
        } else {
          setPlan({
            plan_name: "Free",
            plan_code: "free",
            status: "active",
            ends_at: null,
          });
        }
      } catch {
        if (!cancelled) {
          setPlan({
            plan_name: "Free",
            plan_code: "free",
            status: "active",
            ends_at: null,
          });
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, []);

  const memberName = useMemo(() => resolveMemberName(profile, me), [profile, me]);
  const memberFirstName = useMemo(
    () => memberName.split(" ").filter(Boolean)[0] || "You",
    [memberName]
  );
  const avatarUrl = useMemo(
    () => profile?.avatar_image_url || profile?.photos?.[0]?.image_url || null,
    [profile]
  );
  const campusPhrase = useMemo(
    () => resolveCampusPhrase(me?.campus),
    [me?.campus]
  );
  const isFreePlan = !plan || plan.plan_code === "free";
  const isActivePremium = !isFreePlan && plan?.status === "active";
  const membershipIdentity = isFreePlan ? "CampusMatch Free" : "CampusMatch Premium";
  const planDisplayName = resolvePlanDisplayName(plan);
  const planTerm = inferPlanDuration(plan);
  const expiryDate =
    (!isFreePlan && plan?.ends_at) || me?.subscription_ends_at || null;
  const expiryLabel = !isFreePlan
    ? isActivePremium
      ? "Expires on"
      : "Expired on"
    : "Membership";
  const expiryValue = expiryDate
    ? formatPlanDate(expiryDate)
    : isFreePlan
      ? "Upgrade anytime"
      : "Unavailable";
  const statusLabel = isActivePremium
    ? "Premium active"
    : isFreePlan
      ? "Free access"
      : "Premium expired";
  const membershipSupportCopy = isActivePremium
    ? `Premium access for ${campusPhrase}.`
    : `Upgrade ${campusPhrase} with CampusMatch Premium for priority discovery, unlimited messages, and stronger visibility.`;
  const benefitsTitle = isActivePremium
    ? `What ${membershipIdentity} includes`
    : `What ${membershipIdentity} unlocks`;
  const ctaTitle = isActivePremium
    ? `Manage ${membershipIdentity}`
    : `Start ${membershipIdentity}`;
  const ctaHint = isActivePremium
    ? `${memberFirstName}'s membership settings, billing details, and plan actions live here.`
    : `Choose a paid plan when you want more reach, more messaging room, and stronger discovery momentum.`;
  const reassuranceText = isActivePremium
    ? "Billing changes and renewals stay tied to your CampusMatch membership flow."
    : "You can review plan options before committing, then manage everything from one place.";

  if (loading) {
    return (
      <SettingsScreenShell title="Account Plan">
        <View style={styles.center}>
          <ActivityIndicator size="small" color={PLAN_COLORS.purple} />
        </View>
      </SettingsScreenShell>
    );
  }

  return (
    <SettingsScreenShell title="Account Plan">
      <LinearGradient
        colors={[
          "rgba(248,246,255,0.98)",
          "rgba(240,235,255,0.96)",
          "rgba(255,255,255,0.92)",
        ]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.heroCard}
      >
        <View style={styles.heroAccentLine} />

        <View style={styles.heroTopRow}>
          <View style={styles.identityPill}>
            <MaterialIcons
              name="badge"
              size={13}
              color={PLAN_COLORS.purpleDeep}
            />
            <Text style={styles.identityPillText}>Membership identity</Text>
          </View>

          {me?.campus ? (
            <Text style={styles.campusText} numberOfLines={1}>
              {me.campus}
            </Text>
          ) : null}
        </View>

        <View style={styles.memberRow}>
          <View style={styles.memberPrimary}>
            <View style={styles.avatarShell}>
              {avatarUrl ? (
                <Image source={{ uri: avatarUrl }} style={styles.avatarImage} />
              ) : (
                <LinearGradient
                  colors={["#8C70E0", "#B496F4"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.avatarFallback}
                >
                  <Text style={styles.avatarFallbackText}>
                    {buildInitials(memberName)}
                  </Text>
                </LinearGradient>
              )}
            </View>

            <View style={styles.memberCopy}>
              <Text style={styles.memberName}>{memberName}</Text>
              <Text style={styles.membershipIdentity}>{membershipIdentity}</Text>
              <Text style={styles.memberSupport}>{membershipSupportCopy}</Text>
            </View>
          </View>

          <PremiumIdentityBadge size={76} />
        </View>

        <View style={styles.statusRow}>
          <View
            style={[
              styles.statusPill,
              isActivePremium ? styles.statusPillActive : styles.statusPillMuted,
            ]}
          >
            <Text
              style={[
                styles.statusPillText,
                isActivePremium
                  ? styles.statusPillTextActive
                  : styles.statusPillTextMuted,
              ]}
            >
              {statusLabel}
            </Text>
          </View>

          <View style={styles.datePill}>
            <Text style={styles.datePillText}>
              {`${expiryLabel} ${expiryValue}`}
            </Text>
          </View>
        </View>

        <View style={styles.factStrip}>
          <View style={styles.factCell}>
            <Text style={styles.factLabel}>Plan</Text>
            <Text style={styles.factValue}>{planDisplayName}</Text>
          </View>

          <View style={styles.factDivider} />

          <View style={styles.factCell}>
            <Text style={styles.factLabel}>Term</Text>
            <Text style={styles.factValueSecondary}>{planTerm}</Text>
          </View>
        </View>
      </LinearGradient>

      <View style={styles.detailsSurface}>
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionHeaderIcon}>
              <MaterialIcons
                name="workspace-premium"
                size={16}
                color={PLAN_COLORS.purpleDeep}
              />
            </View>
            <View style={styles.sectionHeaderCopy}>
              <Text style={styles.sectionTitle}>{benefitsTitle}</Text>
              <Text style={styles.sectionHint}>
                These features support your membership identity and keep your account more visible, more connected, and easier to act on.
              </Text>
            </View>
          </View>

          <View style={styles.benefitsList}>
            {premiumBenefits.map((benefit, index) => (
              <View
                key={benefit.title}
                style={[
                  styles.benefitRow,
                  index < premiumBenefits.length - 1
                    ? styles.benefitRowDivider
                    : null,
                ]}
              >
                <View style={styles.benefitIconWrap}>
                  <MaterialIcons
                    name={benefit.icon}
                    size={18}
                    color={PLAN_COLORS.purpleDeep}
                  />
                </View>

                <View style={styles.benefitCopy}>
                  <Text style={styles.benefitTitle}>{benefit.title}</Text>
                  <Text style={styles.benefitDescription}>
                    {benefit.description}
                  </Text>
                </View>

                <View style={styles.benefitStateWrap}>
                  <MaterialIcons
                    name={isActivePremium ? "check-circle" : "chevron-right"}
                    size={18}
                    color={
                      isActivePremium
                        ? PLAN_COLORS.purpleDeep
                        : PLAN_COLORS.mutedText
                    }
                  />
                </View>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.sectionDivider} />

        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionHeaderIcon}>
              <MaterialIcons
                name={isActivePremium ? "manage-accounts" : "workspace-premium"}
                size={16}
                color={PLAN_COLORS.purpleDeep}
              />
            </View>
            <View style={styles.sectionHeaderCopy}>
              <Text style={styles.sectionTitle}>{ctaTitle}</Text>
              <Text style={styles.sectionHint}>{ctaHint}</Text>
            </View>
          </View>

          <Pressable
            style={({ pressed }) => [styles.ctaButton, pressed && styles.pressed]}
            onPress={() => router.push("/premium" as any)}
          >
            <LinearGradient
              colors={["#6B53D0", "#8A68DD", "#B496F4"]}
              start={{ x: 0, y: 0.1 }}
              end={{ x: 1, y: 1 }}
              style={styles.ctaButtonGradient}
            >
              <MaterialIcons
                name={isActivePremium ? "manage-accounts" : "workspace-premium"}
                size={18}
                color="#FFFFFF"
              />
              <Text style={styles.ctaButtonText}>
                {isActivePremium ? "Manage Subscription" : "Upgrade to Premium"}
              </Text>
            </LinearGradient>
          </Pressable>

          <Text style={styles.reassuranceText}>{reassuranceText}</Text>
        </View>
      </View>
    </SettingsScreenShell>
  );
}

const styles = StyleSheet.create({
  center: {
    padding: 24,
    alignItems: "center",
  },
  heroCard: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.76)",
    paddingHorizontal: 18,
    paddingVertical: 18,
    gap: 14,
    shadowColor: "rgba(57, 39, 92, 0.12)",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 6,
    overflow: "hidden",
  },
  heroAccentLine: {
    position: "absolute",
    top: 0,
    left: 18,
    right: 18,
    height: 2,
    borderRadius: 999,
    backgroundColor: PLAN_COLORS.purpleBorder,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  identityPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.76)",
    borderWidth: 1,
    borderColor: PLAN_COLORS.purpleBorder,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  identityPillText: {
    color: PLAN_COLORS.purpleDeep,
    fontSize: 11.5,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  campusText: {
    flex: 1,
    textAlign: "right",
    color: PLAN_COLORS.mutedText,
    fontSize: 11.8,
    fontWeight: "700",
  },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  memberPrimary: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatarShell: {
    width: 66,
    height: 66,
    borderRadius: 33,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.7)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.82)",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
  },
  avatarFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarFallbackText: {
    color: "#FFFFFF",
    fontSize: 21,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  memberCopy: {
    flex: 1,
    gap: 3,
  },
  memberName: {
    color: PLAN_COLORS.text,
    fontSize: 24,
    fontWeight: "800",
    lineHeight: 30,
  },
  membershipIdentity: {
    color: PLAN_COLORS.purpleDeep,
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.35,
  },
  memberSupport: {
    color: PLAN_COLORS.mutedText,
    fontSize: 12.5,
    lineHeight: 18,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  statusPillActive: {
    backgroundColor: PLAN_COLORS.purpleSoft,
  },
  statusPillMuted: {
    backgroundColor: PLAN_COLORS.purpleSoft,
  },
  statusPillText: {
    fontSize: 11.7,
    fontWeight: "800",
  },
  statusPillTextActive: {
    color: PLAN_COLORS.purpleDeep,
  },
  statusPillTextMuted: {
    color: PLAN_COLORS.purpleDeep,
  },
  datePill: {
    borderRadius: 999,
    backgroundColor: "rgba(244,241,255,0.9)",
    borderWidth: 1,
    borderColor: PLAN_COLORS.purpleBorder,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  datePillText: {
    color: PLAN_COLORS.mutedText,
    fontSize: 11.7,
    fontWeight: "700",
  },
  factStrip: {
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.58)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.74)",
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
  },
  factCell: {
    flex: 1,
  },
  factDivider: {
    width: 1,
    alignSelf: "stretch",
    backgroundColor: PLAN_COLORS.line,
    marginHorizontal: 14,
  },
  factLabel: {
    color: PLAN_COLORS.mutedText,
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  factValue: {
    color: PLAN_COLORS.text,
    fontSize: 18,
    fontWeight: "800",
  },
  factValueSecondary: {
    color: PLAN_COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  detailsSurface: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    backgroundColor: PLAN_COLORS.surface,
    padding: 16,
    gap: 16,
    shadowColor: "rgba(29, 18, 42, 0.08)",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 3,
  },
  sectionBlock: {
    gap: 12,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: PLAN_COLORS.line,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  sectionHeaderIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: PLAN_COLORS.purpleSoft,
  },
  sectionHeaderCopy: {
    flex: 1,
  },
  sectionTitle: {
    color: PLAN_COLORS.text,
    fontSize: 15,
    fontWeight: "800",
  },
  sectionHint: {
    color: PLAN_COLORS.mutedText,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 3,
  },
  benefitsList: {
    gap: 0,
  },
  benefitRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  benefitRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: PLAN_COLORS.line,
  },
  benefitIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: PLAN_COLORS.purpleSoft,
  },
  benefitCopy: {
    flex: 1,
  },
  benefitTitle: {
    color: PLAN_COLORS.text,
    fontSize: 13.5,
    fontWeight: "700",
  },
  benefitDescription: {
    color: PLAN_COLORS.mutedText,
    fontSize: 11.8,
    lineHeight: 17,
    marginTop: 2,
  },
  benefitStateWrap: {
    width: 24,
    alignItems: "flex-end",
  },
  ctaButton: {
    borderRadius: 17,
    overflow: "hidden",
    shadowColor: "rgba(112, 88, 192, 0.28)",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.32,
    shadowRadius: 12,
    elevation: 5,
  },
  ctaButtonGradient: {
    minHeight: 50,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  ctaButtonText: {
    color: "#FFFFFF",
    fontSize: 14.5,
    fontWeight: "800",
  },
  reassuranceText: {
    color: PLAN_COLORS.mutedText,
    fontSize: 11.5,
    lineHeight: 17,
  },
  pressed: {
    transform: [{ scale: 0.985 }],
  },
});
