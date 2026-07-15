import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
  useWindowDimensions,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { MaterialIcons } from "@expo/vector-icons";

import { AuroraBackground } from "@/components/ui/aurora-background";
import { GlassCard } from "@/components/ui/glass-card";
import { THEME_BG, AppPalette } from "@/constants/palette";

type MaterialIconName = React.ComponentProps<typeof MaterialIcons>["name"];

export const AUTH_COLORS = {
  primary: "#F45F7A",
  secondary: "#B567D9",
  accent: "#74A8FF",
  white: "#FFFFFF",
  textStrong: "#29182F",
  textMuted: "#6B5F77",
  textSoft: "#8B7E96",
  border: "rgba(255,255,255,0.72)",
  glass: "rgba(255,255,255,0.34)",
  shadow: "#CC7AA3",
  success: "#4FAF84",
  error: "#E75A7C",
  info: "#7E66E8",
};

type AuthFlowShellProps = {
  eyebrow: string;
  title: string;
  subtitle: string;
  iconName: MaterialIconName;
  children: React.ReactNode;
  footer?: React.ReactNode;
};

export function AuthFlowShell({
  eyebrow,
  title,
  subtitle,
  iconName,
  children,
  footer,
}: AuthFlowShellProps) {
  const { width, height } = useWindowDimensions();
  const isCompact = width < 390 || height < 760;

  return (
    <AuroraBackground variant="romantic">
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.container}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.topSpacer, isCompact ? styles.topSpacerCompact : null]} />

          <View style={styles.heroWrap}>
            <LinearGradient
              colors={["#FF8AAE", "#D96BE6", "#8F86FF"]}
              start={{ x: 0, y: 0.1 }}
              end={{ x: 1, y: 1 }}
              style={styles.heroIconOrb}
            >
              <MaterialIcons name={iconName} size={30} color={AUTH_COLORS.white} />
            </LinearGradient>
          </View>

          <Text style={styles.eyebrow}>{eyebrow}</Text>
          <Text style={[styles.title, isCompact ? styles.titleCompact : null]}>{title}</Text>
          <Text style={[styles.subtitle, isCompact ? styles.subtitleCompact : null]}>{subtitle}</Text>

          <View
            style={[
              styles.cardOuter,
              { maxWidth: Math.min(width - 40, 460), alignSelf: "center" },
            ]}
          >
            <GlassCard style={styles.card} intensity={40}>
              {children}
            </GlassCard>
          </View>

          {footer ? <View style={styles.footerWrap}>{footer}</View> : null}
          <View style={styles.bottomSpacer} />
        </ScrollView>
      </KeyboardAvoidingView>
    </AuroraBackground>
  );
}

type AuthFieldProps = TextInputProps & {
  label: string;
  iconName: MaterialIconName;
  rightAccessory?: React.ReactNode;
  error?: string | null;
  helperText?: string | null;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
};

export function AuthField({
  label,
  iconName,
  rightAccessory,
  error,
  helperText,
  containerStyle,
  inputStyle,
  multiline,
  ...props
}: AuthFieldProps) {
  return (
    <View style={styles.inputGroup}>
      <View style={styles.inputLabelRow}>
        <MaterialIcons name={iconName} size={16} color={AUTH_COLORS.secondary} />
        <Text style={styles.inputLabel}>{label}</Text>
      </View>
      <View
        style={[
          styles.inputShell,
          multiline && styles.inputShellMultiline,
          error ? styles.inputShellError : null,
          containerStyle,
        ]}
      >
        <TextInput
          {...props}
          multiline={multiline}
          placeholderTextColor={AUTH_COLORS.textMuted}
          disableFullscreenUI
          autoCorrect={props.autoCorrect ?? false}
          style={[
            styles.input,
            multiline && styles.inputMultiline,
            rightAccessory ? styles.inputWithAccessory : null,
            inputStyle,
          ]}
        />
        {rightAccessory ? (
          <View style={styles.inputAccessory}>{rightAccessory}</View>
        ) : null}
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {!error && helperText ? <Text style={styles.helperText}>{helperText}</Text> : null}
    </View>
  );
}

type PrimaryAuthButtonProps = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
};

export function PrimaryAuthButton({
  label,
  onPress,
  disabled = false,
  loading = false,
}: PrimaryAuthButtonProps) {
  return (
    <Pressable
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryButtonOuter,
        pressed && !disabled && !loading ? styles.primaryButtonPressed : null,
        disabled || loading ? styles.primaryButtonDisabled : null,
      ]}
    >
      <LinearGradient
        colors={["#FF7BA5", "#DE5CBA", "#8F86FF"]}
        start={{ x: 0, y: 0.2 }}
        end={{ x: 1, y: 1 }}
        style={styles.primaryButtonGradient}
      >
        <Text style={styles.primaryButtonText}>{loading ? "Please wait..." : label}</Text>
      </LinearGradient>
    </Pressable>
  );
}

type SecondaryTextButtonProps = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
};

export function SecondaryTextButton({
  label,
  onPress,
  disabled = false,
}: SecondaryTextButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.secondaryTextButton,
        pressed && !disabled ? styles.secondaryTextButtonPressed : null,
        disabled ? styles.secondaryTextButtonDisabled : null,
      ]}
    >
      <Text style={styles.secondaryTextButtonLabel}>{label}</Text>
    </Pressable>
  );
}

type InlineFeedbackProps = {
  tone?: "error" | "success" | "info";
  text: string;
  style?: StyleProp<ViewStyle>;
};

export function InlineFeedback({
  tone = "info",
  text,
  style,
}: InlineFeedbackProps) {
  const toneStyles = useMemo(() => {
    if (tone === "error") {
      return {
        backgroundColor: "rgba(231, 90, 124, 0.12)",
        borderColor: "rgba(231, 90, 124, 0.2)",
        iconColor: AUTH_COLORS.error,
      };
    }
    if (tone === "success") {
      return {
        backgroundColor: "rgba(79, 175, 132, 0.12)",
        borderColor: "rgba(79, 175, 132, 0.2)",
        iconColor: AUTH_COLORS.success,
      };
    }
    return {
      backgroundColor: "rgba(126, 102, 232, 0.12)",
      borderColor: "rgba(126, 102, 232, 0.2)",
      iconColor: AUTH_COLORS.info,
    };
  }, [tone]);

  return (
    <View
      style={[
        styles.inlineFeedback,
        {
          backgroundColor: toneStyles.backgroundColor,
          borderColor: toneStyles.borderColor,
        },
        style,
      ]}
    >
      <MaterialIcons name="info-outline" size={16} color={toneStyles.iconColor} />
      <Text style={styles.inlineFeedbackText}>{text}</Text>
    </View>
  );
}

type OtpCodeInputProps = {
  value: string;
  onChangeCode: (value: string) => void;
  length?: number;
  autoFocus?: boolean;
  disabled?: boolean;
};

export function OtpCodeInput({
  value,
  onChangeCode,
  length = 6,
  autoFocus = false,
  disabled = false,
}: OtpCodeInputProps) {
  const inputRef = useRef<TextInput>(null);
  const cellScalesRef = useRef<Animated.Value[]>([]);
  const [isFocused, setIsFocused] = useState(false);
  const normalizedValue = useMemo(
    () => value.replace(/\D/g, "").slice(0, length),
    [length, value]
  );
  const activeIndex = Math.min(normalizedValue.length, length - 1);

  if (cellScalesRef.current.length !== length) {
    cellScalesRef.current = Array.from({ length }, () => new Animated.Value(1));
  }

  useEffect(() => {
    cellScalesRef.current.forEach((scaleValue, index) => {
      Animated.timing(scaleValue, {
        toValue: isFocused && index === activeIndex ? 1.05 : 1,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    });
  }, [activeIndex, isFocused, length]);

  return (
    <View style={styles.otpWrap}>
      <TextInput
        ref={inputRef}
        value={normalizedValue}
        onChangeText={(nextValue) =>
          onChangeCode(nextValue.replace(/\D/g, "").slice(0, length))
        }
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
            <Animated.View
              key={index}
              style={[
                styles.otpCell,
                isFilled ? styles.otpCellFilled : null,
                isActive ? styles.otpCellFocused : null,
                disabled ? styles.otpCellDisabled : null,
                { transform: [{ scale: cellScalesRef.current[index] || 1 }] },
              ]}
            >
              <Text style={styles.otpCellText}>{character}</Text>
            </Animated.View>
          );
        })}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME_BG,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 36,
    backgroundColor: THEME_BG,
  },
  topSpacer: {
    height: 44,
  },
  topSpacerCompact: {
    height: 30,
  },
  heroWrap: {
    alignItems: "center",
    marginBottom: 18,
  },
  heroIconOrb: {
    width: 74,
    height: 74,
    borderRadius: 37,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: AUTH_COLORS.shadow,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 6,
  },
  eyebrow: {
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 1,
    textTransform: "uppercase",
    color: AUTH_COLORS.secondary,
    textAlign: "center",
    marginBottom: 8,
  },
  title: {
    fontSize: 38,
    lineHeight: 44,
    fontWeight: "700",
    color: AUTH_COLORS.textStrong,
    textAlign: "center",
    marginBottom: 8,
  },
  titleCompact: {
    fontSize: 33,
    lineHeight: 39,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 24,
    color: AUTH_COLORS.textMuted,
    textAlign: "center",
    marginHorizontal: 18,
    marginBottom: 22,
  },
  subtitleCompact: {
    fontSize: 14,
    lineHeight: 22,
    marginHorizontal: 10,
    marginBottom: 18,
  },
  cardOuter: {
    width: "100%",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  card: {
    paddingHorizontal: 20,
    paddingVertical: 20,
    gap: 14,
    borderRadius: 15,
    backgroundColor: AppPalette.background.surfaceSolid,
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
  },
  footerWrap: {
    marginTop: 16,
    alignItems: "center",
  },
  bottomSpacer: {
    height: 10,
  },
  inputGroup: {
    gap: 8,
  },
  inputLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: AUTH_COLORS.textStrong,
  },
  inputShell: {
    minHeight: 56,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
    backgroundColor: AppPalette.background.surfaceSolid,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
  },
  inputShellMultiline: {
    minHeight: 92,
    alignItems: "flex-start",
    paddingTop: 14,
    paddingBottom: 12,
  },
  inputShellError: {
    borderColor: "rgba(231, 90, 124, 0.34)",
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: AUTH_COLORS.textStrong,
    paddingVertical: 0,
  },
  inputMultiline: {
    textAlignVertical: "top",
  },
  inputWithAccessory: {
    paddingRight: 12,
  },
  inputAccessory: {
    justifyContent: "center",
    alignItems: "center",
  },
  helperText: {
    fontSize: 12,
    lineHeight: 18,
    color: AUTH_COLORS.textSoft,
  },
  errorText: {
    fontSize: 12,
    lineHeight: 18,
    color: AUTH_COLORS.error,
    fontWeight: "600",
  },
  primaryButtonOuter: {
    borderRadius: 20,
    overflow: "hidden",
    shadowColor: AUTH_COLORS.shadow,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 4,
  },
  primaryButtonPressed: {
    transform: [{ scale: 0.99 }],
  },
  primaryButtonDisabled: {
    opacity: 0.65,
  },
  primaryButtonGradient: {
    minHeight: 56,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16,
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: AUTH_COLORS.white,
  },
  secondaryTextButton: {
    alignSelf: "center",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  secondaryTextButtonPressed: {
    backgroundColor: "rgba(255,255,255,0.32)",
  },
  secondaryTextButtonDisabled: {
    opacity: 0.55,
  },
  secondaryTextButtonLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: AUTH_COLORS.secondary,
  },
  inlineFeedback: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  inlineFeedbackText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: AUTH_COLORS.textStrong,
  },
  otpWrap: {
    marginTop: 0,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.1)",
    backgroundColor: "rgba(255,255,255,0.72)",
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  hiddenOtpInput: {
    position: "absolute",
    opacity: 0.01,
    width: 1,
    height: 1,
  },
  otpRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 9,
  },
  otpCell: {
    flex: 1,
    aspectRatio: 1,
    minHeight: 48,
    maxHeight: 54,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.1)",
    backgroundColor: "rgba(255,255,255,0.95)",
    alignItems: "center",
    justifyContent: "center",
  },
  otpCellFilled: {
    borderColor: "rgba(181,103,217,0.28)",
    backgroundColor: "rgba(255,241,247,0.94)",
  },
  otpCellFocused: {
    borderWidth: 2,
    borderColor: AUTH_COLORS.primary,
    shadowColor: AUTH_COLORS.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 3,
  },
  otpCellDisabled: {
    opacity: 0.6,
  },
  otpCellText: {
    fontSize: 20,
    fontWeight: "700",
    color: AUTH_COLORS.textStrong,
  },
});
