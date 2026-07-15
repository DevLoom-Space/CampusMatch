import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Image,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  requestPasswordReset,
  verifyPasswordResetCode,
} from "@/src/api/auth";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { THEME_BG } from "@/constants/palette";

const APP_LOGO_SOURCE = require("@/assets/images/campusmatch-logo.png");

const COLORS = {
  primary: "#8D6AD9",
  secondary: "#6E5A88",
  white: "#FFFFFF",
  textStrong: "#29182F",
  textMuted: "#6B5F77",
  textSoft: "rgba(107,95,119,0.72)",
};

function parseBackendError(error: any) {
  const responseData = error?.response?.data;

  if (Array.isArray(responseData?.code) && responseData.code[0]) {
    return String(responseData.code[0]);
  }

  if (typeof responseData?.detail === "string") {
    return responseData.detail;
  }

  if (typeof error?.message === "string") {
    return error.message;
  }

  return "We couldn't verify that code. Please try again.";
}

type OtpPinInputProps = {
  value: string;
  onChangeCode: (value: string) => void;
  length?: number;
  autoFocus?: boolean;
  disabled?: boolean;
};

function OtpPinInput({
  value,
  onChangeCode,
  length = 6,
  autoFocus = true,
  disabled = false,
}: OtpPinInputProps) {
  const inputRef = useRef<TextInput>(null);
  const [isFocused, setIsFocused] = useState(false);
  const normalizedValue = useMemo(
    () => value.replace(/\D/g, "").slice(0, length),
    [length, value]
  );
  const activeIndex = Math.min(normalizedValue.length, length - 1);

  useEffect(() => {
    if (autoFocus && !disabled) {
      const timer = setTimeout(() => inputRef.current?.focus(), 80);
      return () => clearTimeout(timer);
    }
  }, [autoFocus, disabled]);

  return (
    <View style={styles.otpWrap}>
      <TextInput
        ref={inputRef}
        value={normalizedValue}
        onChangeText={(nextValue) => onChangeCode(nextValue.replace(/\D/g, "").slice(0, length))}
        autoFocus={autoFocus}
        keyboardType={Platform.OS === "ios" ? "number-pad" : "numeric"}
        maxLength={length}
        editable={!disabled}
        textContentType="oneTimeCode"
        importantForAutofill="yes"
        disableFullscreenUI
        showSoftInputOnFocus
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        style={styles.hiddenOtpInput}
      />

      <Pressable
        onPress={() => {
          setIsFocused(true);
          inputRef.current?.focus();
        }}
        style={styles.otpRow}
        disabled={disabled}
      >
        {Array.from({ length }).map((_, index) => {
          const character = normalizedValue[index] || "";
          const isFilled = Boolean(character);
          const isActive = isFocused && index === activeIndex;
          return (
            <View
              key={index}
              style={[
                styles.otpCell,
                isFilled ? styles.otpCellFilled : null,
                isActive ? styles.otpCellFocused : null,
                disabled ? styles.otpCellDisabled : null,
              ]}
            >
              <Text style={styles.otpCellText}>{character}</Text>
            </View>
          );
        })}
      </Pressable>
    </View>
  );
}

export default function VerifyResetCodeScreen() {
  const params = useLocalSearchParams<{
    email?: string;
    deliveryMode?: string;
    debugCode?: string;
    resendAfter?: string;
  }>();
  const insets = useSafeAreaInsets();
  const email = typeof params.email === "string" ? params.email : "";
  const [code, setCode] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [countdown, setCountdown] = useState(
    Number.parseInt(String(params.resendAfter || "30"), 10) || 30
  );
  const deliveryMode = typeof params.deliveryMode === "string" ? params.deliveryMode : "email";
  const debugCode = typeof params.debugCode === "string" ? params.debugCode : "";
  const heroAnim = useRef(new Animated.Value(0)).current;
  const cardAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!email) {
      router.replace("/forgot-password");
    }
  }, [email]);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(heroAnim, {
        toValue: 1,
        duration: 340,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(cardAnim, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [cardAnim, heroAnim]);

  useEffect(() => {
    if (countdown <= 0) {
      return;
    }

    const timeoutId = setTimeout(() => {
      setCountdown((current) => Math.max(0, current - 1));
    }, 1000);

    return () => clearTimeout(timeoutId);
  }, [countdown]);

  const canSubmit = useMemo(() => code.length === 6 && !loading, [code.length, loading]);
  const maskedEmail = useMemo(() => {
    if (!email.includes("@")) {
      return email;
    }
    const [local, domain] = email.split("@");
    const safeLocal = local.length <= 2 ? `${local[0] || ""}*` : `${local.slice(0, 2)}***`;
    return `${safeLocal}@${domain}`;
  }, [email]);

  const handleVerify = async () => {
    setErrorMessage(null);
    if (code.length !== 6 || !email) {
      setErrorMessage("Enter the 6-digit code we sent to your inbox.");
      return;
    }

    try {
      setLoading(true);
      const response = await verifyPasswordResetCode(email, code);
      router.push({
        pathname: "/reset-password/new",
        params: {
          email: response.email,
          resetToken: response.reset_token,
        },
      });
    } catch (error: any) {
      if (__DEV__) {
        console.log("[password-reset] verify failed", error?.response?.data || error);
      }
      setErrorMessage(parseBackendError(error));
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!email || countdown > 0) {
      return;
    }

    try {
      setResending(true);
      setErrorMessage(null);
      const response = await requestPasswordReset(email);
      setCountdown(response.resend_after_seconds || 30);
      if (__DEV__ && response.debug_code) {
        console.log("[password-reset] debug code", { email, code: response.debug_code });
      }
    } catch (error: any) {
      if (__DEV__) {
        console.log("[password-reset] resend failed", error?.response?.data || error);
      }
      setErrorMessage(parseBackendError(error));
    } finally {
      setResending(false);
    }
  };

  return (
    <AuroraBackground variant="romantic">
      <View pointerEvents="none" style={styles.pageTintLayer}>
        <View style={styles.pageTintBase} />
        <View style={styles.pageTintOrbTop} />
        <View style={styles.pageTintOrbBottom} />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.container}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(20, insets.bottom + 10) },
          ]}
        >
          <View style={styles.layout}>
            <View style={styles.topSection}>
              <View style={styles.shell}>
                <View style={styles.brandHeader}>
                  <View style={styles.logoBadge}>
                    <Image source={APP_LOGO_SOURCE} style={styles.logo} resizeMode="cover" />
                  </View>
                  <Text style={styles.brandWordmark}>CampusMatch</Text>
                </View>

                <Animated.View
                  style={[
                    styles.hero,
                    {
                      opacity: heroAnim,
                      transform: [
                        {
                          translateY: heroAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: [12, 0],
                          }),
                        },
                      ],
                    },
                  ]}
                >
                  <Text style={styles.title}>Check your email</Text>
                  <Text style={styles.subtitle}>Enter the 6-digit code we sent.</Text>
                </Animated.View>

                <Animated.View
                  style={[
                    styles.formStack,
                    {
                      opacity: cardAnim,
                      transform: [
                        {
                          translateY: cardAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: [16, 0],
                          }),
                        },
                      ],
                    },
                  ]}
                >
                  <View style={styles.inboxTag}>
                    <MaterialIcons name="mail-outline" size={16} color={COLORS.secondary} />
                    <Text style={styles.inboxTagText}>
                      {deliveryMode === "console"
                        ? `Code generated for ${maskedEmail}`
                        : `Code sent to ${maskedEmail}`}
                    </Text>
                  </View>

                  {__DEV__ && debugCode ? (
                    <View style={styles.debugPill}>
                      <MaterialIcons name="terminal" size={14} color={COLORS.secondary} />
                      <Text style={styles.debugPillText}>Dev code: {debugCode}</Text>
                    </View>
                  ) : null}

                  <View style={styles.codeBlock}>
                    <Text style={styles.codeLabel}>Verification code</Text>
                    <Text style={styles.codeHint}>Tap below and enter the 6-digit code.</Text>
                    <OtpPinInput
                      value={code}
                      onChangeCode={(nextCode) => {
                        setCode(nextCode);
                        if (errorMessage) {
                          setErrorMessage(null);
                        }
                      }}
                      autoFocus
                      disabled={loading}
                    />
                  </View>

                  {errorMessage ? <Text style={styles.formErrorText}>{errorMessage}</Text> : null}

                  <Pressable
                    style={[styles.primaryButton, !canSubmit && styles.buttonDisabled]}
                    onPress={handleVerify}
                    disabled={!canSubmit}
                  >
                    <View style={styles.primaryButtonInner}>
                      {loading ? (
                        <ActivityIndicator
                          size="small"
                          color={COLORS.white}
                          style={styles.buttonSpinner}
                        />
                      ) : null}
                      <Text style={styles.buttonText}>{loading ? "Verifying..." : "Verify code"}</Text>
                    </View>
                  </Pressable>

                  <View style={styles.actionRow}>
                    <Pressable
                      onPress={() =>
                        router.replace({ pathname: "/forgot-password", params: { email } })
                      }
                      disabled={loading || resending}
                      style={({ pressed }) => [
                        styles.backButton,
                        pressed && styles.backButtonPressed,
                      ]}
                    >
                      <Text style={styles.backButtonText}>Change email</Text>
                    </Pressable>
                    <Pressable
                      onPress={handleResend}
                      disabled={countdown > 0 || resending || loading}
                      style={({ pressed }) => [
                        styles.resendChip,
                        pressed && countdown <= 0 && !resending && !loading
                          ? styles.resendChipPressed
                          : null,
                        countdown > 0 || resending || loading ? styles.resendChipDisabled : null,
                      ]}
                    >
                      <Text style={styles.resendChipText}>
                        {resending ? "Sending..." : countdown > 0 ? `Resend in ${countdown}s` : "Resend"}
                      </Text>
                    </Pressable>
                  </View>
                </Animated.View>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </AuroraBackground>
  );
}

const styles = StyleSheet.create({
  pageTintLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  pageTintBase: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(236,231,247,0.72)",
  },
  pageTintOrbTop: {
    position: "absolute",
    top: -120,
    right: -70,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: "rgba(154,123,222,0.18)",
  },
  pageTintOrbBottom: {
    position: "absolute",
    bottom: -130,
    left: -70,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: "rgba(118,188,224,0.14)",
  },
  container: {
    flex: 1,
    backgroundColor: THEME_BG,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 26,
    backgroundColor: THEME_BG,
  },
  layout: {
    flex: 1,
    justifyContent: "space-between",
    minHeight: "100%",
  },
  topSection: {
    flex: 1,
    justifyContent: "center",
    paddingTop: 0,
  },
  shell: {
    width: "100%",
    maxWidth: 366,
    alignSelf: "center",
  },
  brandHeader: {
    alignItems: "center",
    marginBottom: 18,
  },
  logoBadge: {
    width: 66,
    height: 66,
    borderRadius: 33,
    borderWidth: 1,
    borderColor: "rgba(141,106,217,0.22)",
    backgroundColor: "rgba(255,255,255,0.8)",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    shadowColor: "#8D6AD9",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 5,
  },
  logo: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  brandWordmark: {
    marginTop: 10,
    fontSize: 32,
    lineHeight: 36,
    color: "#2F1A3D",
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  hero: {
    alignItems: "center",
    gap: 4,
    marginBottom: 6,
  },
  title: {
    fontSize: 20,
    lineHeight: 25,
    fontWeight: "700",
    color: COLORS.textStrong,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 16,
    color: "rgba(41,24,47,0.58)",
    fontWeight: "500",
    textAlign: "center",
    maxWidth: 320,
  },
  formStack: {
    gap: 12,
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  inboxTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 15,
    backgroundColor: "#FAFAFA",
    borderWidth: 1,
    borderColor: "#DBDBDB",
  },
  inboxTagText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 15,
    color: COLORS.textStrong,
    fontWeight: "500",
  },
  debugPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "rgba(79,175,132,0.12)",
    borderWidth: 1,
    borderColor: "rgba(79,175,132,0.18)",
  },
  debugPillText: {
    fontSize: 12,
    color: COLORS.textStrong,
    fontWeight: "600",
  },
  codeBlock: {
    gap: 0,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  codeLabel: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "700",
    color: COLORS.textStrong,
  },
  codeHint: {
    marginTop: 4,
    marginBottom: 14,
    fontSize: 12,
    lineHeight: 16,
    color: "rgba(41,24,47,0.56)",
    fontWeight: "500",
  },
  otpWrap: {
    width: "100%",
  },
  hiddenOtpInput: {
    position: "absolute",
    opacity: 0,
    width: 1,
    height: 1,
  },
  otpRow: {
    width: "100%",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  otpCell: {
    width: 45,
    height: 60,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#DBDBDB",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  otpCellFilled: {
    borderColor: "#D2D2D2",
  },
  otpCellFocused: {
    borderWidth: 2,
    borderColor: COLORS.primary,
    shadowColor: "rgba(141,106,217,0.38)",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 2,
  },
  otpCellDisabled: {
    opacity: 0.65,
  },
  otpCellText: {
    fontSize: 20,
    fontWeight: "700",
    color: COLORS.textStrong,
    textAlign: "center",
  },
  formErrorText: {
    marginTop: -2,
    marginBottom: 0,
    color: "#FF4D4F",
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "600",
  },
  primaryButton: {
    borderRadius: 15,
    backgroundColor: COLORS.primary,
    minHeight: 48,
    alignItems: "stretch",
    justifyContent: "center",
    overflow: "hidden",
    shadowColor: "#2F1A3D",
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  primaryButtonInner: {
    minHeight: 48,
    paddingVertical: 10,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  buttonSpinner: {
    marginRight: 8,
  },
  buttonText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  actionRow: {
    marginTop: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  backButton: {
    alignSelf: "center",
    borderRadius: 999,
    paddingHorizontal: 2,
    paddingVertical: 2,
  },
  backButtonPressed: {
    backgroundColor: "rgba(141,106,217,0.12)",
  },
  backButtonText: {
    color: "rgba(108,71,255,0.72)",
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 0.1,
    textDecorationLine: "underline",
  },
  resendChip: {
    minHeight: 34,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "rgba(212,205,220,0.9)",
    backgroundColor: "rgba(255,255,255,0.9)",
    justifyContent: "center",
  },
  resendChipPressed: {
    backgroundColor: "rgba(255,255,255,0.98)",
  },
  resendChipDisabled: {
    opacity: 0.62,
  },
  resendChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.textSoft,
  },
});
