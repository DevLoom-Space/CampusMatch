import React from "react";
import {
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";
import { AppPalette } from "@/constants/palette";

type ComposerTextFieldProps = TextInputProps & {
  leftAccessory?: React.ReactNode;
  rightAccessory?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  focusedContainerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  onPressContainer?: () => void;
  pressableDisabled?: boolean;
};

export const ComposerTextField = React.forwardRef<TextInput, ComposerTextFieldProps>(
  function ComposerTextField(
    {
      leftAccessory,
      rightAccessory,
      containerStyle,
      focusedContainerStyle,
      inputStyle,
      onPressContainer,
      pressableDisabled = false,
      onFocus,
      onBlur,
      multiline = false,
      autoComplete,
      blurOnSubmit,
      importantForAutofill,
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

    const canFocusFromContainer =
      !pressableDisabled && inputProps.editable !== false;

    const handlePressContainer = React.useCallback(() => {
      if (!canFocusFromContainer || focused) {
        return;
      }
      onPressContainer?.();
      inputRef.current?.focus();
    }, [canFocusFromContainer, focused, onPressContainer]);

    const surfaceStyles = [
      styles.surface,
      multiline ? styles.surfaceMultiline : null,
      focused ? styles.surfaceFocused : null,
      focused ? focusedContainerStyle : null,
      containerStyle,
    ];

    const content = (
      <>
        {leftAccessory ? <View style={styles.accessory}>{leftAccessory}</View> : null}
        <TextInput
          ref={setInputRef}
          {...inputProps}
          multiline={multiline}
          autoComplete={autoComplete ?? "off"}
          blurOnSubmit={blurOnSubmit ?? false}
          showSoftInputOnFocus={
            typeof inputProps.showSoftInputOnFocus === "boolean"
              ? inputProps.showSoftInputOnFocus
              : true
          }
          importantForAutofill={importantForAutofill ?? "no"}
          textBreakStrategy={Platform.OS === "android" ? "simple" : undefined}
          underlineColorAndroid="transparent"
          disableFullscreenUI={
            typeof inputProps.disableFullscreenUI === "boolean"
              ? inputProps.disableFullscreenUI
              : true
          }
          style={[
            styles.input,
            multiline ? styles.inputMultiline : null,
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
        {rightAccessory ? <View style={styles.accessory}>{rightAccessory}</View> : null}
      </>
    );

    return (
      <Pressable
        style={surfaceStyles}
        onPress={handlePressContainer}
        disabled={!canFocusFromContainer || focused}
      >
        {content}
      </Pressable>
    );
  }
);

const styles = StyleSheet.create({
  surface: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  surfaceMultiline: {
    alignItems: "flex-start",
    paddingVertical: 10,
  },
  surfaceFocused: {
    borderColor: AppPalette.brand.primary,
    backgroundColor: "#FFFFFF",
    shadowColor: AppPalette.brand.primary,
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 2,
  },
  accessory: {
    alignSelf: "center",
  },
  input: {
    flex: 1,
    minHeight: 24,
    color: AppPalette.text.primary,
    opacity: 1,
    fontSize: 14,
    paddingVertical: Platform.OS === "android" ? 8 : 10,
    includeFontPadding: false,
  },
  inputMultiline: {
    minHeight: 72,
    textAlignVertical: "top",
    paddingVertical: 0,
  },
});
