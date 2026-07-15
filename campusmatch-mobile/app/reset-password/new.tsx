import { useEffect, useMemo, useRef, useState } from "react";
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

import { confirmPasswordReset } from "@/src/api/auth";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { THEME_BG } from "@/constants/palette";

const APP_LOGO_SOURCE = require("@/assets/images/campusmatch-logo.png");

const COLORS = {
  primary: "#8D6AD9",
  secondary: "#6E5A88",
  white: "#FFFFFF",
  textStrong: "#29182F",
  textMuted: "#6B5F77",
  error: "#F45F7A",
  success: "#4FAF84",
  textSoft: "rgba(107,95,119,0.72)",
};

type FloatingLabelInputProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  inputRef: RefObject<TextInput | null>;
  error?: string | null;
  onPressContainer?: () => void;
  rightAccessory?: ReactNode;
  textInputProps?: Omit<
    TextInputProps,
    "value" | "onChangeText" | "onFocus" | "onBlur" | "style"
  >;
};

function getPasswordChecks(password: string) {
  return {
    minLength: password.length >= 8,
    hasLetter: /[A-Za-z]/.test(password),
    hasNumber: /\d/.test(password),
  };
}

function getUnmetPasswordRules(checks: ReturnType<typeof getPasswordChecks>) {
  return [
    { key: "minLength", label: "At least 8 characters", met: checks.minLength },
    { key: "hasLetter", label: "Includes a letter", met: checks.hasLetter },
    { key: "hasNumber", label: "Includes a number", met: checks.hasNumber },
  ].filter((rule) => !rule.met);
}

function parseBackendError(error: any) {
  const responseData = error?.response?.data;

  if (Array.isArray(responseData?.password) && responseData.password[0]) {
    return String(responseData.password[0]);
  }

  if (
    Array.isArray(responseData?.confirm_password) &&
    responseData.confirm_password[0]
  ) {
    return String(responseData.confirm_password[0]);
  }

  if (Array.isArray(responseData?.reset_token) && responseData.reset_token[0]) {
    return String(responseData.reset_token[0]);
  }

  if (typeof responseData?.detail === "string") {
    return responseData.detail;
  }

  if (typeof error?.message === "string") {
    return error.message;
  }

  return "We couldn't update your password right now. Please try again.";
}

function FloatingLabelInput({
  label,
  value,
  onChangeText,
  inputRef,
  error,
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
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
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

export default function NewPasswordScreen() {
  const params = useLocalSearchParams<{ email?: string; resetToken?: string }>();
  const insets = useSafeAreaInsets();
  const email = typeof params.email === "string" ? params.email : "";
  const resetToken = typeof params.resetToken === "string" ? params.resetToken : "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const passwordInputRef = useRef<TextInput>(null);
  const confirmInputRef = useRef<TextInput>(null);

  const checks = useMemo(() => getPasswordChecks(password), [password]);
  const unmetRules = useMemo(() => getUnmetPasswordRules(checks), [checks]);
  const shouldShowRules = password.trim().length > 0 && unmetRules.length > 0;
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;
  const canSubmit = checks.minLength && checks.hasLetter && checks.hasNumber && passwordsMatch && !loading;

  const passwordError = submitted
    ? !password
      ? "Create a new password."
      : !checks.minLength || !checks.hasLetter || !checks.hasNumber
        ? "Use at least 8 characters with letters and numbers."
        : null
    : null;
  const confirmPasswordError = submitted
    ? !confirmPassword
      ? "Confirm your new password."
      : password !== confirmPassword
        ? "Passwords do not match."
        : null
    : null;

  const handleUpdatePassword = async () => {
    setSubmitted(true);
    setErrorMessage(null);

    if (!email || !resetToken) {
      setErrorMessage("Your reset session has expired. Start again from the email step.");
      return;
    }

    if (!canSubmit) {
      return;
    }

    try {
      setLoading(true);
      await confirmPasswordReset({
        email,
        reset_token: resetToken,
        password,
        confirm_password: confirmPassword,
      });
      router.replace({
        pathname: "/reset-password/success",
        params: { email },
      });
    } catch (error: any) {
      if (__DEV__) {
        console.log("[password-reset] confirm failed", error?.response?.data || error);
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
        behavior={Platform.select({ ios: "padding", android: "height", default: undefined })}
        style={styles.container}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(20, insets.bottom + 10) },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.shell}>
            <View style={styles.logoBlock}>
              <View style={styles.logoBadge}>
                <Image source={APP_LOGO_SOURCE} style={styles.logo} resizeMode="cover" />
              </View>
              <Text style={styles.brandWordmark}>CampusMatch</Text>
            </View>

            <Text style={styles.title}>Create a new password</Text>
            <Text style={styles.subtitle}>Choose something secure and easy to remember.</Text>

            <View style={styles.formStack}>
              <FloatingLabelInput
                label="New password"
                value={password}
                onChangeText={(nextValue) => {
                  setPassword(nextValue);
                  if (errorMessage) {
                    setErrorMessage(null);
                  }
                }}
                inputRef={passwordInputRef}
                onPressContainer={() => passwordInputRef.current?.focus()}
                textInputProps={{
                  secureTextEntry: !showPassword,
                  autoComplete: "new-password",
                  textContentType: "newPassword",
                  returnKeyType: "next",
                  onSubmitEditing: () => confirmInputRef.current?.focus(),
                }}
                error={passwordError}
                rightAccessory={
                  <Pressable
                    onPress={() => setShowPassword((value) => !value)}
                    style={styles.eyeButton}
                  >
                    <MaterialIcons
                      name={showPassword ? "visibility-off" : "visibility"}
                      size={20}
                      color={COLORS.secondary}
                    />
                  </Pressable>
                }
              />

              {shouldShowRules ? (
                <View style={styles.ruleList}>
                  {unmetRules.map((rule) => (
                    <PasswordRule key={rule.key} label={rule.label} met={rule.met} />
                  ))}
                </View>
              ) : null}

              <FloatingLabelInput
                label="Confirm password"
                value={confirmPassword}
                onChangeText={(nextValue) => {
                  setConfirmPassword(nextValue);
                  if (errorMessage) {
                    setErrorMessage(null);
                  }
                }}
                inputRef={confirmInputRef}
                onPressContainer={() => confirmInputRef.current?.focus()}
                textInputProps={{
                  secureTextEntry: !showConfirmPassword,
                  autoComplete: "new-password",
                  textContentType: "password",
                  returnKeyType: "done",
                  onSubmitEditing: handleUpdatePassword,
                }}
                error={confirmPasswordError}
                rightAccessory={
                  <Pressable
                    onPress={() => setShowConfirmPassword((value) => !value)}
                    style={styles.eyeButton}
                  >
                    <MaterialIcons
                      name={showConfirmPassword ? "visibility-off" : "visibility"}
                      size={20}
                      color={COLORS.secondary}
                    />
                  </Pressable>
                }
              />

              {confirmPassword.length > 0 && passwordsMatch ? (
                <Text style={styles.successText}>Passwords match. You are ready to update.</Text>
              ) : null}

              {errorMessage ? <Text style={styles.formErrorText}>{errorMessage}</Text> : null}

              <Pressable
                style={[styles.primaryButton, !canSubmit && styles.buttonDisabled]}
                onPress={handleUpdatePassword}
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
                  <Text style={styles.buttonText}>{loading ? "Updating password..." : "Update password"}</Text>
                </View>
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.backButton, pressed && styles.backButtonPressed]}
                onPress={() => {
                  if (email) {
                    router.replace({ pathname: "/forgot-password", params: { email } });
                    return;
                  }
                  router.replace("/forgot-password");
                }}
                disabled={loading}
              >
                <Text style={styles.backButtonText}>Start over</Text>
              </Pressable>
            </View>

          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </AuroraBackground>
  );
}

function PasswordRule({ label, met }: { label: string; met: boolean }) {
  return (
    <View style={styles.ruleRow}>
      <MaterialIcons
        name={met ? "check-circle" : "radio-button-unchecked"}
        size={16}
        color={met ? COLORS.success : COLORS.textSoft}
      />
      <Text style={[styles.ruleText, met ? styles.ruleTextMet : null]}>{label}</Text>
    </View>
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
  scrollView: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 26,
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
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "700",
    color: COLORS.textStrong,
    textAlign: "center",
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 18,
    color: "rgba(41,24,47,0.74)",
    textAlign: "center",
    marginHorizontal: 10,
    marginBottom: 10,
    fontWeight: "600",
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
  eyeButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(108,71,255,0.06)",
  },
  fieldErrorText: {
    marginTop: 0,
    paddingHorizontal: 2,
    color: "#FF4D4F",
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: "600",
  },
  ruleList: {
    gap: 8,
    borderRadius: 15,
    paddingHorizontal: 14,
    paddingVertical: 14,
    backgroundColor: "#FAFAFA",
    borderWidth: 1,
    borderColor: "#DBDBDB",
    marginBottom: 2,
  },
  ruleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  ruleText: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textMuted,
    fontWeight: "600",
  },
  ruleTextMet: {
    color: COLORS.textStrong,
  },
  successText: {
    marginTop: -2,
    color: COLORS.success,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "600",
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
});
