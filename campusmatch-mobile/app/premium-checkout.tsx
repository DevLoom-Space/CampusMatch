import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { AppPalette, THEME_BG } from "@/constants/palette";
import { getMe } from "@/src/api/auth";
import { getProfile } from "@/src/api/profile";
import { getPremiumPlansForUser, PremiumPlan } from "@/src/subscriptions/plans";
import { usePaymentInitiation } from "@/src/payments/use-payment-initiation";
import { goBackOrFallback } from "@/src/navigation/go-back";

type CheckoutParams = {
  planCode?: string | string[];
};

const COLORS = {
  text: AppPalette.text.primary,
  textSecondary: AppPalette.text.secondary,
  muted: AppPalette.text.secondary,
  divider: "#F1F5F9",
  surface: "#FFFFFF",
  accent: "#1F9D63",
  accentLight: "rgba(31, 157, 99, 0.08)",
  accentSoft: "#E9F9F0",
  accentPill: "rgba(31, 157, 99, 0.12)",
  accentDark: "#14704A",
  accentDeeper: "#0E5A3B",
  info: "#2563EB",
  success: "#0BCB1F",
  warning: "#F59E0B",
};

function normalizeMpesaNumber(value: string) {
  const digits = value.replace(/\D/g, "");

  if (!digits) {
    return "";
  }

  if (digits.startsWith("254") && digits.length === 12) {
    return digits;
  }

  if (digits.startsWith("0") && digits.length === 10) {
    return `254${digits.slice(1)}`;
  }

  if (digits.startsWith("7") && digits.length === 9) {
    return `254${digits}`;
  }

  if (digits.startsWith("1") && digits.length === 9) {
    return `254${digits}`;
  }

  return digits;
}

function isValidMpesaNumber(value: string) {
  return /^254[17]\d{8}$/.test(value);
}

function prettyPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("254")) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  }
  if (digits.length === 10 && digits.startsWith("0")) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  return value;
}

function formatAmount(price: string) {
  return price.replace(/^KES\s*/i, "KES ");
}

export default function PremiumCheckoutScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<CheckoutParams>();
  const requestedPlanCode = Array.isArray(params.planCode) ? params.planCode[0] : params.planCode;

  const [loadingProfile, setLoadingProfile] = useState(true);
  const [isVerified, setIsVerified] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [sendSuccess, setSendSuccess] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const sectionAnims = useRef(
    Array.from({ length: 8 }, () => new Animated.Value(0))
  ).current;
  
  const scrollViewRef = useRef<ScrollView>(null);
  const errorBoxRef = useRef<View>(null);

  const { initiateAsync, isPending } = usePaymentInitiation();
  
  const normalizedPhone = useMemo(() => normalizeMpesaNumber(phoneNumber), [phoneNumber]);

  useEffect(() => {
    let cancelled = false;

    const loadProfile = async () => {
      try {
        const [meResult, profileResult] = await Promise.allSettled([getMe(), getProfile()]);

        if (cancelled) return;

        const me = meResult.status === "fulfilled" ? meResult.value : null;
        void profileResult;

        setIsVerified(!!me?.is_verified);
        setUserEmail(me?.email || "");
        const nextPhone = me?.phone || "";
        setPhoneNumber(nextPhone ? prettyPhone(nextPhone) : "");
      } catch (error) {
        console.log("CHECKOUT PROFILE ERROR:", error);
      } finally {
        if (!cancelled) {
          setLoadingProfile(false);
        }
      }
    };

    void loadProfile();
    return () => {
      cancelled = true;
    };
  }, []);

  const plans = useMemo<PremiumPlan[]>(() => getPremiumPlansForUser(isVerified), [isVerified]);

  useEffect(() => {
    const animations = sectionAnims.map((value) =>
      Animated.timing(value, {
        toValue: 1,
        duration: 420,
        useNativeDriver: true,
      })
    );
    Animated.stagger(90, animations).start();
  }, [sectionAnims]);

  const selectedPlan = useMemo(() => {
    const nextPlanCode = requestedPlanCode === "3d" || requestedPlanCode === "7d" || requestedPlanCode === "30d"
      ? requestedPlanCode
      : "7d";
    return plans.find((item) => item.plan_code === nextPlanCode) || plans[1] || plans[0];
  }, [plans, requestedPlanCode]);

  const handleSendStkPush = async () => {
    setLocalError(null);
    setSendSuccess(false);
    Keyboard.dismiss();

    if (!normalizedPhone) {
      setLocalError("Enter the phone number that will receive the STK push.");
      setTimeout(() => {
        errorBoxRef.current?.measureInWindow((x, y) => {
          scrollViewRef.current?.scrollTo({ y: Math.max(0, y - 100), animated: true });
        });
      }, 100);
      return;
    }

    if (normalizedPhone.length < 10) {
      setLocalError("Use a valid M-Pesa number, for example 0712 345 678 or 254712345678.");
      setTimeout(() => {
        errorBoxRef.current?.measureInWindow((x, y) => {
          scrollViewRef.current?.scrollTo({ y: Math.max(0, y - 100), animated: true });
        });
      }, 100);
      return;
    }

    if (!isValidMpesaNumber(normalizedPhone)) {
      setLocalError("Use a Safaricom M-Pesa number in the format 2547XXXXXXXX or 2541XXXXXXXX (or local 07XXXXXXXX / 01XXXXXXXX).");
      setTimeout(() => {
        errorBoxRef.current?.measureInWindow((x, y) => {
          scrollViewRef.current?.scrollTo({ y: Math.max(0, y - 100), animated: true });
        });
      }, 100);
      return;
    }

    try {
      const response = await initiateAsync({
        planCode: selectedPlan.plan_code,
        phoneNumber: normalizedPhone,
      });

      setPhoneNumber(prettyPhone(normalizedPhone));
      setSendSuccess(true);
      setSuccessMessage(
        response?.message ||
          `STK push sent to ${prettyPhone(normalizedPhone)}. Check your phone and enter your M-Pesa PIN. Usually takes 30 seconds.`
      );
    } catch (error: any) {
      const backendMessage =
        error?.response?.data?.detail ||
        error?.response?.data?.payment ||
        error?.response?.data?.phone_number ||
        error?.response?.data?.message ||
        error?.message ||
        "We could not start the STK push right now. Please try again.";
      setLocalError(backendMessage);
      setTimeout(() => {
        errorBoxRef.current?.measureInWindow((x, y) => {
          scrollViewRef.current?.scrollTo({ y: Math.max(0, y - 100), animated: true });
        });
      }, 100);
    }
  };

  const enterStyle = (index: number) => ({
    opacity: sectionAnims[index],
    transform: [
      {
        translateY: sectionAnims[index].interpolate({
          inputRange: [0, 1],
          outputRange: [16, 0],
        }),
      },
      {
        scale: sectionAnims[index].interpolate({
          inputRange: [0, 1],
          outputRange: [0.985, 1],
        }),
      },
    ],
  });

  return (
    <AuroraBackground variant="calm">
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          ref={scrollViewRef}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="none"
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: Math.max(insets.top + 8, 18),
              paddingBottom: 238 + Math.max(insets.bottom, 12),
            },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <Animated.View style={enterStyle(0)}>
            <View style={styles.topBar}>
              <Pressable
                style={styles.topButton}
                onPress={() =>
                  goBackOrFallback({
                    signedInFallback: "/premium",
                    signedOutFallback: "/login",
                  })
                }
                hitSlop={{ top: 14, right: 14, bottom: 14, left: 14 }}
                accessibilityRole="button"
                accessibilityLabel="Go back"
              >
                <Ionicons name="chevron-back" size={22} color={COLORS.text} />
              </Pressable>

              <View style={styles.topHeaderTextWrap}>
                <Text style={styles.topHeaderEyebrow}>Secure checkout</Text>
                <Text style={styles.topHeaderTitle}>Pay with M-Pesa</Text>
              </View>

              <View style={styles.topPlaceholder} />
            </View>
          </Animated.View>

          {/* MAIN WHITE CONTAINER */}
          <Animated.View style={enterStyle(1)}>
            <View style={styles.mainContainer}>
              <View pointerEvents="none" style={styles.mainContainerOrb} />
              <View pointerEvents="none" style={styles.mainContainerOrbSecondary} />

              {/* HERO SECTION WITH AMOUNT */}
              <Animated.View style={enterStyle(2)}>
                <LinearGradient
                  colors={["rgba(255,255,255,0.72)", "rgba(233,249,240,0.66)"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.heroSection}
                >
                  <View style={styles.heroIconBox}>
                    <Ionicons name="card-outline" size={24} color={COLORS.accentDark} />
                  </View>
                  <View style={styles.heroContent}>
                    <Text style={styles.heroLabel}>Total Amount</Text>
                    <View style={styles.heroAmountRow}>
                      <Text style={styles.heroAmount}>{formatAmount(selectedPlan.price)}</Text>
                    </View>
                    <View style={styles.heroSubRow}>
                      <Text style={styles.heroSubLabel}>{selectedPlan.label}</Text>
                      <View style={styles.heroSubDot} />
                      <Text style={styles.heroSubSupport}>Instant activation</Text>
                    </View>
                  </View>
                </LinearGradient>
              </Animated.View>

              <View style={styles.divider} />

              {/* PAYMENT INFO - TABLE STYLE */}
              <Animated.View style={enterStyle(3)}>
                <View style={styles.infoSection}>
                  <View style={styles.infoRow}>
                    <View style={styles.infoCol}>
                      <Text style={styles.infoLabel}>Plan</Text>
                      <Text style={styles.infoValue}>{selectedPlan.label}</Text>
                    </View>
                    <View style={styles.infoDividerVertical} />
                    <View style={[styles.infoCol, { alignItems: "flex-end" }]}>
                      <Text style={styles.infoLabel}>Duration</Text>
                      <Text style={styles.infoValue}>{selectedPlan.label}</Text>
                    </View>
                  </View>
                  <View style={styles.infoDividerHorizontal} />
                  <View style={styles.infoRow}>
                    <View style={styles.infoCol}>
                      <Text style={styles.infoLabel}>Receipt via</Text>
                      <Text style={styles.infoValue} numberOfLines={1}>{userEmail || "Email"}</Text>
                    </View>
                    <View style={styles.infoDividerVertical} />
                    <View style={[styles.infoCol, { alignItems: "flex-end" }]}>
                      <Text style={styles.infoLabel}>Method</Text>
                      <Text style={styles.infoValue}>STK Push</Text>
                    </View>
                  </View>
                </View>
              </Animated.View>

              <View style={styles.divider} />

              {/* PHONE INPUT SECTION */}
              <Animated.View style={enterStyle(4)}>
                <View style={styles.inputSection}>
                  <View style={styles.inputLabelRow}>
                    <View style={styles.inputIconBox}>
                      <Ionicons name="call" size={18} color={COLORS.accentDark} />
                    </View>
                    <Text style={styles.inputSectionTitle}>Payment Number</Text>
                  </View>

                  <Text style={styles.inputHelper}>
                    We&apos;ll send an M-Pesa prompt to this number. Make sure M-Pesa is active on this phone.
                  </Text>

                  <View
                    style={styles.inputWrapper}
                  >
                    <View style={styles.inputLogoBox}>
                      <Text style={styles.mpesaLogo}>M</Text>
                    </View>
                    <TextInput
                      value={phoneNumber}
                      onChangeText={setPhoneNumber}
                      placeholder="0712 345 678"
                      placeholderTextColor={COLORS.muted}
                      keyboardType="phone-pad"
                      style={styles.inputField}
                      autoCorrect={false}
                      autoCapitalize="none"
                    />
                  </View>

                  <View style={styles.securityHint}>
                    <Ionicons name="shield-checkmark-outline" size={16} color={COLORS.success} />
                    <Text style={styles.securityText}>Secured by M-Pesa. No card details needed.</Text>
                  </View>
                </View>
              </Animated.View>

              <View style={styles.divider} />

              {/* PROGRESS STEPPER */}
              <Animated.View style={enterStyle(5)}>
                <View style={styles.stepperSection}>
                  <View style={styles.stepperLabel}>
                    <Ionicons name="arrow-forward-outline" size={18} color={COLORS.accentDark} />
                    <Text style={styles.stepperTitle}>What Happens Next</Text>
                  </View>

                  <View style={styles.stepperFlex}>
                    {/* STEP 1 */}
                    <View style={styles.stepperItem}>
                      <View style={styles.stepperDotContainer}>
                        <View style={styles.stepperDot}>
                          <Text style={styles.stepperDotText}>1</Text>
                        </View>
                        <View style={styles.stepperLine} />
                      </View>
                      <Text style={styles.stepperText}>Tap &quot;Send STK Push&quot;</Text>
                    </View>

                    {/* STEP 2 */}
                    <View style={styles.stepperItem}>
                      <View style={styles.stepperDotContainer}>
                        <View style={styles.stepperDot}>
                          <Text style={styles.stepperDotText}>2</Text>
                        </View>
                        <View style={styles.stepperLine} />
                      </View>
                      <Text style={styles.stepperText}>Approve the prompt on your M-Pesa app</Text>
                    </View>

                    {/* STEP 3 */}
                    <View style={styles.stepperItem}>
                      <View style={styles.stepperDotContainer}>
                        <View style={styles.stepperDot}>
                          <Text style={styles.stepperDotText}>3</Text>
                        </View>
                      </View>
                      <Text style={styles.stepperText}>Premium activates instantly. Receipt sent to your email.</Text>
                    </View>
                  </View>
                </View>
              </Animated.View>

              <View style={styles.divider} />

              {/* PLAN PERKS */}
              <Animated.View style={enterStyle(6)}>
                <View style={styles.perksSection}>
                  <View style={styles.perksSectionLabel}>
                    <Ionicons name="sparkles-outline" size={18} color={COLORS.accentDark} />
                    <Text style={styles.perksSectionTitle}>Includes</Text>
                  </View>
                  <View style={styles.perksList}>
                    {selectedPlan.perks.map((perk, idx) => (
                      <View key={perk} style={styles.perkItem}>
                        <Ionicons name="checkmark-circle" size={16} color={COLORS.success} />
                        <Text style={styles.perkItemText}>{perk}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              </Animated.View>

              {/* STATUS MESSAGES */}
              {sendSuccess ? (
                <View style={styles.successBox}>
                  <Ionicons name="checkmark-circle" size={18} color={COLORS.success} />
                  <Text style={styles.successBoxText}>{successMessage}</Text>
                </View>
              ) : null}

              {localError ? (
                <View ref={errorBoxRef} style={styles.errorBox}>
                  <Ionicons name="alert-circle" size={18} color="#B42318" />
                  <Text style={styles.errorBoxText}>{localError}</Text>
                </View>
              ) : null}
            </View>
          </Animated.View>

{loadingProfile ? <ActivityIndicator style={styles.loading} color={COLORS.accentDark} /> : null}
        </ScrollView>

        <Animated.View style={[styles.stickyFooter, { paddingBottom: Math.max(insets.bottom, 10) }, enterStyle(7)]}>
          <View style={styles.checkoutMetaRow}>
            <Text style={styles.checkoutMetaLabel}>You selected</Text>
            <Text style={styles.checkoutMetaValue}>{selectedPlan.label} • {formatAmount(selectedPlan.price)}</Text>
          </View>

          <Text style={styles.trustMicrocopy}>No extra charges. Prompt appears instantly.</Text>

          <View style={{ height: 8 }} />

          <Pressable
            style={({ pressed }) => [
              styles.primaryButtonContainer,
              pressed && styles.primaryButtonContainerPressed,
              isPending && styles.primaryButtonContainerDisabled,
            ]}
            onPress={handleSendStkPush}
            disabled={isPending}
          >
            <LinearGradient
              colors={isPending ? ["#A5B4C3", "#94A3B8"] : [COLORS.accent, COLORS.accentDark]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.primaryButton}
            >
              {isPending ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Ionicons name="send-outline" size={18} color="#FFFFFF" />
              )}
              <Text style={styles.primaryButtonText}>
                {isPending ? "SENDING..." : "SEND STK PUSH"}
              </Text>
            </LinearGradient>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && { opacity: 0.6 },
            ]}
            onPress={() => router.push("/premium" as any)}
            disabled={isPending}
          >
            <Text style={[styles.secondaryButtonText, isPending && { opacity: 0.5 }]}>
              Choose another plan
            </Text>
          </Pressable>
        </Animated.View>

        {isPending ? (
          <View style={styles.pendingOverlay} pointerEvents="auto">
            <View style={styles.pendingCard}>
              <ActivityIndicator size="small" color={COLORS.accentDark} />
              <View style={{ flex: 1 }}>
                <Text style={styles.pendingText}>Waiting for M-Pesa approval...</Text>
                <Text style={styles.pendingSubText}>Usually takes 30 seconds</Text>
              </View>
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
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
    paddingBottom: 36,
    gap: 18,
    backgroundColor: THEME_BG,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  topButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.9)",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#0F172A",
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  topPlaceholder: {
    width: 42,
    height: 42,
  },
  topHeaderTextWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  topHeaderEyebrow: {
    color: COLORS.accentDark,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.35,
    textTransform: "uppercase",
    opacity: 0.8,
  },
  topHeaderTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: -0.2,
  },

  // MAIN CONTAINER
  mainContainer: {
    backgroundColor: "transparent",
    borderRadius: 0,
    borderWidth: 0,
    padding: 0,
    overflow: "hidden",
    shadowOpacity: 0,
    elevation: 0,
  },
  mainContainerOrb: {
    position: "absolute",
    top: 6,
    right: -34,
    width: 132,
    height: 132,
    borderRadius: 999,
    backgroundColor: "rgba(31,157,99,0.06)",
  },
  mainContainerOrbSecondary: {
    position: "absolute",
    bottom: -18,
    left: -28,
    width: 128,
    height: 128,
    borderRadius: 999,
    backgroundColor: "rgba(20,112,74,0.05)",
  },

  // HERO SECTION
  heroSection: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 22,
    paddingHorizontal: 20,
    paddingVertical: 22,
    gap: 14,
  },
  heroIconBox: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: COLORS.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(31,157,99,0.16)",
  },
  heroContent: {
    flex: 1,
  },
  heroAmountRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 10,
  },
  heroLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.muted,
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginBottom: 4,
  },
  heroAmount: {
    fontSize: 38,
    fontWeight: "900",
    color: "#1E293B",
    letterSpacing: -1,
  },
  heroSubRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  heroSubLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.accentDark,
  },
  heroSubDot: {
    width: 5,
    height: 5,
    borderRadius: 999,
    backgroundColor: "rgba(20,112,74,0.5)",
  },
  heroSubSupport: {
    fontSize: 12,
    color: COLORS.accentDark,
    opacity: 0.75,
    fontWeight: "600",
  },

  // DIVIDER
  divider: {
    height: 1,
    backgroundColor: "rgba(15, 23, 42, 0.05)",
    marginVertical: 2,
  },

  // INFO SECTION (TABLE STYLE)
  infoSection: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  infoCol: {
    flex: 1,
    justifyContent: "center",
  },
  infoLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: COLORS.textSecondary,
    textTransform: "uppercase",
    letterSpacing: 0.3,
    marginBottom: 4,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.text,
  },
  infoDividerVertical: {
    width: 1,
    height: 40,
    backgroundColor: "rgba(15,23,42,0.08)",
    marginHorizontal: 12,
  },
  infoDividerHorizontal: {
    height: 1,
    backgroundColor: "rgba(15,23,42,0.08)",
    marginVertical: 10,
  },

  // INPUT SECTION
  inputSection: {
    paddingHorizontal: 8,
    paddingVertical: 16,
  },
  inputLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 10,
  },
  inputIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.accentLight,
    alignItems: "center",
    justifyContent: "center",
  },
  inputSectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text,
  },
  inputHelper: {
    fontSize: 12,
    color: COLORS.muted,
    lineHeight: 18,
    marginBottom: 10,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(31,157,99,0.2)",
    backgroundColor: "rgba(255,255,255,0.6)",
    borderRadius: 14,
    minHeight: 52,
    paddingHorizontal: 10,
    marginBottom: 12,
  },
  inputLogoBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: COLORS.accentLight,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  mpesaLogo: {
    fontSize: 14,
    fontWeight: "800",
    color: COLORS.accentDark,
  },
  inputField: {
    flex: 1,
    fontSize: 16,
    fontWeight: "600",
    color: COLORS.text,
    paddingVertical: 8,
  },
  securityHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(11,203,31,0.08)",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  securityText: {
    fontSize: 12,
    color: COLORS.success,
    fontWeight: "600",
  },

  // STEPPER SECTION
  stepperSection: {
    paddingHorizontal: 8,
    paddingVertical: 12,
  },
  stepperLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 10,
  },
  stepperTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text,
  },
  stepperFlex: {
    gap: 0,
  },
  stepperItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  stepperDotContainer: {
    alignItems: "center",
    gap: 0,
  },
  stepperDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(31,157,99,0.16)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
    borderWidth: 1,
    borderColor: "rgba(31,157,99,0.22)",
  },
  stepperDotText: {
    fontSize: 13,
    fontWeight: "800",
    color: COLORS.accentDark,
  },
  stepperLine: {
    width: 2,
    height: 44,
    backgroundColor: "rgba(31,157,99,0.18)",
    marginVertical: -6,
  },
  stepperText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text,
    lineHeight: 21,
    paddingTop: 6,
    paddingBottom: 8,
  },

  // PERKS SECTION
  perksSection: {
    paddingHorizontal: 8,
    paddingVertical: 12,
  },
  perksSectionLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },
  perksSectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text,
  },
  perksList: {
    gap: 8,
    paddingTop: 2,
  },
  perkItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  perkItemText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.text,
    lineHeight: 20,
    paddingTop: 2,
  },

  // STATUS MESSAGES
  successBox: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    marginHorizontal: 8,
    marginTop: 12,
    padding: 13,
    borderRadius: 12,
    backgroundColor: "rgba(11,203,31,0.08)",
  },
  successBoxText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.success,
    fontWeight: "600",
  },
  errorBox: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    marginHorizontal: 8,
    marginTop: 12,
    padding: 13,
    borderRadius: 12,
    backgroundColor: "rgba(180,35,24,0.08)",
  },
  errorBoxText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: "#B42318",
    fontWeight: "600",
  },

  // STICKY FOOTER
  stickyFooter: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(246, 249, 247, 0.96)",
    borderTopWidth: 1,
    borderTopColor: "rgba(15,23,42,0.08)",
    paddingTop: 10,
    paddingHorizontal: 14,
    shadowColor: "#0B1729",
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: -3 },
    elevation: 10,
  },
  checkoutMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  checkoutMetaLabel: {
    fontSize: 11,
    color: COLORS.muted,
    fontWeight: "600",
  },
  checkoutMetaValue: {
    fontSize: 12,
    color: COLORS.text,
    fontWeight: "700",
  },
  trustMicrocopy: {
    fontSize: 11,
    color: COLORS.accentDark,
    fontWeight: "600",
    marginBottom: 8,
  },

  // PRIMARY BUTTON
  primaryButtonContainer: {
    marginHorizontal: 2,
    marginTop: 0,
    borderRadius: 16,
    overflow: "hidden",
    shadowColor: "#0C5A3B",
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
    minHeight: 50,
  },
  primaryButtonContainerPressed: {
    opacity: 0.97,
    transform: [{ scale: 0.988 }],
  },
  primaryButtonContainerDisabled: {
    opacity: 0.7,
  },
  primaryButton: {
    minHeight: 50,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 16,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.5,
  },

  // SECONDARY BUTTON
  secondaryButton: {
    alignItems: "center",
    paddingVertical: 11,
    marginTop: 7,
    marginHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(20,112,74,0.2)",
    backgroundColor: "rgba(255,255,255,0.65)",
  },
  secondaryButtonText: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.text,
  },

  // FOOTER


  pendingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15,23,42,0.22)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  pendingCard: {
    backgroundColor: "rgba(255,255,255,0.98)",
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: "rgba(31,157,99,0.18)",
  },
  pendingText: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.text,
  },
  pendingSubText: {
    fontSize: 12,
    color: COLORS.muted,
    marginTop: 4,
    fontWeight: "500",
  },

  loading: {
    marginTop: 8,
  },
});
