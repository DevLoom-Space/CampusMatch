import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { getMyReferral, type MyReferralResponse } from "@/src/api/referrals";
import { SettingsScreenShell, SETTINGS_COLORS } from "./_components";

const INVITE_BENEFITS = [
  {
    icon: "groups" as const,
    title: "Grow your campus circle",
    description:
      "Friends joining makes discovery, stories, and messaging feel naturally more alive.",
  },
  {
    icon: "workspace-premium" as const,
    title: "Unlock more perks",
    description:
      "Every successful invite moves you closer to extra visibility and referral rewards.",
  },
  {
    icon: "chat-bubble-outline" as const,
    title: "Start chats faster",
    description:
      "More friends on CampusMatch means more familiar faces to match, message, and keep up with.",
  },
];

const INVITE_COLORS = {
  accent: "#7C5EDB",
  accentDeep: "#5F49B3",
  accentSoft: "rgba(124,94,219,0.12)",
  accentSoftStrong: "rgba(124,94,219,0.18)",
  accentBorder: "rgba(124,94,219,0.18)",
  accentLine: "rgba(111,91,166,0.1)",
  accentGlow: "rgba(124,94,219,0.18)",
  surface: "rgba(255,255,255,0.68)",
  surfaceStrong: "rgba(255,255,255,0.78)",
  mutedText: "#70657E",
  codeBackground: "rgba(246,244,255,0.92)",
  successBackground: "rgba(245,242,255,0.9)",
  errorTint: "rgba(217,80,116,0.08)",
};

type InviteActionState = "share" | "copy_link" | "copy_code" | null;

export default function InviteContactScreen() {
  const [referral, setReferral] = useState<MyReferralResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [activeAction, setActiveAction] = useState<InviteActionState>(null);

  const loadReferral = async () => {
    try {
      setLoading(true);
      setErrorMessage(null);
      const nextReferral = await getMyReferral();
      setReferral(nextReferral);
    } catch (error: any) {
      const detail =
        error?.response?.data?.detail ||
        "We could not load your invite details right now. Try again in a moment.";
      setErrorMessage(String(detail));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReferral();
  }, []);

  const progressRatio = useMemo(() => {
    if (!referral?.target_referrals) {
      return 0;
    }
    return Math.min(referral.referrals_count / referral.target_referrals, 1);
  }, [referral]);

  const progressLabel = useMemo(() => {
    if (!referral) {
      return "";
    }
    if (referral.needed_for_reward <= 0) {
      return `Reward unlocked. You reached ${referral.target_referrals} joined friends.`;
    }

    const friendLabel = referral.needed_for_reward === 1 ? "friend" : "friends";
    return `${referral.needed_for_reward} more ${friendLabel} unlock ${
      referral.reward_hours
    } hours of "See who liked you."`;
  }, [referral]);

  const shareInvite = async () => {
    if (!referral) {
      return;
    }

    try {
      setActiveAction("share");
      const result = await Share.share({
        title: "Join me on CampusMatch",
        message: referral.share_message,
        url: referral.share_url,
      });

      if (result.action === Share.dismissedAction) {
        return;
      }

      setFeedbackMessage(
        "Invite ready. Pick where you want to send it from the share sheet."
      );
    } catch {
      Alert.alert("Invite failed", "Could not open the share sheet right now.");
    } finally {
      setActiveAction(null);
    }
  };

  const copyValue = async (mode: "copy_link" | "copy_code") => {
    if (!referral) {
      return;
    }

    try {
      setActiveAction(mode);
      const clipboard = await import("expo-clipboard");
      const value = mode === "copy_link" ? referral.share_url : referral.code;
      await clipboard.setStringAsync(value);
      setFeedbackMessage(
        mode === "copy_link"
          ? "Invite link copied. Drop it anywhere you want."
          : "Referral code copied. Send it with your next invite."
      );
    } catch {
      Alert.alert(
        mode === "copy_link" ? "Copy failed" : "Copy code failed",
        "We could not copy that right now. Please try again."
      );
    } finally {
      setActiveAction(null);
    }
  };

  const footer = (
    <View style={styles.footerSurface}>
      {feedbackMessage ? (
        <View style={styles.feedbackBanner}>
          <MaterialIcons
            name="check-circle"
            size={18}
            color={INVITE_COLORS.accentDeep}
          />
          <Text style={styles.feedbackText}>{feedbackMessage}</Text>
        </View>
      ) : null}

      <Pressable
        style={({ pressed }) => [
          styles.primaryButton,
          (!referral || !!activeAction) && styles.primaryButtonDisabled,
          pressed && referral && !activeAction ? styles.pressed : null,
        ]}
        onPress={shareInvite}
        disabled={!referral || !!activeAction}
      >
        <LinearGradient
          colors={
            !referral || !!activeAction
              ? ["rgba(162,152,197,0.95)", "rgba(194,188,214,0.95)"]
              : ["#7C5EDB", "#9A74E8", "#CF9EE8"]
          }
          start={{ x: 0, y: 0.1 }}
          end={{ x: 1, y: 1 }}
          style={styles.primaryButtonGradient}
        >
          {activeAction === "share" ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <MaterialIcons name="person-add-alt-1" size={18} color="#FFFFFF" />
              <Text style={styles.primaryButtonText}>Invite friends</Text>
            </>
          )}
        </LinearGradient>
      </Pressable>

      <Text style={styles.footerHint}>
        Share through Messages, WhatsApp, Instagram, or anywhere else in your
        native share sheet.
      </Text>
    </View>
  );

  return (
    <SettingsScreenShell
      title="Invite Friends"
      footer={footer}
      contentBottomPadding={176}
    >
      <LinearGradient
        colors={[
          "rgba(124,94,219,0.14)",
          "rgba(194,183,235,0.12)",
          "rgba(255,255,255,0.9)",
        ]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.heroSurface}
      >
        <View style={styles.heroTopRow}>
          <View style={styles.heroBadge}>
            <MaterialIcons
              name="diversity-3"
              size={14}
              color={INVITE_COLORS.accent}
            />
            <Text style={styles.heroBadgeText}>Invite & grow</Text>
          </View>
        </View>

        <View style={styles.heroVisual}>
          <View style={styles.heroLinkLine} />
          <View style={[styles.heroOrb, styles.heroOrbPrimary]}>
            <MaterialIcons name="person-add-alt-1" size={22} color="#FFFFFF" />
          </View>
          <View style={[styles.heroOrb, styles.heroOrbSecondary]}>
            <MaterialIcons name="forum" size={18} color={INVITE_COLORS.accentDeep} />
          </View>
          <View style={[styles.heroOrb, styles.heroOrbTertiary]}>
            <MaterialIcons name="groups" size={18} color={INVITE_COLORS.accentDeep} />
          </View>
        </View>

        <Text style={styles.heroTitle}>Bring your friends to CampusMatch</Text>
        <Text style={styles.heroBody}>
          Grow your campus circle faster. When friends join with your code,
          discovery and chats feel fuller, faster, and more fun.
        </Text>
      </LinearGradient>

      {loading ? (
        <View style={styles.stateSurface}>
          <ActivityIndicator size="small" color={INVITE_COLORS.accent} />
          <Text style={styles.stateText}>Loading your invite details...</Text>
        </View>
      ) : null}

      {!loading && errorMessage ? (
        <View style={styles.errorSurface}>
          <View style={styles.errorIconWrap}>
            <MaterialIcons name="priority-high" size={18} color="#C0577B" />
          </View>
          <View style={styles.errorCopy}>
            <Text style={styles.errorTitle}>Invite details unavailable</Text>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
          <Pressable
            style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
            onPress={() => void loadReferral()}
          >
            <Text style={styles.retryButtonText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      {!loading && referral ? (
        <>
          <View style={styles.flowSurface}>
            <View style={styles.subsection}>
              <Text style={styles.sectionTitle}>Why invite friends</Text>
              <Text style={styles.sectionHint}>
                Every invite makes your network more active and moves you
                closer to referral rewards.
              </Text>

              <View style={styles.benefitsList}>
                {INVITE_BENEFITS.map((benefit, index) => (
                  <View
                    key={benefit.title}
                    style={[
                      styles.benefitRow,
                      index < INVITE_BENEFITS.length - 1
                        ? styles.benefitRowDivider
                        : null,
                    ]}
                  >
                    <View style={styles.benefitIconWrap}>
                      <MaterialIcons
                        name={benefit.icon}
                        size={18}
                        color={INVITE_COLORS.accentDeep}
                      />
                    </View>
                    <View style={styles.benefitCopy}>
                      <Text style={styles.benefitTitle}>{benefit.title}</Text>
                      <Text style={styles.benefitText}>{benefit.description}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.sectionDivider} />

            <View style={styles.subsection}>
              <View style={styles.progressHeader}>
                <View style={styles.progressHeadingBlock}>
                  <Text style={styles.sectionTitle}>Referral progress</Text>
                  <Text style={styles.sectionHint}>
                    {referral.referrals_count} of {referral.target_referrals}{" "}
                    friends have joined with your code.
                  </Text>
                </View>

                <View style={styles.progressBadge}>
                  <Text style={styles.progressBadgeText}>
                    {referral.referrals_count}/{referral.target_referrals}
                  </Text>
                </View>
              </View>

              <View style={styles.progressTrack}>
                <LinearGradient
                  colors={["#7C5EDB", "#A17AEB"]}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={[styles.progressFill, { width: `${progressRatio * 100}%` }]}
                />
              </View>

              <Text style={styles.progressText}>{progressLabel}</Text>

              <View style={styles.rewardStrip}>
                <View style={styles.rewardIconWrap}>
                  <MaterialIcons
                    name="workspace-premium"
                    size={17}
                    color={INVITE_COLORS.accentDeep}
                  />
                </View>
                <View style={styles.rewardCopy}>
                  <Text style={styles.rewardTitle}>Invite reward</Text>
                  <Text style={styles.rewardText}>
                    Hit {referral.target_referrals} successful invites to unlock{" "}
                    {referral.reward_hours} hours of extra profile-like visibility.
                  </Text>
                </View>
              </View>
            </View>
          </View>

          <View style={styles.shareSurface}>
            <Text style={styles.sectionTitle}>Share your invite</Text>
            <Text style={styles.sectionHint}>
              Share your personal link anywhere, or copy the code when a friend
              is signing up beside you.
            </Text>

            <View style={styles.codePanel}>
              <View style={styles.codePanelCopy}>
                <Text style={styles.codePanelLabel}>Referral code</Text>
                <Text style={styles.codePanelValue}>{referral.code}</Text>
              </View>

              <Pressable
                style={({ pressed }) => [
                  styles.inlineCopyButton,
                  pressed && styles.pressed,
                ]}
                onPress={() => void copyValue("copy_code")}
              >
                {activeAction === "copy_code" ? (
                  <ActivityIndicator
                    size="small"
                    color={INVITE_COLORS.accentDeep}
                  />
                ) : (
                  <>
                    <MaterialIcons
                      name="content-copy"
                      size={16}
                      color={INVITE_COLORS.accentDeep}
                    />
                    <Text style={styles.inlineCopyText}>Copy</Text>
                  </>
                )}
              </Pressable>
            </View>

            <View style={styles.messagePreviewCard}>
              <View style={styles.messagePreviewHeader}>
                <View style={styles.messagePreviewBadge}>
                  <MaterialIcons
                    name="mail-outline"
                    size={14}
                    color={INVITE_COLORS.accentDeep}
                  />
                  <Text style={styles.messagePreviewBadgeText}>
                    Invite preview
                  </Text>
                </View>
                <Text style={styles.messagePreviewHint}>
                  This is what your friends will receive.
                </Text>
              </View>

              <Text style={styles.messagePreviewText}>
                {referral.share_message}
              </Text>
            </View>

            <View style={styles.quickActionsRow}>
              <Pressable
                style={({ pressed }) => [
                  styles.quickActionPanel,
                  pressed && styles.pressed,
                ]}
                onPress={() => void copyValue("copy_link")}
              >
                <View style={styles.quickActionIconWrap}>
                  {activeAction === "copy_link" ? (
                    <ActivityIndicator
                      size="small"
                      color={INVITE_COLORS.accentDeep}
                    />
                  ) : (
                    <MaterialIcons
                      name="link"
                      size={18}
                      color={INVITE_COLORS.accentDeep}
                    />
                  )}
                </View>
                <Text style={styles.quickActionTitle}>Copy invite link</Text>
                <Text style={styles.quickActionText}>
                  Paste it into any chat, group, or story quickly.
                </Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.quickActionPanel,
                  pressed && styles.pressed,
                ]}
                onPress={shareInvite}
              >
                <View style={styles.quickActionIconWrap}>
                  <MaterialIcons
                    name="ios-share"
                    size={18}
                    color={INVITE_COLORS.accentDeep}
                  />
                </View>
                <Text style={styles.quickActionTitle}>Share anywhere</Text>
                <Text style={styles.quickActionText}>
                  Open the native share sheet and pick the app or contact.
                </Text>
              </Pressable>
            </View>
          </View>
        </>
      ) : null}
    </SettingsScreenShell>
  );
}

const styles = StyleSheet.create({
  heroSurface: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.74)",
    paddingHorizontal: 18,
    paddingVertical: 18,
    gap: 12,
    shadowColor: "rgba(58, 39, 91, 0.1)",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 16,
    elevation: 5,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 10,
  },
  heroBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: INVITE_COLORS.accentBorder,
    backgroundColor: "rgba(255,255,255,0.7)",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  heroBadgeText: {
    color: INVITE_COLORS.accentDeep,
    fontSize: 11.5,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  heroVisual: {
    height: 80,
    justifyContent: "center",
    alignItems: "center",
  },
  heroLinkLine: {
    position: "absolute",
    width: 154,
    height: 2,
    borderRadius: 999,
    backgroundColor: INVITE_COLORS.accentLine,
  },
  heroOrb: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "rgba(55, 37, 85, 0.12)",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.24,
    shadowRadius: 10,
    elevation: 3,
  },
  heroOrbPrimary: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: INVITE_COLORS.accent,
    left: "34%",
    top: 8,
  },
  heroOrbSecondary: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.92)",
    left: "16%",
    top: 22,
  },
  heroOrbTertiary: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(240,235,255,0.9)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.9)",
    right: "19%",
    top: 28,
  },
  heroTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 24,
    fontWeight: "800",
    lineHeight: 30,
  },
  heroBody: {
    color: INVITE_COLORS.mutedText,
    fontSize: 13.5,
    lineHeight: 20,
  },
  stateSurface: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.68)",
    backgroundColor: INVITE_COLORS.surface,
    paddingVertical: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  stateText: {
    color: INVITE_COLORS.mutedText,
    fontSize: 13,
    fontWeight: "600",
  },
  errorSurface: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(225,192,202,0.6)",
    backgroundColor: "rgba(255,255,255,0.74)",
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  errorIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: INVITE_COLORS.errorTint,
  },
  errorCopy: {
    flex: 1,
  },
  errorTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 14,
    fontWeight: "800",
  },
  errorText: {
    color: INVITE_COLORS.mutedText,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  retryButton: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: INVITE_COLORS.accentBorder,
    backgroundColor: "rgba(255,255,255,0.82)",
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  retryButtonText: {
    color: INVITE_COLORS.accentDeep,
    fontSize: 12.5,
    fontWeight: "800",
  },
  flowSurface: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.68)",
    backgroundColor: INVITE_COLORS.surface,
    padding: 16,
    gap: 16,
    shadowColor: "rgba(29, 18, 42, 0.08)",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 3,
  },
  subsection: {
    gap: 10,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: INVITE_COLORS.accentLine,
  },
  sectionTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 15,
    fontWeight: "800",
  },
  sectionHint: {
    color: INVITE_COLORS.mutedText,
    fontSize: 11.8,
    lineHeight: 17,
    marginTop: -2,
  },
  benefitsList: {
    marginTop: 2,
  },
  benefitRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingVertical: 10,
  },
  benefitRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: INVITE_COLORS.accentLine,
  },
  benefitIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: INVITE_COLORS.accentSoft,
  },
  benefitCopy: {
    flex: 1,
  },
  benefitTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 13.5,
    fontWeight: "700",
  },
  benefitText: {
    color: INVITE_COLORS.mutedText,
    fontSize: 11.8,
    lineHeight: 17,
    marginTop: 2,
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  progressHeadingBlock: {
    flex: 1,
  },
  progressBadge: {
    borderRadius: 999,
    backgroundColor: INVITE_COLORS.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  progressBadgeText: {
    color: INVITE_COLORS.accentDeep,
    fontSize: 11.5,
    fontWeight: "800",
  },
  progressTrack: {
    height: 10,
    borderRadius: 999,
    backgroundColor: INVITE_COLORS.accentSoft,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
  },
  progressText: {
    color: SETTINGS_COLORS.text,
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: "600",
  },
  rewardStrip: {
    marginTop: 2,
    borderRadius: 16,
    backgroundColor: "rgba(247,244,255,0.92)",
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  rewardIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: INVITE_COLORS.accentSoft,
  },
  rewardCopy: {
    flex: 1,
  },
  rewardTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 13.2,
    fontWeight: "800",
  },
  rewardText: {
    color: INVITE_COLORS.mutedText,
    fontSize: 11.8,
    lineHeight: 17,
    marginTop: 2,
  },
  shareSurface: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.68)",
    backgroundColor: INVITE_COLORS.surfaceStrong,
    padding: 16,
    gap: 12,
    shadowColor: "rgba(29, 18, 42, 0.08)",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 3,
  },
  codePanel: {
    borderRadius: 16,
    backgroundColor: INVITE_COLORS.codeBackground,
    paddingHorizontal: 14,
    paddingVertical: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  codePanelCopy: {
    flex: 1,
  },
  codePanelLabel: {
    color: INVITE_COLORS.mutedText,
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  codePanelValue: {
    color: SETTINGS_COLORS.text,
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: 1,
  },
  inlineCopyButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: INVITE_COLORS.accentBorder,
    backgroundColor: "rgba(255,255,255,0.9)",
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  inlineCopyText: {
    color: INVITE_COLORS.accentDeep,
    fontSize: 12.5,
    fontWeight: "800",
  },
  messagePreviewCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.74)",
    backgroundColor: "rgba(255,255,255,0.86)",
    paddingHorizontal: 13,
    paddingVertical: 12,
    gap: 10,
  },
  messagePreviewHeader: {
    gap: 6,
  },
  messagePreviewBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    backgroundColor: INVITE_COLORS.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  messagePreviewBadgeText: {
    color: INVITE_COLORS.accentDeep,
    fontSize: 11.5,
    fontWeight: "800",
  },
  messagePreviewHint: {
    color: INVITE_COLORS.mutedText,
    fontSize: 11.6,
    lineHeight: 16,
  },
  messagePreviewText: {
    color: SETTINGS_COLORS.text,
    fontSize: 12.8,
    lineHeight: 19,
  },
  quickActionsRow: {
    flexDirection: "row",
    gap: 10,
  },
  quickActionPanel: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: "rgba(250,249,255,0.9)",
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 8,
  },
  quickActionIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: INVITE_COLORS.accentSoft,
  },
  quickActionTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 13.2,
    fontWeight: "700",
  },
  quickActionText: {
    color: INVITE_COLORS.mutedText,
    fontSize: 11.8,
    lineHeight: 17,
  },
  footerSurface: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    backgroundColor: "rgba(255,255,255,0.86)",
    padding: 12,
    gap: 10,
    shadowColor: "rgba(24, 14, 38, 0.1)",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 14,
    elevation: 5,
  },
  feedbackBanner: {
    borderRadius: 14,
    backgroundColor: INVITE_COLORS.successBackground,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  feedbackText: {
    flex: 1,
    color: "#554D6A",
    fontSize: 12.2,
    lineHeight: 18,
    fontWeight: "600",
  },
  primaryButton: {
    borderRadius: 16,
    overflow: "hidden",
    shadowColor: "rgba(124,94,219,0.28)",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.34,
    shadowRadius: 12,
    elevation: 5,
  },
  primaryButtonDisabled: {
    shadowOpacity: 0.08,
    elevation: 1,
  },
  primaryButtonGradient: {
    minHeight: 50,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 14.5,
    fontWeight: "800",
  },
  footerHint: {
    color: INVITE_COLORS.mutedText,
    fontSize: 11.5,
    lineHeight: 16,
    textAlign: "center",
  },
  pressed: {
    transform: [{ scale: 0.985 }],
  },
});
