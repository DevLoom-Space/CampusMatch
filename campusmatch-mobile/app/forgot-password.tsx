import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { requestPasswordReset } from "@/src/api/auth";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { THEME_BG } from "@/constants/palette";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const APP_LOGO_SOURCE = require("@/assets/images/campusmatch-logo.png");

const COLORS = {
  primary: "#8D6AD9",
  secondary: "#6E5A88",
  white: "#FFFFFF",
  textStrong: "#29182F",
  textMuted: "#6B5F77",
  error: "#F45F7A",
};

type FloatingLabelInputProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  inputRef: RefObject<TextInput | null>;
  error?: string | null;
  onFocus?: () => void;
  onBlur?: () => void;
  onPressContainer?: () => void;
  rightAccessory?: ReactNode;
  textInputProps?: Omit<
    TextInputProps,
    "value" | "onChangeText" | "onFocus" | "onBlur" | "style"
  >;
};

function parseBackendError(error: any) {
  const responseData = error?.response?.data;

  if (typeof responseData?.detail === "string") {
    return responseData.detail;
  }

  if (Array.isArray(responseData?.email) && responseData.email[0]) {
    return String(responseData.email[0]);
  }

  if (typeof error?.message === "string") {
    return error.message;
  }

  return "We couldn't start the reset flow right now. Please try again.";
}

function FloatingLabelInput({
  label,
  value,
  onChangeText,
  inputRef,
  error,
  onFocus,
  onBlur,
  onPressContainer,
  rightAccessory,
  textInputProps,
}: FloatingLabelInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const hasValue = value.trim().length > 0;
  const isActive = isFocused || hasValue;
  const labelAnim = useRef(new Animated.Value(isActive ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(labelAnim, {
      toValue: isActive ? 1 : 0,
      duration: 160,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [isActive, labelAnim]);

  const handleFocus = useCallback(() => {
    setIsFocused(true);
    onFocus?.();
  }, [onFocus]);

  const handleBlur = useCallback(() => {
    setIsFocused(false);
    onBlur?.();
  }, [onBlur]);

  return (
    <View style={styles.floatingFieldWrap}>
      <Pressable
        style={[
          styles.inputContainer,
          isActive && styles.inputContainerFilled,
          isFocused && styles.inputContainerFocused,
          !!error && styles.inputContainerError,
        ]}
        onPress={onPressContainer}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <Animated.Text
          pointerEvents="none"
          style={[
            styles.floatingLabel,
            {
              transform: [
                {
                  translateY: labelAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, -24],
                  }),
                },
                {
                  scale: labelAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1, 0.8],
                  }),
                },
              ],
              color: error ? COLORS.error : isActive ? COLORS.primary : COLORS.textMuted,
            },
          ]}
        >
          {label}
        </Animated.Text>

        <View style={styles.inputRow}>
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={onChangeText}
            onFocus={handleFocus}
            onBlur={handleBlur}
            placeholder=""
            placeholderTextColor="transparent"
            style={styles.floatingInput}
            {...textInputProps}
          />

          {rightAccessory ? <View style={styles.inputAccessory}>{rightAccessory}</View> : null}
        </View>
      </Pressable>

      {error ? <Text style={styles.fieldErrorText}>{error}</Text> : null}
    </View>
  );
}

export default function ForgotPasswordScreen() {
  const params = useLocalSearchParams<{ email?: string }>();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState(typeof params.email === "string" ? params.email : "");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const emailInputRef = useRef<TextInput>(null);
  const heroAnim = useRef(new Animated.Value(0)).current;
  const formAnim = useRef(new Animated.Value(0)).current;

  const normalizedEmail = useMemo(() => email.trim().toLowerCase(), [email]);
  const emailError = submitted
    ? !normalizedEmail
      ? "Email is required."
      : !EMAIL_REGEX.test(normalizedEmail)
        ? "Enter a valid email address."
        : null
    : null;

  const canSubmit = EMAIL_REGEX.test(normalizedEmail) && !loading;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(heroAnim, {
        toValue: 1,
        duration: 360,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(formAnim, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [formAnim, heroAnim]);

  const handleContinue = async () => {
    setSubmitted(true);
    setErrorMessage(null);

    if (!EMAIL_REGEX.test(normalizedEmail)) {
      return;
    }

    try {
      setLoading(true);
      const response = await requestPasswordReset(normalizedEmail);
      router.push({
        pathname: "/reset-password/verify",
        params: {
          email: response.email,
          deliveryMode: response.delivery_mode || "email",
          debugCode: response.debug_code || "",
          resendAfter: String(response.resend_after_seconds || 30),
        },
      });
    } catch (error: any) {
      if (__DEV__) {
        console.log("[password-reset] request failed", error?.response?.data || error);
      }
      setErrorMessage(parseBackendError(error));
    } finally {
      setLoading(false);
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
          <View style={styles.shell}>
            <View style={styles.logoBlock}>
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
                        outputRange: [14, 0],
                      }),
                    },
                  ],
                },
              ]}
            >
              <Text style={styles.title}>Reset password</Text>
              <Text style={styles.subtitle}>We&apos;ll email a secure code to get you back in.</Text>
            </Animated.View>

            <Animated.View
              style={[
                styles.formStack,
                {
                  opacity: formAnim,
                  transform: [
                    {
                      translateY: formAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [18, 0],
                      }),
                    },
                  ],
                },
              ]}
            >
              <FloatingLabelInput
                label="Email"
                value={email}
                onChangeText={setEmail}
                inputRef={emailInputRef}
                onPressContainer={() => emailInputRef.current?.focus()}
                textInputProps={{
                  autoCapitalize: "none",
                  keyboardType: "email-address",
                  autoComplete: "email",
                  textContentType: "emailAddress",
                  returnKeyType: "done",
                  onSubmitEditing: handleContinue,
                }}
                rightAccessory={
                  normalizedEmail ? (
                    <Pressable
                      onPress={() => setEmail("")}
                      hitSlop={10}
                      style={({ pressed }) => [styles.clearButton, pressed ? styles.clearButtonPressed : null]}
                    >
                      <MaterialIcons name="close" size={16} color={COLORS.secondary} />
                    </Pressable>
                  ) : null
                }
                error={emailError}
              />

              <Text style={styles.helperText}>Enter the email on your account.</Text>

              {errorMessage ? <Text style={styles.formErrorText}>{errorMessage}</Text> : null}

              <Pressable
                style={[styles.primaryButton, !canSubmit && styles.buttonDisabled]}
                onPress={handleContinue}
                disabled={!canSubmit}
              >
                <Animated.View style={styles.primaryButtonInner}>
                  {loading ? (
                    <ActivityIndicator
                      size="small"
                      color={COLORS.white}
                      style={styles.buttonSpinner}
                    />
                  ) : null}
                  <Text style={styles.buttonText}>{loading ? "Sending code..." : "Continue"}</Text>
                </Animated.View>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.backButton,
                  pressed && styles.backButtonPressed,
                ]}
                onPress={() => {
                  if (normalizedEmail) {
                    router.replace({
                      pathname: "/login",
                      params: { prefillEmail: normalizedEmail },
                    });
                    return;
                  }
                  router.replace("/login");
                }}
                disabled={loading}
              >
                <Text style={styles.backButtonText}>Back to login</Text>
              </Pressable>
            </Animated.View>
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
    justifyContent: "center",
    backgroundColor: THEME_BG,
  },
  shell: {
    width: "100%",
    maxWidth: 366,
    alignSelf: "center",
  },
  logoBlock: {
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
    gap: 6,
    marginBottom: 10,
  },
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "700",
    color: COLORS.textStrong,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 18,
    color: "rgba(41,24,47,0.74)",
    fontWeight: "600",
    textAlign: "center",
    maxWidth: 320,
  },
  formStack: {
    gap: 12,
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  floatingFieldWrap: {
    gap: 7,
  },
  inputContainer: {
    marginTop: 16,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#DBDBDB",
    backgroundColor: "#FAFAFA",
    height: 55,
    justifyContent: "center",
    overflow: "visible",
  },
  inputContainerFilled: {
    borderColor: "#DBDBDB",
    backgroundColor: "#FAFAFA",
  },
  inputContainerFocused: {
    borderColor: COLORS.primary,
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  inputContainerError: {
    borderColor: "#FF4D4F",
  },
  floatingLabel: {
    position: "absolute",
    left: 14,
    top: 16,
    fontSize: 14,
    fontWeight: "600",
    letterSpacing: 0.1,
    backgroundColor: "#F7F5FC",
    paddingHorizontal: 4,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 10,
    height: 55,
  },
  floatingInput: {
    flex: 1,
    color: COLORS.textStrong,
    fontSize: 15,
    paddingHorizontal: 0,
    paddingVertical: 12,
    height: 55,
    textAlignVertical: "center",
    includeFontPadding: false,
  },
  inputAccessory: {
    flexShrink: 0,
    justifyContent: "center",
  },
  fieldErrorText: {
    marginTop: 0,
    paddingHorizontal: 2,
    color: "#FF4D4F",
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: "600",
  },
  helperText: {
    marginTop: -2,
    fontSize: 12.5,
    lineHeight: 16,
    color: "rgba(41,24,47,0.62)",
    fontWeight: "500",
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
    borderRadius: 16,
    backgroundColor: COLORS.primary,
    minHeight: 54,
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
    minHeight: 54,
    paddingVertical: 15,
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
  backButton: {
    alignSelf: "center",
    minWidth: 220,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: "center",
    minHeight: 32,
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
  clearButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(181, 103, 217, 0.24)",
    backgroundColor: "rgba(255,255,255,0.74)",
    alignItems: "center",
    justifyContent: "center",
  },
  clearButtonPressed: {
    backgroundColor: "rgba(255,255,255,0.96)",
  },
});
