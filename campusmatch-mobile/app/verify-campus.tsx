import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import { THEME_BG, AppPalette } from "@/constants/palette";
import { GlassCard } from "@/components/ui/glass-card";

import { confirmSchoolEmailCode, getMe, verifySchoolEmail } from "../src/api/auth";
import { getProfile, isProfileSetupComplete } from "../src/api/profile";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const COLORS = {
  primary: "#6F7BFF",
  secondary: "#36C6BD",
  accent: "#F45F7A",
  textStrong: "#29182F",
  textMuted: "#6B5F77",
  inputBg: "rgba(255,255,255,0.84)",
  inputBorder: "rgba(111,123,255,0.2)",
  inputFocusBorder: "rgba(111,123,255,0.5)",
};

export default function VerifyCampusScreen() {
  const { prefillEmail, codeSent, prefillCode } = useLocalSearchParams<{ prefillEmail?: string; codeSent?: string; prefillCode?: string }>();
  const [schoolEmail, setSchoolEmail] = useState(prefillEmail || "");
  const [code, setCode] = useState(prefillCode || "");
  const [codeRequested, setCodeRequested] = useState(codeSent === "1");
  const [expiresIn, setExpiresIn] = useState<number | null>(null);
  const [resendCooldown, setResendCooldown] = useState(codeSent === "1" ? 30 : 0);
  const [loading, setLoading] = useState(false);
  const [codeSentModalVisible, setCodeSentModalVisible] = useState(false);
  const [verificationSuccessVisible, setVerificationSuccessVisible] = useState(false);
  const [verifiedCampusName, setVerifiedCampusName] = useState<string | null>(null);
  const [isEmailFocused, setIsEmailFocused] = useState(false);
  const [isCodeFocused, setIsCodeFocused] = useState(false);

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
        if (me.is_verified && me.campus) {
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
    const email = schoolEmail.trim().toLowerCase();
    if (!EMAIL_REGEX.test(email)) {
      Alert.alert("Invalid email", "Enter a valid school email, e.g. name@ku.ac.ke");
      return;
    }

    try {
      setLoading(true);
      const result = await verifySchoolEmail(email);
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
            : "Backend is in console mode. Check backend terminal logs for the code."
        );
      } else {
        setCodeSentModalVisible(true);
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
        "Campus domain not recognized. Use your valid school email.";
      Alert.alert("Verification failed", String(message));
    } finally {
      setLoading(false);
    }
  }, [schoolEmail]);

  useEffect(() => {
    if (!prefillEmail || codeSent === "1" || codeRequested || loading) {
      return;
    }

    void handleRequestCode();
  }, [prefillEmail, codeSent, codeRequested, loading, handleRequestCode]);

  const handleConfirmCode = async () => {
    const email = schoolEmail.trim().toLowerCase();
    const cleanCode = code.trim();

    if (!EMAIL_REGEX.test(email)) {
      Alert.alert("Invalid email", "Enter a valid school email, e.g. name@ku.ac.ke");
      return;
    }

    if (cleanCode.length !== 6) {
      Alert.alert("Invalid code", "Enter the 6-digit code sent to your email.");
      return;
    }

    try {
      setLoading(true);
      const result = await confirmSchoolEmailCode(email, cleanCode);
      setVerifiedCampusName(result?.campus || null);
      setVerificationSuccessVisible(true);
    } catch (error: any) {
      const backend = error?.response?.data;
      const message =
        backend?.code?.[0] ||
        backend?.school_email?.[0] ||
        backend?.detail ||
        "Invalid or expired code. Request a new one and try again.";
      Alert.alert("Verification failed", String(message));
    } finally {
      setLoading(false);
    }
  };

  const handleContinueAfterVerification = useCallback(() => {
    setVerificationSuccessVisible(false);
    router.replace("/profile-setup");
  }, []);

  return (
    <AuroraBackground variant="romantic">
      <Modal
        transparent
        visible={codeSentModalVisible}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setCodeSentModalVisible(false)}
      >
        <View style={styles.infoModalBackdrop}>
          <View style={styles.infoModalCard}>
            <View style={styles.infoModalIconWrap}>
              <MaterialIcons name="mark-email-read" size={24} color={COLORS.primary} />
            </View>
            <Text style={styles.infoModalTitle}>Code sent</Text>
            <Text style={styles.infoModalBody}>Check your inbox for the verification code.</Text>

            <Pressable
              style={({ pressed }) => [
                styles.infoModalButtonOuter,
                pressed && styles.buttonDisabled,
              ]}
              onPress={() => setCodeSentModalVisible(false)}
            >
              <LinearGradient
                colors={["#FF7BA5", "#DE5CBA", "#8F86FF"]}
                start={{ x: 0, y: 0.2 }}
                end={{ x: 1, y: 1 }}
                style={styles.infoModalButton}
              >
                <Text style={styles.infoModalButtonText}>Got it</Text>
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
        <View style={styles.infoModalBackdrop}>
          <View style={styles.infoModalCard}>
            <View style={[styles.infoModalIconWrap, styles.successModalIconWrap]}>
              <MaterialIcons name="task-alt" size={24} color="#36B987" />
            </View>
            <Text style={styles.infoModalTitle}>Campus verified</Text>
            <Text style={styles.infoModalBody}>
              {verifiedCampusName
                ? `Your account is now verified for ${verifiedCampusName}.`
                : "Your account has been verified successfully."}
            </Text>

            <Pressable
              style={({ pressed }) => [
                styles.infoModalButtonOuter,
                pressed && styles.buttonDisabled,
              ]}
              onPress={handleContinueAfterVerification}
            >
              <LinearGradient
                colors={["#FF7BA5", "#DE5CBA", "#8F86FF"]}
                start={{ x: 0, y: 0.2 }}
                end={{ x: 1, y: 1 }}
                style={styles.infoModalButton}
              >
                <Text style={styles.infoModalButtonText}>Continue</Text>
              </LinearGradient>
            </Pressable>
          </View>
        </View>
      </Modal>

      <View pointerEvents="none" style={styles.pageTintLayer}>
        <View style={styles.pageTintBase} />
        <View style={styles.pageTintOrbTop} />
        <View style={styles.pageTintOrbBottom} />
      </View>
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
          <View style={styles.titleIconWrap}>
            <MaterialIcons name="school" size={22} color={COLORS.primary} />
          </View>
          <Text style={styles.title}>Verify School Email</Text>
          <Text style={styles.subtitle}>
            Verify your school email to confirm campus identity and unlock verified-only perks.
          </Text>

          <View style={styles.heroMetaRow}>
            <View style={styles.heroMetaPill}>
              <MaterialIcons name="verified-user" size={12} color={COLORS.primary} />
              <Text style={styles.heroMetaText}>Trust boosted</Text>
            </View>
            <View style={styles.heroMetaPillSoft}>
              <MaterialIcons name="local-offer" size={12} color={COLORS.secondary} />
              <Text style={styles.heroMetaTextSoft}>Premium savings</Text>
            </View>
          </View>

          <GlassCard style={styles.card} intensity={40}>
            <TextInput
              placeholder="School email (e.g. name@ku.ac.ke)"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              disableFullscreenUI
              autoCorrect={false}
              value={schoolEmail}
              onChangeText={setSchoolEmail}
              onFocus={() => setIsEmailFocused(true)}
              onBlur={() => setIsEmailFocused(false)}
              style={[styles.input, isEmailFocused && styles.inputFocused]}
            />

            {codeRequested && (
              <View style={styles.codeBlock}>
                <Text style={styles.codeLabel}>Verification code</Text>
                <Text style={styles.codeHint}>Enter the 6-digit code sent to your inbox.</Text>
                <TextInput
                  placeholder="Enter 6-digit verification code"
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  disableFullscreenUI
                  autoCorrect={false}
                  value={code}
                  onChangeText={setCode}
                  onFocus={() => setIsCodeFocused(true)}
                  onBlur={() => setIsCodeFocused(false)}
                  style={[styles.input, styles.codeInput, isCodeFocused && styles.inputFocused]}
                  maxLength={6}
                />
              </View>
            )}

            <Pressable
              style={[styles.buttonOuter, loading && styles.buttonDisabled]}
              onPress={codeRequested ? handleConfirmCode : handleRequestCode}
              disabled={loading}
            >
              <LinearGradient
                colors={["#FF7BA5", "#DE5CBA", "#8F86FF"]}
                start={{ x: 0, y: 0.2 }}
                end={{ x: 1, y: 1 }}
                style={styles.button}
              >
                <Text style={styles.buttonText}>
                  {loading ? "Please wait..." : codeRequested ? "Confirm code" : "Send verification code"}
                </Text>
              </LinearGradient>
            </Pressable>

            {codeRequested && (
              <Pressable
                style={[
                  styles.secondaryButton,
                  (loading || resendCooldown > 0) && styles.buttonDisabled,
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
              <Text style={styles.helperText}>Code expires in about {Math.max(1, Math.floor(expiresIn / 60))} minutes.</Text>
            ) : null}

            <Pressable style={[styles.secondaryButton, styles.tertiaryButton]} onPress={() => router.replace("/login") }>
              <Text style={styles.tertiaryButtonText}>Back to login</Text>
            </Pressable>
          </GlassCard>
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
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 24,
    backgroundColor: THEME_BG,
  },
  card: {
    borderRadius: 15,
    paddingHorizontal: 22,
    paddingVertical: 18,
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
    backgroundColor: AppPalette.background.surfaceSolid,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  titleIconWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 10,
    backgroundColor: "rgba(240,242,255,0.92)",
    borderWidth: 1,
    borderColor: "rgba(111,123,255,0.3)",
  },
  title: {
    fontSize: 35,
    fontWeight: "800",
    color: COLORS.textStrong,
    textAlign: "center",
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 14.5,
    color: COLORS.textMuted,
    textAlign: "center",
    marginBottom: 14,
    lineHeight: 20,
  },
  heroMetaRow: {
    flexDirection: "row",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 16,
  },
  heroMetaPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(111,123,255,0.11)",
    borderWidth: 1,
    borderColor: "rgba(111,123,255,0.2)",
  },
  heroMetaPillSoft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(54,198,189,0.14)",
    borderWidth: 1,
    borderColor: "rgba(54,198,189,0.22)",
  },
  heroMetaText: {
    color: COLORS.primary,
    fontSize: 11.5,
    fontWeight: "800",
  },
  heroMetaTextSoft: {
    color: "#249B90",
    fontSize: 11.5,
    fontWeight: "800",
  },
  input: {
    backgroundColor: COLORS.inputBg,
    color: COLORS.textStrong,
    borderRadius: 15,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 12,
    fontSize: 15,
    borderWidth: 1,
    borderColor: "rgba(141,106,217,0.14)",
    shadowColor: "#6F7BFF",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 0,
    minHeight: 46,
  },
  inputFocused: {
    borderColor: COLORS.inputFocusBorder,
    shadowColor: "#6F7BFF",
    shadowOffset: { width: 0, height: 7 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 2,
  },
  codeBlock: {
    marginBottom: 10,
  },
  codeLabel: {
    color: COLORS.textStrong,
    fontSize: 13,
    fontWeight: "800",
  },
  codeHint: {
    marginTop: 4,
    marginBottom: 10,
    color: COLORS.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  codeInput: {
    marginBottom: 0,
  },
  buttonOuter: {
    borderRadius: 15,
    overflow: "hidden",
    marginTop: 4,
  },
  button: {
    borderRadius: 15,
    paddingVertical: 15,
    alignItems: "center",
    shadowColor: "#D456A2",
    shadowOffset: { width: 0, height: 9 },
    shadowOpacity: 0.28,
    shadowRadius: 14,
    elevation: 6,
  },
  buttonDisabled: {
    opacity: 0.64,
  },
  buttonText: {
    color: "white",
    fontSize: 15.5,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  secondaryButton: {
    borderRadius: 15,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: 11,
    borderWidth: 1,
    borderColor: "rgba(141,106,217,0.16)",
    backgroundColor: "rgba(255,255,255,0.66)",
  },
  secondaryButtonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  secondaryButtonText: {
    color: "#5B61D6",
    fontSize: 13.5,
    fontWeight: "700",
  },
  tertiaryButton: {
    backgroundColor: "rgba(255,255,255,0.8)",
    borderColor: "rgba(141,106,217,0.14)",
  },
  tertiaryButtonText: {
    color: "#7B6D93",
    fontSize: 13.5,
    fontWeight: "700",
  },
  helperText: {
    color: COLORS.textMuted,
    fontSize: 12,
    textAlign: "center",
    marginTop: 10,
  },
  infoModalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(24, 16, 37, 0.4)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  infoModalCard: {
    width: "100%",
    maxWidth: 340,
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingVertical: 22,
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.96)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.8)",
    shadowColor: "#8D6AD9",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 9,
  },
  infoModalIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
    backgroundColor: "rgba(111,123,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(111,123,255,0.22)",
  },
  successModalIconWrap: {
    backgroundColor: "rgba(54,185,135,0.13)",
    borderColor: "rgba(54,185,135,0.26)",
  },
  infoModalTitle: {
    color: COLORS.textStrong,
    fontSize: 24,
    fontWeight: "800",
    textAlign: "center",
  },
  infoModalBody: {
    marginTop: 7,
    color: COLORS.textMuted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  infoModalButtonOuter: {
    width: "100%",
    marginTop: 18,
    borderRadius: 14,
    overflow: "hidden",
  },
  infoModalButton: {
    width: "100%",
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  infoModalButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
});
