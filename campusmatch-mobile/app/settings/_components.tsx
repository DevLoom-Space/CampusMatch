import React from "react";
import {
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
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { THEME_BG } from "@/constants/palette";
import { goBackOrFallback } from "@/src/navigation/go-back";

export const SETTINGS_COLORS = {
  primary: "#7C5EDB",
  surface: "rgba(255,255,255,0.46)",
  text: "#251A2B",
  lightText: "#756A81",
  border: "rgba(255,255,255,0.62)",
};

export function SettingsScreenShell({
  title,
  children,
  footer,
  contentBottomPadding,
}: {
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  contentBottomPadding?: number;
}) {
  return (
    <AuroraBackground variant="romantic">
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable
            style={styles.backButton}
            onPress={() =>
              goBackOrFallback({
                signedInFallback: "/(tabs)/profile",
                signedOutFallback: "/login",
              })
            }
            hitSlop={8}
          >
            <MaterialIcons name="arrow-back" size={20} color={SETTINGS_COLORS.text} />
          </Pressable>
          <Text style={styles.headerTitle}>{title}</Text>
          <View style={styles.backButton} />
        </View>

        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 10 : 0}
        >
          <View style={styles.flex}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
              contentContainerStyle={styles.scrollContent}
            >
              <View
                style={[
                  styles.content,
                  footer
                    ? { paddingBottom: contentBottomPadding ?? 128 }
                    : null,
                ]}
              >
                {children}
              </View>
            </ScrollView>

            {footer ? <View style={styles.footerWrap}>{footer}</View> : null}
          </View>
        </KeyboardAvoidingView>
      </View>
    </AuroraBackground>
  );
}

export function SettingsRow({
  icon,
  title,
  hint,
  onPress,
}: {
  icon: string;
  title: string;
  hint?: string;
  onPress?: () => void;
}) {
  const isInteractive = typeof onPress === "function";
  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        !isInteractive && styles.rowDisabled,
        pressed && isInteractive && styles.pressed,
      ]}
      onPress={onPress}
      disabled={!isInteractive}
      accessibilityRole={isInteractive ? "button" : undefined}
    >
      <View style={styles.rowLeft}>
        <View style={styles.iconWrap}>
          <MaterialIcons name={icon as any} size={18} color={SETTINGS_COLORS.primary} />
        </View>
        <View style={styles.rowTextWrap}>
          <Text style={styles.rowTitle}>{title}</Text>
          {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
        </View>
      </View>
      {isInteractive ? (
        <MaterialIcons name="chevron-right" size={20} color={SETTINGS_COLORS.lightText} />
      ) : null}
    </Pressable>
  );
}

export const SettingsTextField = React.forwardRef<TextInput, TextInputProps & {
  rightAccessory?: React.ReactNode;
  hint?: string | null;
  error?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
}>(function SettingsTextField(
  {
    rightAccessory,
    hint,
    error = false,
    multiline = false,
    containerStyle,
    inputStyle,
    onFocus,
    onBlur,
    ...inputProps
  },
  ref
) {
  const [focused, setFocused] = React.useState(false);
  const inputRef = React.useRef<TextInput | null>(null);

  const setInputRef = React.useCallback(
    (node: TextInput | null) => {
      inputRef.current = node;
      if (typeof ref === "function") {
        ref(node);
        return;
      }
      if (ref) {
        ref.current = node;
      }
    },
    [ref]
  );

  const canFocusFromContainer = inputProps.editable !== false;

  return (
    <View>
      <Pressable
        style={[
          styles.textFieldSurface,
          multiline ? styles.textFieldSurfaceMultiline : null,
          focused ? styles.textFieldSurfaceFocused : null,
          error ? styles.textFieldSurfaceError : null,
          containerStyle,
        ]}
        onPress={() => {
          if (!canFocusFromContainer || focused) {
            return;
          }
          inputRef.current?.focus();
        }}
        disabled={!canFocusFromContainer || focused}
      >
        <TextInput
          ref={setInputRef}
          {...inputProps}
          multiline={multiline}
          showSoftInputOnFocus={
            typeof inputProps.showSoftInputOnFocus === "boolean"
              ? inputProps.showSoftInputOnFocus
              : true
          }
          style={[
            styles.textFieldInput,
            multiline ? styles.textFieldInputMultiline : null,
            inputStyle,
          ]}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
        />
        {rightAccessory ? (
          <View style={styles.textFieldAccessory}>{rightAccessory}</View>
        ) : null}
      </Pressable>
      {hint ? (
        <Text style={[styles.textFieldHint, error ? styles.textFieldHintError : null]}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
});

export default function SettingsComponentsRoutePlaceholder() {
  return null;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  header: {
    marginHorizontal: 14,
    marginTop: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.border,
    backgroundColor: SETTINGS_COLORS.surface,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 20,
    fontWeight: "700",
  },
  backButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.62)",
  },
  scrollContent: {
    flexGrow: 1,
    backgroundColor: THEME_BG,
  },
  content: {
    padding: 14,
    gap: 10,
    paddingBottom: 36,
    backgroundColor: THEME_BG,
  },
  footerWrap: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    paddingTop: 8,
  },
  row: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.border,
    backgroundColor: "rgba(255,255,255,0.56)",
    paddingHorizontal: 10,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  rowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(124, 94, 219, 0.14)",
  },
  rowDisabled: {
    opacity: 0.7,
  },
  rowTextWrap: {
    flex: 1,
  },
  rowTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 14,
    fontWeight: "600",
  },
  rowHint: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 12,
    marginTop: 2,
  },
  textFieldSurface: {
    minHeight: 46,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.border,
    backgroundColor: "rgba(255,255,255,0.76)",
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  textFieldSurfaceMultiline: {
    minHeight: 140,
    alignItems: "flex-start",
    paddingVertical: 10,
  },
  textFieldSurfaceFocused: {
    borderColor: "rgba(124,94,219,0.28)",
    backgroundColor: "rgba(255,255,255,0.92)",
    shadowColor: "rgba(124,94,219,0.16)",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 10,
    elevation: 2,
  },
  textFieldSurfaceError: {
    borderColor: "rgba(217,80,116,0.34)",
  },
  textFieldInput: {
    flex: 1,
    color: SETTINGS_COLORS.text,
    fontSize: 14,
    paddingVertical: 11,
  },
  textFieldInputMultiline: {
    minHeight: 118,
    paddingVertical: 0,
    textAlignVertical: "top",
  },
  textFieldAccessory: {
    alignSelf: "center",
  },
  textFieldHint: {
    marginTop: 6,
    color: SETTINGS_COLORS.lightText,
    fontSize: 12,
    lineHeight: 18,
  },
  textFieldHintError: {
    color: "#D95074",
  },
  pressed: {
    transform: [{ scale: 0.985 }],
  },
});
