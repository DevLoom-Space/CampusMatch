import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { MaterialIcons } from "@expo/vector-icons";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { THEME_BG } from "@/constants/palette";

import {
  confirmSchoolEmailCode,
  getMe,
  verifySchoolEmail,
} from "../src/api/auth";
import { getProfile, isProfileSetupComplete } from "../src/api/profile";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const COLORS = {
  primary: "#8D6AD9",
  secondary: "#6E5A88",
  white: "#FFFFFF",
  textStrong: "#29182F",
  textMuted: "#6B5F77",
  error: "#F45F7A",
  outline: "rgba(41,24,47,0.08)",
  surface: "rgba(255,255,255,0.96)",
};

export default function VerifyEmailScreen() {
  const { prefillEmail, codeSent, prefillCode } = useLocalSearchParams<{
    prefillEmail?: string;
    codeSent?: string;
    prefillCode?: string;
  }>();

  const [email] = useState(prefillEmail || "");
  const [code, setCode] = useState(prefillCode || "");
  const [codeRequested, setCodeRequested] = useState(codeSent === "1");
  const [expiresIn, setExpiresIn] = useState<number | null>(null);
  const [resendCooldown, setResendCooldown] = useState(codeSent === "1" ? 30 : 0);
  const [loading, setLoading] = useState(false);
  const [verificationSuccessVisible, setVerificationSuccessVisible] = useState(false);
  const [codeResendConfirmationVisible, setCodeResendConfirmationVisible] = useState(false);
  const [isEmailFocused, setIsEmailFocused] = useState(false);
  const [isCodeFocused, setIsCodeFocused] = useState(false);
  const verifyButtonDisabled = loading || (codeRequested && code.trim().length === 0);
  const isEmailReadOnly = !!prefillEmail || codeRequested;

  useEffect(() => {
    if (resendCooldown <= 0) return;

    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    const ensureSignedIn = async () => {
      try {
        const me = await getMe();
        if (me.is_email_verified) {
          const profile = await getProfile();
          if (!isProfileSetupComplete(profile)) {
            router.replace("/profile-setup");
            return;
          }
          router.replace("/(tabs)/home");
        }
      } catch {
        if (!prefillEmail) {
          router.replace("/login");
        }
      }
    };

    ensureSignedIn();
  }, [prefillEmail]);

  const handleRequestCode = useCallback(async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(normalizedEmail)) {
      Alert.alert("Invalid email", "Enter a valid email address.");
      return;
    }

    try {
      setLoading(true);
      const result = await verifySchoolEmail(normalizedEmail);
      setCodeRequested(true);
      setExpiresIn(result.expires_in_seconds);
      setResendCooldown(result.resend_after_seconds || 30);
      if (result.debug_code) {
        setCode(result.debug_code);
      }

      if (result.delivery_mode === "console") {
        Alert.alert(
          "Email not configured",
          result.debug_code
            ? `Backend is in console mode. Use this code: ${result.debug_code}`
            : "Backend is in console mode. Check backend logs for the code."
        );
      } else {
        setCodeResendConfirmationVisible(true);
      }
    } catch (error: any) {
      const backend = error?.response?.data;
      const retryAfter = Number(backend?.retry_after_seconds || 0);
      if (retryAfter > 0) {
        setResendCooldown(retryAfter);
      }
      const message =
        backend?.school_email?.[0] ||
        backend?.detail ||
        "We couldn't send a code. Try again in a moment.";
      Alert.alert("Send failed", String(message));
    } finally {
      setLoading(false);
    }
  }, [email]);

  useEffect(() => {
    if (!prefillEmail || codeSent === "1" || codeRequested || loading) {
      return;
    }

    void handleRequestCode();
  }, [prefillEmail, codeSent, codeRequested, loading, handleRequestCode]);

  const handleConfirmCode = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    const cleanCode = code.trim();

    if (!EMAIL_REGEX.test(normalizedEmail)) {
      Alert.alert("Invalid email", "Enter a valid email address.");
      return;
    }

    if (cleanCode.length !== 6) {
      Alert.alert("Invalid code", "Enter the 6-digit code we sent.");
      return;
    }

    try {
      setLoading(true);
      await confirmSchoolEmailCode(normalizedEmail, cleanCode);
      setVerificationSuccessVisible(true);
    } catch (error: any) {
      const backend = error?.response?.data;
      const message =
        backend?.code?.[0] ||
        backend?.school_email?.[0] ||
        backend?.detail ||
        "That code doesn’t look right. Try again.";
      Alert.alert("Verification failed", String(message));
    } finally {
      setLoading(false);
    }
  };

  const handleContinueAfterVerification = useCallback(() => {
    setVerificationSuccessVisible(false);
    router.replace("/profile-setup");
  }, []);

  const handleCloseCodeResendConfirmation = useCallback(() => {
    setCodeResendConfirmationVisible(false);
  }, []);

  return (
    <AuroraBackground variant="romantic">
      <Modal
        transparent
        visible={codeResendConfirmationVisible}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={handleCloseCodeResendConfirmation}
      >
        <View style={styles.successModalBackdrop}>
          <View style={styles.successModalCard}>
            <View style={styles.successIconWrap}>
              <MaterialIcons name="mark-email-read" size={24} color={COLORS.primary} />
            </View>
            <Text style={styles.successTitle}>Check your email</Text>
            <Text style={styles.successBody}>We sent you a confirmation code.</Text>

            <Pressable
              style={({ pressed }) => [
                styles.successButtonOuter,
                pressed && styles.buttonPressed,
              ]}
              onPress={handleCloseCodeResendConfirmation}
            >
              <LinearGradient
                colors={["#A89BD6", "#8D6AD9", "#7A5EBF"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.successButton}
              >
                <Text style={styles.successButtonText}>Got it</Text>
              </LinearGradient>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal
        transparent
        visible={verificationSuccessVisible}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={handleContinueAfterVerification}
      >
        <View style={styles.successModalBackdrop}>
          <View style={styles.successModalCard}>
            <View style={styles.successIconWrap}>
              <MaterialIcons name="check-circle" size={24} color={COLORS.primary} />
            </View>
            <Text style={styles.successTitle}>Email verified</Text>
            <Text style={styles.successBody}>Your account has been confirmed successfully.</Text>

            <Pressable
              style={({ pressed }) => [
                styles.successButtonOuter,
                pressed && styles.buttonPressed,
              ]}
              onPress={handleContinueAfterVerification}
            >
              <LinearGradient
                colors={["#A89BD6", "#8D6AD9", "#7A5EBF"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.successButton}
              >
                <Text style={styles.successButtonText}>Continue</Text>
              </LinearGradient>
            </Pressable>
          </View>
        </View>
      </Modal>

      <LinearGradient
        colors={["rgba(255,255,255,0.95)", "rgba(247,244,255,0.98)", "rgba(240,236,255,0.98)"]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={styles.backgroundGradient}
      />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.formWrapper}>
            <View style={styles.titleIconWrap}>
              <MaterialIcons name="mark-email-read" size={20} color={COLORS.primary} />
            </View>
            <Text style={styles.title}>Check your email</Text>
            <Text style={styles.subtitle}>
              We sent a confirmation code to verify your account.
            </Text>

            <View style={styles.formStack}>
              <TextInput
                placeholder="Email"
                placeholderTextColor={COLORS.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
                textContentType="emailAddress"
                disableFullscreenUI
                autoCorrect={false}
                value={email}
                editable={!isEmailReadOnly}
                selectTextOnFocus={!isEmailReadOnly}
                onFocus={() => setIsEmailFocused(true)}
                onBlur={() => setIsEmailFocused(false)}
                style={[
                  styles.input,
                  isEmailReadOnly && styles.readOnlyInput,
                  isEmailFocused && styles.inputFocused,
                ]}
              />

              {codeRequested && (
                <TextInput
                  placeholder="Confirmation code"
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  disableFullscreenUI
                  autoCorrect={false}
                  value={code}
                  onChangeText={setCode}
                  style={[styles.input, isCodeFocused && styles.inputFocused]}
                  maxLength={6}
                  onFocus={() => setIsCodeFocused(true)}
                  onBlur={() => setIsCodeFocused(false)}
                />
              )}

              <Pressable
                style={({ pressed }) => [
                  styles.primaryButton,
                  verifyButtonDisabled && styles.buttonDisabled,
                  pressed && styles.buttonPressed,
                ]}
                onPress={codeRequested ? handleConfirmCode : handleRequestCode}
                disabled={verifyButtonDisabled}
              >
                <LinearGradient
                  colors={["#A89BD6", "#8D6AD9", "#7A5EBF"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.primaryButtonInner}
                >
                  <Text style={styles.buttonText}>
                    {loading
                      ? "Please wait..."
                      : codeRequested
                        ? "Verify email"
                        : "Send confirmation code"}
                  </Text>
                </LinearGradient>
              </Pressable>

              {codeRequested && (
                <Pressable
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    (loading || resendCooldown > 0) && styles.buttonDisabled,
                    pressed && !loading && resendCooldown <= 0 && styles.buttonPressed,
                  ]}
                  onPress={handleRequestCode}
                  disabled={loading || resendCooldown > 0}
                >
                  <View style={styles.secondaryButtonRow}>
                    <MaterialIcons
                      name={resendCooldown > 0 ? "timer" : "refresh"}
                      size={14}
                      color={COLORS.primary}
                    />
                    <Text style={styles.secondaryButtonText}>
                      {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend code"}
                    </Text>
                  </View>
                </Pressable>
              )}

              {codeRequested && expiresIn ? (
                <Text style={styles.helperText}>
                  Code expires in about {Math.max(1, Math.floor(expiresIn / 60))} minutes.
                </Text>
              ) : null}

              <Pressable
                style={({ pressed }) => [
                  styles.tertiaryButton,
                  pressed && styles.buttonPressed,
                ]}
                onPress={() => router.replace("/login")}
              >
                <Text style={styles.tertiaryButtonText}>Back to login</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </AuroraBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME_BG,
  },
  backgroundGradient: {
    ...StyleSheet.absoluteFillObject,
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 40,
    backgroundColor: THEME_BG,
  },
  formWrapper: {
    alignItems: "center",
  },
  titleIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 12,
    backgroundColor: "rgba(141,106,217,0.1)",
    borderWidth: 1,
    borderColor: "rgba(141,106,217,0.2)",
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: COLORS.textStrong,
    textAlign: "center",
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.textMuted,
    textAlign: "center",
    marginBottom: 24,
    lineHeight: 20,
    paddingHorizontal: 12,
  },
  formStack: {
    width: "100%",
    maxWidth: 320,
    gap: 12,
  },
  input: {
    backgroundColor: "#FAFAFA",
    color: COLORS.textStrong,
    borderRadius: 15,
    paddingHorizontal: 16,
    paddingVertical: 13,
    minHeight: 55,
    fontSize: 15,
    fontWeight: "500",
    borderWidth: 1,
    borderColor: "#DBDBDB",
  },
  inputFocused: {
    borderColor: "rgba(141,106,217,0.6)",
    backgroundColor: "#FFFFFF",
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 2,
  },
  readOnlyInput: {
    color: "#8D7A9A",
    opacity: 0.95,
    backgroundColor: "rgba(250,250,250,0.7)",
  },
  primaryButton: {
    borderRadius: 15,
    overflow: "hidden",
    width: "100%",
    marginTop: 4,
  },
  primaryButtonInner: {
    borderRadius: 15,
    width: "100%",
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  buttonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  secondaryButton: {
    borderRadius: 15,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: 8,
    borderWidth: 1,
    borderColor: "rgba(141,106,217,0.2)",
    backgroundColor: "rgba(141,106,217,0.08)",
  },
  secondaryButtonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  tertiaryButton: {
    backgroundColor: "rgba(141,106,217,0.06)",
    borderColor: "rgba(141,106,217,0.15)",
  },
  secondaryButtonText: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: "700",
  },
  tertiaryButtonText: {
    color: COLORS.textMuted,
    fontSize: 14,
    fontWeight: "700",
  },
  buttonPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.92,
  },
  helperText: {
    color: COLORS.textMuted,
    fontSize: 12,
    textAlign: "center",
    marginTop: 8,
  },
  successModalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(27, 15, 44, 0.38)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  successModalCard: {
    width: "100%",
    maxWidth: 320,
    borderRadius: 20,
    paddingHorizontal: 22,
    paddingVertical: 22,
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.98)",
    borderWidth: 1,
    borderColor: "rgba(230,223,238,0.96)",
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.15,
    shadowRadius: 24,
    elevation: 6,
  },
  successIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
    backgroundColor: "rgba(141,106,217,0.1)",
    borderWidth: 1,
    borderColor: "rgba(141,106,217,0.2)",
  },
  successTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "800",
    color: COLORS.textStrong,
    textAlign: "center",
    letterSpacing: -0.2,
  },
  successBody: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textMuted,
    textAlign: "center",
  },
  successButtonOuter: {
    width: "100%",
    borderRadius: 15,
    overflow: "hidden",
    marginTop: 16,
  },
  successButton: {
    width: "100%",
    borderRadius: 15,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  successButtonText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
});
