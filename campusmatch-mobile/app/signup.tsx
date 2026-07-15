import { useMemo, useState, useRef, useEffect, useCallback } from "react";
import type { ReactNode, RefObject } from "react";
import {
  View,
  Text,
  TextInput,
  type TextInputProps,
  Pressable,
  StyleSheet,
  Alert,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Animated,
  Easing,
  ActivityIndicator,
  Image,
  type StyleProp,
  type TextStyle,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { FontAwesome, MaterialIcons } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import { useAuthRequest } from "expo-auth-session/providers/google";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { THEME_BG } from "@/constants/palette";

import { getProfile, isProfileSetupComplete } from "../src/api/profile";
import { getMe, googleAuth, loginUser, registerUser } from "../src/api/auth";
import { useAuthStore } from "@/src/api/store/authStore";

WebBrowser.maybeCompleteAuthSession();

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

const APP_LOGO_SOURCE = require("@/assets/images/campusmatch-logo.png");

const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "";
const GOOGLE_ANDROID_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || "";
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "";
const FALLBACK_WEB_CLIENT_ID = "missing-web-client-id";
const FALLBACK_ANDROID_CLIENT_ID = "missing-android-client-id";
const FALLBACK_IOS_CLIENT_ID = "missing-ios-client-id";

type FloatingLabelInputProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  inputRef: RefObject<TextInput | null>;
  error?: string | null;
  onFocus?: () => void;
  onBlur?: () => void;
  rightAccessory?: ReactNode;
  textInputProps?: Omit<
    TextInputProps,
    "value" | "onChangeText" | "onFocus" | "onBlur" | "style"
  >;
  inputStyle?: StyleProp<TextStyle>;
};

function FloatingLabelInput({
  label,
  value,
  onChangeText,
  inputRef,
  error,
  onFocus,
  onBlur,
  rightAccessory,
  textInputProps,
  inputStyle,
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
        onPress={() => inputRef.current?.focus()}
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
            style={[styles.floatingInput, inputStyle]}
            {...textInputProps}
          />

          {rightAccessory ? <View style={styles.inputAccessory}>{rightAccessory}</View> : null}
        </View>
      </Pressable>

      {error ? <Text style={styles.fieldErrorText}>{error}</Text> : null}
    </View>
  );
}

export default function SignupScreen() {
  const { setTokens } = useAuthStore();
  const params = useLocalSearchParams<{ ref?: string; referralCode?: string }>();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmPasswordError, setConfirmPasswordError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const emailInputRef = useRef<TextInput>(null);
  const passwordInputRef = useRef<TextInput>(null);
  const confirmPasswordInputRef = useRef<TextInput>(null);
  const signupButtonScale = useRef(new Animated.Value(1)).current;
  const signupFormShake = useRef(new Animated.Value(0)).current;

  const hasPlatformGoogleClientId = Platform.select({
    android: !!GOOGLE_ANDROID_CLIENT_ID,
    ios: !!GOOGLE_IOS_CLIENT_ID,
    default: !!GOOGLE_WEB_CLIENT_ID,
  });

  const googleAuthConfigured = !!hasPlatformGoogleClientId;

  const [googleRequest, googleResponse, promptGoogleAuth] = useAuthRequest({
    scopes: ["profile", "email"],
    webClientId: GOOGLE_WEB_CLIENT_ID || FALLBACK_WEB_CLIENT_ID,
    androidClientId: GOOGLE_ANDROID_CLIENT_ID || FALLBACK_ANDROID_CLIENT_ID,
    iosClientId: GOOGLE_IOS_CLIENT_ID || FALLBACK_IOS_CLIENT_ID,
  });

  const completeAuthenticatedSession = useCallback(
    async (access: string, refresh: string) => {
      setTokens(access, refresh, true);
      const me = await getMe();
      if (!me.is_email_verified) {
        router.replace({
          pathname: "/verify-email" as any,
          params: { prefillEmail: me.email || "", codeSent: "0" },
        });
        return;
      }
      const profile = await getProfile();
      if (!isProfileSetupComplete(profile)) {
        router.replace("/profile-setup");
        return;
      }

      router.replace("/(tabs)/home");
    },
    [setTokens]
  );

  useEffect(() => {
    const incomingCode =
      typeof params.ref === "string"
        ? params.ref
        : typeof params.referralCode === "string"
          ? params.referralCode
          : "";

    if (!incomingCode || referralCode.trim()) {
      return;
    }

    setReferralCode(incomingCode.trim().toUpperCase());
  }, [params.ref, params.referralCode, referralCode]);

  useEffect(() => {
    const runGoogleExchange = async () => {
      if (googleResponse?.type !== "success") {
        return;
      }

      const idToken = googleResponse.authentication?.idToken;
      if (!idToken) {
        Alert.alert(
          "Google sign-up failed",
          "Could not retrieve a Google ID token. Please try again."
        );
        setGoogleLoading(false);
        return;
      }

      try {
        const data = await googleAuth({ id_token: idToken });
        await completeAuthenticatedSession(data.access, data.refresh);
      } catch (error: any) {
        const backend = error?.response?.data;
        console.log("GOOGLE AUTH ERROR:", backend || error.message);

        const message =
          backend?.detail?.[0] ||
          backend?.detail ||
          backend?.email?.[0] ||
          backend?.non_field_errors?.[0] ||
          "Google sign-up is not available right now.";

        Alert.alert("Google sign-up failed", String(message));
      } finally {
        setGoogleLoading(false);
      }
    };

    void runGoogleExchange();
  }, [googleResponse, completeAuthenticatedSession]);

  const animateSignupButton = useCallback(
    (pressed: boolean) => {
      Animated.spring(signupButtonScale, {
        toValue: pressed ? 0.985 : 1,
        useNativeDriver: true,
        tension: 220,
        friction: 18,
      }).start();
    },
    [signupButtonScale]
  );

  const animateInvalidSubmit = useCallback(() => {
    signupFormShake.setValue(0);
    Animated.sequence([
      Animated.timing(signupFormShake, {
        toValue: -1,
        duration: 45,
        useNativeDriver: true,
      }),
      Animated.timing(signupFormShake, {
        toValue: 1,
        duration: 90,
        useNativeDriver: true,
      }),
      Animated.timing(signupFormShake, {
        toValue: -1,
        duration: 90,
        useNativeDriver: true,
      }),
      Animated.timing(signupFormShake, {
        toValue: 0,
        duration: 55,
        useNativeDriver: true,
      }),
    ]).start();
  }, [signupFormShake]);

  const handleEmailChange = useCallback((nextEmail: string) => {
    setEmail(nextEmail);
    if (emailError) setEmailError(null);
    if (submitError) setSubmitError(null);
  }, [emailError, submitError]);

  const handlePasswordChange = useCallback((nextPassword: string) => {
    setPassword(nextPassword);
    if (passwordError) setPasswordError(null);
    if (submitError) setSubmitError(null);
  }, [passwordError, submitError]);

  const handleConfirmPasswordChange = useCallback((nextConfirmPassword: string) => {
    setConfirmPassword(nextConfirmPassword);
    if (confirmPasswordError) setConfirmPasswordError(null);
    if (submitError) setSubmitError(null);
  }, [confirmPasswordError, submitError]);

  const canSubmit = useMemo(() => {
    return (
      !!email.trim() &&
      password.trim().length >= 8 &&
      confirmPassword.trim().length >= 8 &&
      password === confirmPassword &&
      !loading
    );
  }, [email, password, confirmPassword, loading]);

  const validateForm = (): boolean => {
    const nextEmailError = !email.trim() 
      ? "Email is required"
      : !EMAIL_REGEX.test(email.trim())
        ? "Enter a valid email"
        : null;

    const nextPasswordError = !password.trim()
      ? "Password is required"
      : password.length < 8
        ? "Password must be at least 8 characters"
        : null;

    const nextConfirmPasswordError = !confirmPassword.trim()
      ? "Confirm your password"
      : password !== confirmPassword
        ? "Passwords do not match"
        : null;

    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setConfirmPasswordError(nextConfirmPasswordError);
    setSubmitError(null);

    return !nextEmailError && !nextPasswordError && !nextConfirmPasswordError;
  };

  const handleSignup = async () => {
    if (!validateForm()) {
      animateInvalidSubmit();
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    setLoading(true);

    let verificationSent = false;
    try {
      const registerResult = await registerUser({
        email: normalizedEmail,
        password,
        referral_code: referralCode.trim() || undefined,
      });
      verificationSent = !!registerResult?.verification_sent;
    } catch (error: any) {
      const backend = error?.response?.data;
      console.log("REGISTER ERROR:", backend || error.message);

      const message =
        backend?.email?.[0] ||
        backend?.school_email?.[0] ||
        backend?.password?.[0] ||
        backend?.non_field_errors?.[0] ||
        backend?.detail ||
        "Could not create account. Please check your details.";

      setSubmitError(String(message));
      setLoading(false);
      return;
    }

    try {
      const loginData = await loginUser({
        email: normalizedEmail,
        password,
      });
      setTokens(loginData.access, loginData.refresh, true);
      const me = await getMe();

      if (!me.is_email_verified) {
        router.replace({
          pathname: "/verify-email" as any,
          params: { prefillEmail: normalizedEmail, codeSent: verificationSent ? "1" : "0" },
        });
      } else {
        Alert.alert(
          "Email already verified",
          "Your email is already verified. Continue to complete your profile.",
          [
            {
              text: "Continue",
              onPress: () => router.replace("/profile-setup"),
            },
          ]
        );
      }
    } catch (error: any) {
      const backend = error?.response?.data;
      console.log("AUTO LOGIN ERROR:", backend || error.message);

      const message =
        backend?.email?.[0] ||
        backend?.detail ||
        backend?.non_field_errors?.[0] ||
        "Your account was created, but automatic login failed. Please log in manually.";

      Alert.alert("Account created", String(message), [
        {
          text: "Go to login",
          onPress: () =>
            router.replace({
              pathname: "/login",
              params: { prefillEmail: normalizedEmail },
            }),
        },
      ]);
      setLoading(false);
      return;
    }

    setLoading(false);
  };

  const handleGoogleSignup = async () => {
    if (!googleAuthConfigured) {
      Alert.alert(
        "Google sign-up not configured",
        "Set the Google OAuth client IDs in environment variables to enable this button."
      );
      return;
    }

    try {
      setGoogleLoading(true);
      const result = await promptGoogleAuth();
      if (result.type !== "success") {
        setGoogleLoading(false);
      }
    } catch (error) {
      setGoogleLoading(false);
      console.log("GOOGLE PROMPT ERROR:", error);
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
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.layout}>
            <View style={styles.topSection}>
              <View style={styles.shell}>
                <View style={styles.logoBlock}>
                  <View style={styles.logoBadge}>
                    <Image
                      source={APP_LOGO_SOURCE}
                      style={styles.logo}
                      resizeMode="cover"
                    />
                  </View>
                  <Text style={styles.brandWordmark}>CampusMatch</Text>
                  <Text style={styles.caption}>Create your account and start connecting</Text>
                </View>

                <Animated.View
                  style={[
                    styles.formStack,
                    {
                      transform: [
                        {
                          translateX: signupFormShake.interpolate({
                            inputRange: [-1, 0, 1],
                            outputRange: [-8, 0, 8],
                          }),
                        },
                      ],
                    },
                  ]}
                >
                  <FloatingLabelInput
                    label="Email"
                    value={email}
                    onChangeText={handleEmailChange}
                    inputRef={emailInputRef}
                    error={emailError}
                    textInputProps={{
                      autoCapitalize: "none",
                      keyboardType: "email-address",
                      autoComplete: "email",
                      textContentType: "emailAddress",
                      autoCorrect: false,
                      returnKeyType: "next",
                      onSubmitEditing: () => passwordInputRef.current?.focus(),
                    }}
                  />

                  <FloatingLabelInput
                    label="Password"
                    value={password}
                    onChangeText={handlePasswordChange}
                    inputRef={passwordInputRef}
                    error={passwordError}
                    textInputProps={{
                      secureTextEntry: !showPassword,
                      autoComplete: "password",
                      textContentType: "newPassword",
                      autoCorrect: false,
                      returnKeyType: "next",
                      onSubmitEditing: () => confirmPasswordInputRef.current?.focus(),
                    }}
                    rightAccessory={
                      <Pressable
                        onPress={() => setShowPassword(!showPassword)}
                        style={({ pressed }) => [
                          styles.passwordToggleButton,
                          pressed && styles.passwordToggleButtonPressed,
                        ]}
                        hitSlop={12}
                        accessibilityRole="button"
                        accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                      >
                        <MaterialIcons
                          name={showPassword ? "visibility-off" : "visibility"}
                          size={20}
                          color={COLORS.secondary}
                        />
                      </Pressable>
                    }
                  />

                  <FloatingLabelInput
                    label="Confirm Password"
                    value={confirmPassword}
                    onChangeText={handleConfirmPasswordChange}
                    inputRef={confirmPasswordInputRef}
                    error={confirmPasswordError}
                    textInputProps={{
                      secureTextEntry: !showConfirmPassword,
                      autoComplete: "password",
                      textContentType: "newPassword",
                      autoCorrect: false,
                      returnKeyType: "done",
                      onSubmitEditing: handleSignup,
                    }}
                    rightAccessory={
                      <Pressable
                        onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                        style={({ pressed }) => [
                          styles.passwordToggleButton,
                          pressed && styles.passwordToggleButtonPressed,
                        ]}
                        hitSlop={12}
                        accessibilityRole="button"
                        accessibilityLabel={showConfirmPassword ? "Hide password" : "Show password"}
                      >
                        <MaterialIcons
                          name={showConfirmPassword ? "visibility-off" : "visibility"}
                          size={20}
                          color={COLORS.secondary}
                        />
                      </Pressable>
                    }
                  />

                  <View style={styles.referralFieldWrap}>
                    <Text style={styles.referralLabel}>Referral code (optional)</Text>
                    <View style={styles.inputContainer}>
                      <TextInput
                        placeholder="Enter if you have one"
                        placeholderTextColor={COLORS.textMuted}
                        autoCapitalize="characters"
                        value={referralCode}
                        onChangeText={setReferralCode}
                        returnKeyType="done"
                        autoCorrect={false}
                        style={styles.floatingInput}
                      />
                    </View>
                  </View>

                  {submitError ? <Text style={styles.formErrorText}>{submitError}</Text> : null}

                  <Pressable
                    onPressIn={() => animateSignupButton(true)}
                    onPressOut={() => animateSignupButton(false)}
                    style={[
                      styles.primaryButton,
                      !canSubmit && styles.buttonDisabled,
                    ]}
                    onPress={handleSignup}
                    disabled={!canSubmit}
                  >
                    <Animated.View
                      style={[
                        styles.primaryButtonInner,
                        {
                          transform: [{ scale: signupButtonScale }],
                        },
                      ]}
                    >
                      {loading ? (
                        <ActivityIndicator
                          size="small"
                          color={COLORS.white}
                          style={styles.buttonSpinner}
                        />
                      ) : null}
                      <Text style={styles.buttonText}>
                        {loading ? "Creating account..." : "Join CampusMatch"}
                      </Text>
                    </Animated.View>
                  </Pressable>
                </Animated.View>
              </View>
            </View>

            <View style={styles.bottomSection}>
              <View style={styles.dividerWrap}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>OR</Text>
                <View style={styles.dividerLine} />
              </View>

              <Pressable
                style={({ pressed }) => [
                  styles.googleButton,
                  pressed && !googleLoading && !loading ? styles.googleButtonPressed : null,
                  (googleLoading || loading || !googleRequest) && styles.googleButtonDisabled,
                ]}
                onPress={handleGoogleSignup}
                disabled={googleLoading || loading || !googleRequest}
              >
                <FontAwesome name="google" size={18} color="#4285F4" />
                <Text style={styles.googleButtonText}>
                  {googleLoading ? "Connecting..." : "Continue with Google"}
                </Text>
              </Pressable>

              <View style={styles.loginPromptWrap}>
                <Text style={styles.loginPromptText}>Already have an account? </Text>
                <Pressable onPress={() => router.replace("/login")}>
                  <Text style={styles.loginLink}>Log in</Text>
                </Pressable>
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
  scrollView: {
    flex: 1,
  },
  content: {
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
  bottomSection: {
    paddingTop: 20,
    paddingBottom: 12,
    alignItems: "center",
    width: "100%",
  },
  shell: {
    width: "100%",
    maxWidth: 366,
    alignSelf: "center",
  },
  logoBlock: {
    alignItems: "center",
    marginBottom: 22,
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
    alignSelf: "center",
  },
  brandWordmark: {
    marginTop: 10,
    fontSize: 32,
    lineHeight: 36,
    color: "#2F1A3D",
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  caption: {
    marginTop: 6,
    fontSize: 13.5,
    color: "rgba(41,24,47,0.74)",
    textAlign: "center",
    lineHeight: 18,
    fontWeight: "600",
  },
  formStack: {
    gap: 12,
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
  },
  inputContainerFilled: {
    borderColor: "rgba(141,106,217,0.35)",
    backgroundColor: "rgba(255,255,255,0.98)",
  },
  inputContainerFocused: {
    borderColor: "rgba(141,106,217,0.65)",
    backgroundColor: "#FFFFFF",
    shadowColor: "rgba(141,106,217,0.25)",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 2,
  },
  inputContainerError: {
    borderColor: "#F45F7A",
    backgroundColor: "rgba(244,95,122,0.06)",
  },
  floatingLabel: {
    position: "absolute",
    top: 16,
    left: 16,
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.textMuted,
    zIndex: 1,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    paddingHorizontal: 16,
  },
  floatingInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: "500",
    color: COLORS.textStrong,
    padding: 0,
    margin: 0,
  },
  inputAccessory: {
    marginLeft: 12,
  },
  fieldErrorText: {
    color: COLORS.error,
    fontSize: 12,
    fontWeight: "600",
    marginLeft: 16,
    marginTop: 4,
  },
  referralFieldWrap: {
    gap: 8,
    marginTop: 4,
  },
  referralLabel: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: "600",
    marginLeft: 16,
    letterSpacing: 0.15,
  },
  passwordToggleButton: {
    padding: 12,
    justifyContent: "center",
    alignItems: "center",
    minWidth: 44,
    minHeight: 44,
  },
  passwordToggleButtonPressed: {
    backgroundColor: "rgba(141,106,217,0.08)",
    borderRadius: 10,
  },
  formErrorText: {
    color: COLORS.error,
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
    marginVertical: 8,
  },
  primaryButton: {
    marginTop: 12,
    marginBottom: 4,
    borderRadius: 15,
    backgroundColor: COLORS.primary,
    overflow: "hidden",
    height: 55,
    justifyContent: "center",
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 3,
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  primaryButtonInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  buttonSpinner: {
    marginRight: 8,
  },
  buttonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: 0.3,
    textAlign: "center",
  },
  dividerWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 14,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: "rgba(141,106,217,0.15)",
  },
  dividerText: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  googleButton: {
    minHeight: 48,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "rgba(41,24,47,0.12)",
    backgroundColor: "rgba(255,255,255,0.96)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 18,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 1,
  },
  googleButtonPressed: {
    backgroundColor: "rgba(255,255,255,0.9)",
    transform: [{ scale: 0.98 }],
  },
  googleButtonDisabled: {
    opacity: 0.6,
  },
  googleButtonText: {
    color: COLORS.textStrong,
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  loginPromptWrap: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 4,
    marginTop: 14,
  },
  loginPromptText: {
    color: COLORS.textMuted,
    fontSize: 13,
    fontWeight: "500",
  },
  loginLink: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: "700",
    textDecorationLine: "underline",
  },
});
