import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import {
  ActivityIndicator,
  Animated,
  View,
  Text,
  TextInput,
  type TextInputProps,
  Pressable,
  StyleSheet,
  type StyleProp,
  type TextStyle,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Image,
  Easing,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { FontAwesome, MaterialIcons } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import { useAuthRequest } from "expo-auth-session/providers/google";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { THEME_BG, AppPalette } from "@/constants/palette";

import { getMe, googleAuth, loginUser } from "../src/api/auth";
import { getProfile, isProfileSetupComplete } from "../src/api/profile";
import { useAuthStore } from "@/src/api/store/authStore";

const APP_LOGO_SOURCE = require("@/assets/branding/logo.png");

WebBrowser.maybeCompleteAuthSession();

const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || "";
const GOOGLE_ANDROID_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || "";
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "";

const COLORS = {
  primary: "#8D6AD9",
  secondary: "#6E5A88",
  white: "#FFFFFF",
  textStrong: "#29182F",
  textMuted: "#6B5F77",
  error: "#F45F7A",
  outline: "rgba(41,24,47,0.08)",
  surface: AppPalette.background.surfaceSolid,
};

const REMEMBER_ME_KEY = "login.rememberMe";
const REMEMBERED_EMAIL_KEY = "login.rememberedEmail";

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
  onPressContainer,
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

export default function LoginScreen() {
  const { setTokens } = useAuthStore();
  const { prefillEmail } = useLocalSearchParams<{ prefillEmail?: string }>();
  const insets = useSafeAreaInsets();

  const [email, setEmail] = useState(prefillEmail || "");
  const [password, setPassword] = useState("");
  const [, setIsEmailFocused] = useState(false);
  const [, setIsPasswordFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const loginButtonScale = useRef(new Animated.Value(1)).current;
  const loginButtonPressGlow = useRef(new Animated.Value(0)).current;
  const loginButtonLoadingGlow = useRef(new Animated.Value(0)).current;
  const loginFormShake = useRef(new Animated.Value(0)).current;
  const loginButtonPulseRef = useRef<Animated.CompositeAnimation | null>(null);
  const emailInputRef = useRef<TextInput>(null);
  const passwordInputRef = useRef<TextInput>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);

  const hasPlatformGoogleClientId = Platform.select({
    android: !!GOOGLE_ANDROID_CLIENT_ID,
    ios: !!GOOGLE_IOS_CLIENT_ID,
    default: !!GOOGLE_WEB_CLIENT_ID,
  });

  const googleAuthConfigured = !!hasPlatformGoogleClientId;



const [googleRequest, googleResponse, promptGoogleAuth] = useAuthRequest({
  scopes: ["profile", "email"],
  webClientId: GOOGLE_WEB_CLIENT_ID || undefined,
  androidClientId: GOOGLE_ANDROID_CLIENT_ID || undefined,
  iosClientId: GOOGLE_IOS_CLIENT_ID || undefined,
  redirectUri:"com.devloom.campusmatch:/oauthredirect",
});


useEffect(() => {
  console.log(
    "[GOOGLE DEBUG] Auth response type:",
    googleResponse?.type ?? "waiting"
  );
}, [googleResponse]);


useEffect(() => {
  if (!googleRequest) return;

  console.log(
    "[GOOGLE DEBUG] Configured redirect:",
    googleRequest.redirectUri
  );

  const authUrl = googleRequest.url;

  if (authUrl) {
    const redirectParam = authUrl.match(/[?&]redirect_uri=([^&]+)/)?.[1];

    console.log(
      "[GOOGLE DEBUG] Actual request redirect:",
      redirectParam ? decodeURIComponent(redirectParam) : "Not found"
    );
  } else {
    console.log("[GOOGLE DEBUG] Authorization URL not generated yet");
  }
}, [googleRequest]);






  useEffect(() => {
    let mounted = true;

    const hydrateRememberMe = async () => {
      if (prefillEmail?.trim()) {
        return;
      }

      try {
        const [rememberValue, rememberedEmail] = await Promise.all([
          AsyncStorage.getItem(REMEMBER_ME_KEY),
          AsyncStorage.getItem(REMEMBERED_EMAIL_KEY),
        ]);

        if (!mounted) return;

        const shouldRemember = rememberValue !== "0";
        setRememberMe(shouldRemember);

        if (shouldRemember && rememberedEmail?.trim()) {
          setEmail(rememberedEmail.trim());
        }
      } catch (error) {
        console.log("REMEMBER ME HYDRATE ERROR:", error);
      }
    };

    hydrateRememberMe();

    return () => {
      mounted = false;
    };
  }, [prefillEmail]);

  useEffect(() => {
    if (googleResponse?.type !== "success") {
      return;
    }

    const idToken = googleResponse.authentication?.idToken;
    if (!idToken) {
      setGoogleLoading(false);
      setSubmitError("Could not retrieve a Google ID token. Please try again.");
      return;
    }

    const exchangeGoogleToken = async () => {
      try {
        setGoogleLoading(true);
        const data = await googleAuth({ id_token: idToken });
        setTokens(data.access, data.refresh, true);

        const me = await getMe();
        if (!me.is_email_verified) {
          router.replace({
            pathname: "/verify-email" as any,
            params: { prefillEmail: me.email || "", codeSent: "0" },
          });
          return;
        }
        if (!me.is_verified || !me.campus) {
          router.replace("/verify-campus" as any);
          return;
        }
        const profile = await getProfile();
        if (!isProfileSetupComplete(profile)) {
          router.replace("/profile-setup");
          return;
        }
        router.replace("/(tabs)/home");
      } catch (error: any) {
  const backend = error?.response?.data;
  const detail = backend?.detail;
  const message =
    (typeof detail === "string" ? detail : detail?.[0]) ||
    backend?.email?.[0] ||
    "Google sign-in is not available right now.";
  setSubmitError(String(message));
} finally {
  setGoogleLoading(false);
}
    };

    void exchangeGoogleToken();
  }, [googleResponse, setTokens]);

  const animateLoginButton = useCallback(
    (pressed: boolean) => {
      Animated.parallel([
        Animated.spring(loginButtonScale, {
          toValue: pressed ? 0.985 : 1,
          useNativeDriver: true,
          tension: 220,
          friction: 18,
        }),
        Animated.timing(loginButtonPressGlow, {
          toValue: pressed ? 1 : 0,
          duration: pressed ? 110 : 160,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start();
    },
    [loginButtonPressGlow, loginButtonScale]
  );

  useEffect(() => {
    loginButtonPulseRef.current?.stop();
    loginButtonPulseRef.current = null;

    if (!loading) {
      Animated.timing(loginButtonLoadingGlow, {
        toValue: 0,
        duration: 150,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start();
      return;
    }

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(loginButtonLoadingGlow, {
          toValue: 0.55,
          duration: 620,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(loginButtonLoadingGlow, {
          toValue: 0.16,
          duration: 620,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );

    loginButtonPulseRef.current = pulse;
    pulse.start();

    return () => {
      pulse.stop();
    };
  }, [loading, loginButtonLoadingGlow]);

  const handleEmailFocus = useCallback(() => {
    setIsEmailFocused(true);
  }, []);

  const handleEmailBlur = useCallback(() => {
    setIsEmailFocused(false);
  }, []);

  const handlePasswordFocus = useCallback(() => {
    setIsPasswordFocused(true);
  }, []);

  const handlePasswordBlur = useCallback(() => {
    setIsPasswordFocused(false);
  }, []);

  const handleShowPassword = useCallback(() => {
    setShowPassword((value) => !value);
  }, []);

  const animateInvalidSubmit = useCallback(() => {
    loginFormShake.setValue(0);

    Animated.sequence([
      Animated.timing(loginFormShake, {
        toValue: -1,
        duration: 45,
        useNativeDriver: true,
      }),
      Animated.timing(loginFormShake, {
        toValue: 1,
        duration: 90,
        useNativeDriver: true,
      }),
      Animated.timing(loginFormShake, {
        toValue: -1,
        duration: 90,
        useNativeDriver: true,
      }),
      Animated.timing(loginFormShake, {
        toValue: 0,
        duration: 55,
        useNativeDriver: true,
      }),
    ]).start();
  }, [loginFormShake]);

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

  const toggleRememberMe = useCallback(async () => {
    const next = !rememberMe;
    setRememberMe(next);
    try {
      if (next) {
        await AsyncStorage.setItem(REMEMBER_ME_KEY, "1");
      } else {
        await Promise.all([
          AsyncStorage.setItem(REMEMBER_ME_KEY, "0"),
          AsyncStorage.removeItem(REMEMBERED_EMAIL_KEY),
        ]);
      }
    } catch (error) {
      console.log("REMEMBER ME TOGGLE ERROR:", error);
    }
  }, [rememberMe]);

  const persistRememberMe = useCallback(
    async (normalizedEmail: string) => {
      try {
        if (rememberMe) {
          await Promise.all([
            AsyncStorage.setItem(REMEMBER_ME_KEY, "1"),
            AsyncStorage.setItem(REMEMBERED_EMAIL_KEY, normalizedEmail),
          ]);
        } else {
          await Promise.all([
            AsyncStorage.setItem(REMEMBER_ME_KEY, "0"),
            AsyncStorage.removeItem(REMEMBERED_EMAIL_KEY),
          ]);
        }
      } catch (error) {
        console.log("REMEMBER ME SAVE ERROR:", error);
      }
    },
    [rememberMe]
  );

  const canSubmit = email.trim().length > 0 && password.trim().length > 0 && !loading;

  const handleLogin = useCallback(async () => {
    const normalizedEmail = email.trim().toLowerCase();
    const nextEmailError = normalizedEmail ? null : "Email is required";
    const nextPasswordError = password.trim() ? null : "Password is required";

    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setSubmitError(null);

    if (nextEmailError || nextPasswordError) {
      animateInvalidSubmit();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      return;
    }

    try {
      setLoading(true);

      const data = await loginUser({
        email: normalizedEmail,
        password,
      });

      setTokens(data.access, data.refresh, rememberMe);
      await persistRememberMe(normalizedEmail);

      const profile = await getProfile();
      if (!isProfileSetupComplete(profile)) {
        router.replace("/profile-setup");
        return;
      }

      router.replace("/(tabs)/home");
    } catch (error: any) {
      const backendDetail =
          typeof error?.response?.data?.email?.[0] === "string"
            ? error.response.data.email[0]
            : typeof error?.response?.data?.password?.[0] === "string"
              ? error.response.data.password[0]
              : typeof error?.response?.data?.detail === "string"
                ? error.response.data.detail
                : typeof error?.response?.data?.message === "string"
                  ? error.response.data.message
                  : null;

      console.log("LOGIN ERROR:", error?.response?.data || error.message);
      setSubmitError(backendDetail || "Check your credentials or backend response.");
    } finally {
      setLoading(false);
    }
  }, [animateInvalidSubmit, email, password, rememberMe, persistRememberMe, setTokens]);

  const handleGoogleLogin = useCallback(async () => {
    if (!googleAuthConfigured) {
      setSubmitError("Google sign-in is not configured yet.");
      return;
    }
    if (loading || googleLoading) return;
    try {
      setGoogleLoading(true);
      setSubmitError(null);
      await promptGoogleAuth();
    } catch {
      setSubmitError("Could not open Google sign-in. Please try again.");
    } finally {
      setGoogleLoading(false);
    }
  }, [googleAuthConfigured, googleLoading, loading, promptGoogleAuth]);

  const openForgotPassword = useCallback(() => {
    const normalizedEmail = email.trim().toLowerCase();
    if (normalizedEmail) {
      router.push({
        pathname: "/forgot-password",
        params: { email: normalizedEmail },
      });
      return;
    }

    router.push("/forgot-password");
  }, [email]);

  return (
    <AuroraBackground variant="romantic">
      <View pointerEvents="none" style={styles.pageTintLayer}>
        <View style={styles.pageTintBase} />
        <View style={styles.pageTintOrbTop} />
        <View style={styles.pageTintOrbBottom} />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.select({ ios: "padding", android: "height", default: undefined })}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}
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
          <View style={styles.layout}>
            <View style={styles.topSection}>
              <View style={styles.shell}>
                <View style={styles.logoBlock}>
                  <View style={styles.brandHeader}>
                    <View style={styles.logoBadge}>
                      <Image
                        source={APP_LOGO_SOURCE}
                        style={styles.logo}
                        resizeMode="cover"
                      />
                    </View>
                    <Text style={styles.brandWordmark}>CampusMatch</Text>
                  </View>
                  <Text style={styles.caption}>Continue with your campus story</Text>
                </View>

                <Animated.View
                  style={[
                    styles.formStack,
                    styles.formStackContainer,
                    {
                      transform: [
                        {
                          translateX: loginFormShake.interpolate({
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
                    onFocus={handleEmailFocus}
                    onBlur={handleEmailBlur}
                    onPressContainer={() => emailInputRef.current?.focus()}
                    textInputProps={{
                      autoCapitalize: "none",
                      keyboardType: "email-address",
                      autoComplete: "email",
                      textContentType: "emailAddress",
                      editable: true,
                      showSoftInputOnFocus: true,
                      autoCorrect: false,
                      selectionColor: COLORS.primary,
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
                    onFocus={handlePasswordFocus}
                    onBlur={handlePasswordBlur}
                    onPressContainer={() => passwordInputRef.current?.focus()}
                    inputStyle={styles.passwordInput}
                    textInputProps={{
                      secureTextEntry: !showPassword,
                      autoComplete: "password",
                      textContentType: "password",
                      editable: true,
                      showSoftInputOnFocus: true,
                      autoCorrect: false,
                      selectionColor: COLORS.primary,
                      returnKeyType: "done",
                      onSubmitEditing: handleLogin,
                    }}
                    rightAccessory={
                      <Pressable
                        onPress={handleShowPassword}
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

                  <Pressable
                    onPress={openForgotPassword}
                    style={({ pressed }) => [
                      styles.forgotPasswordButton,
                      pressed && styles.forgotPasswordButtonPressed,
                    ]}
                    hitSlop={8}
                  >
                    <Text style={styles.forgotPasswordText}>Forgot password?</Text>
                  </Pressable>

                  {submitError ? <Text style={styles.formErrorText}>{submitError}</Text> : null}

                  <View style={styles.utilityRow}>
                    <Pressable
                      onPress={toggleRememberMe}
                      style={styles.rememberRow}
                      hitSlop={8}
                    >
                      <MaterialIcons
                        name={rememberMe ? "check-box" : "check-box-outline-blank"}
                        size={20}
                        color={rememberMe ? COLORS.primary : COLORS.outline}
                      />
                      <Text style={styles.rememberText}>Remember me</Text>
                    </Pressable>
                  </View>

                  <Pressable
                    onPressIn={() => animateLoginButton(true)}
                    onPressOut={() => animateLoginButton(false)}
                    style={[
                      styles.primaryButton,
                      !canSubmit && styles.buttonDisabled,
                    ]}
                    onPress={handleLogin}
                    disabled={!canSubmit}
                  >
                    <Animated.View
                      pointerEvents="none"
                      style={[
                        styles.primaryButtonGlow,
                        {
                          opacity: Animated.add(
                            loginButtonPressGlow,
                            loginButtonLoadingGlow
                          ),
                        },
                      ]}
                    />
                    <Animated.View
                      style={[
                        styles.primaryButtonInner,
                        {
                          transform: [{ scale: loginButtonScale }],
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
                        {loading ? "Logging in..." : "Log In"}
                      </Text>
                    </Animated.View>
                  </Pressable>

                </Animated.View>
              </View>
            </View>

            <View
              style={[
                styles.bottomSection,
                { paddingBottom: Math.max(28, insets.bottom + 14) },
              ]}
            >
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
                onPress={handleGoogleLogin}
                disabled={googleLoading || loading || !googleRequest}
                accessibilityRole="button"
                accessibilityLabel="Continue with Google"
              >
                <FontAwesome name="google" size={18} color="#4285F4" />
                <Text style={styles.googleButtonText}>
                  {googleLoading ? "Connecting..." : "Continue with Google"}
                </Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.secondaryButtonPressed,
                ]}
                onPress={() => router.push("/signup")}
                accessibilityRole="button"
              >
                <Text style={styles.secondaryButtonText}>Create new account</Text>
              </Pressable>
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
  brandHeader: {
    alignItems: "center",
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
  formStackContainer: {
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  formGlassCard: {
    borderRadius: 15,
    paddingHorizontal: 22,
    paddingVertical: 22,
    backgroundColor: AppPalette.background.surfaceSolid,
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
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
    shadowColor: "#FF4D4F",
    shadowOpacity: 0.12,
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
  passwordInput: {
    flex: 1,
  },
  passwordToggleButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(108,71,255,0.06)",
  },
  passwordToggleButtonPressed: {
    backgroundColor: "rgba(108,71,255,0.12)",
  },
  passwordToggleText: {
    color: COLORS.secondary,
    fontSize: 12,
    fontWeight: "700",
  },
  fieldErrorText: {
    marginTop: 0,
    paddingHorizontal: 2,
    color: "#FF4D4F",
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: "600",
  },
  formErrorText: {
    marginTop: -4,
    marginBottom: 0,
    color: "#FF4D4F",
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "600",
  },
  utilityRow: {
    alignItems: "flex-start",
    marginTop: 2,
    marginBottom: 8,
  },
  rememberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 4,
    paddingHorizontal: 0,
    borderRadius: 8,
  },
  rememberText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: "500",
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
  primaryButtonPressed: {
    opacity: 0.92,
  },
  primaryButtonGlow: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  primaryButtonInner: {
    minHeight: 54,
    paddingVertical: 15,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },
  buttonPressed: {
    transform: [{ scale: 0.98 }],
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
  forgotPasswordButton: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: 2,
    paddingVertical: 2,
    marginTop: 2,
    marginLeft: 2,
  },
  forgotPasswordButtonPressed: {
    backgroundColor: "rgba(108,71,255,0.08)",
  },
  forgotPasswordText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#6C47FF",
    textDecorationLine: "underline",
  },
  googleButton: {
    width: "100%",
    minHeight: 48,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "rgba(41,24,47,0.10)",
    backgroundColor: "rgba(255,255,255,0.96)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  googleButtonPressed: {
    transform: [{ scale: 0.985 }],
    backgroundColor: "rgba(255,255,255,0.88)",
  },
  googleButtonDisabled: {
    opacity: 0.6,
  },
  googleButtonText: {
    color: COLORS.textStrong,
    fontSize: 15,
    fontWeight: "700",
  },
  secondaryButton: {
    alignSelf: "center",
    minWidth: 220,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: "center",
    minHeight: 32,
  },
  secondaryButtonPressed: {
    backgroundColor: "rgba(141,106,217,0.12)",
  },
  secondaryButtonText: {
    color: "rgba(108,71,255,0.72)",
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 0.1,
    textDecorationLine: "underline",
  },
  dividerWrap: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 10,
    marginBottom: 10,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: "rgba(41,24,47,0.08)",
  },
  dividerText: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.6,
    color: "rgba(41,24,47,0.42)",
  },
  noticeBackdrop: {
    flex: 1,
    backgroundColor: "rgba(22,12,34,0.42)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  noticeShell: {
    width: "100%",
    maxWidth: 320,
  },
  noticeCard: {
    paddingHorizontal: 18,
    paddingVertical: 18,
    borderRadius: 22,
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.9)",
    borderColor: "rgba(255,255,255,0.78)",
    borderWidth: 1,
    shadowColor: "#8D6AD9",
    shadowOpacity: 0.22,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  noticeIconWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(141,106,217,0.18)",
    borderWidth: 1,
    borderColor: "rgba(141,106,217,0.22)",
    marginBottom: 12,
  },
  noticeTitle: {
    color: COLORS.textStrong,
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
  },
  noticeMessage: {
    marginTop: 7,
    color: "#5C4C6E",
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: "center",
  },
  noticeAction: {
    marginTop: 16,
    minWidth: 118,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
    backgroundColor: "#8D6AD9",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#8D6AD9",
    shadowOpacity: 0.26,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  noticeActionText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: "700",
  },
});
