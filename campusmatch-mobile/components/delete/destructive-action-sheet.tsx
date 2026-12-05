import React, { useEffect, useRef } from "react";
import {
  Modal,
  View,
  Text,
  Pressable,
  StyleSheet,
  Animated,
  Platform,
} from "react-native";
import { SolidSurface } from "@/components/ui/solid-surface";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MaterialIcons } from "@expo/vector-icons";

export type ActionSheetOption = {
  label: string;
  icon?: string;
  /** "destructive" → rose, "default" → standard, "cancel" → dismiss row. */
  role?: "destructive" | "default" | "cancel";
  onPress: () => void;
};

export type DestructiveActionSheetProps = {
  visible: boolean;
  title?: string;
  headerContent?: React.ReactNode;
  options: ActionSheetOption[];
  onDismiss: () => void;
};

export function DestructiveActionSheet({
  visible,
  title,
  headerContent,
  options,
  onDismiss,
}: DestructiveActionSheetProps) {
  const insets = useSafeAreaInsets();
  const slideAnim = useRef(new Animated.Value(300)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(slideAnim, {
          toValue: 0,
          useNativeDriver: true,
          damping: 22,
          stiffness: 260,
        }),
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 300,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: 160,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, slideAnim, fadeAnim]);

  function handleOptionPress(option: ActionSheetOption) {
    if (option.role !== "cancel") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    onDismiss();
    // Small delay so sheet dismisses before action runs.
    setTimeout(option.onPress, 50);
  }

  const mainOptions = options.filter((o) => o.role !== "cancel");
  const cancelOption = options.find((o) => o.role === "cancel");

  const Sheet = (
    <>
      {title ? <Text style={styles.sheetTitle}>{title}</Text> : null}
      {headerContent ? <View style={styles.headerContentWrap}>{headerContent}</View> : null}
      {mainOptions.map((option, index) => (
        <React.Fragment key={option.label}>
          {index > 0 && <View style={styles.optionDivider} />}
          <Pressable
            style={({ pressed }) => [styles.optionRow, pressed && styles.optionPressed]}
            onPress={() => handleOptionPress(option)}
            accessibilityRole="button"
            accessibilityLabel={option.label}
          >
            <View
              style={[
                styles.optionIconWrap,
                option.role === "destructive" && styles.optionIconWrapDestructive,
              ]}
            >
              <MaterialIcons
                name={(option.icon || (option.role === "destructive" ? "delete-outline" : "chevron-right")) as any}
                size={18}
                color={option.role === "destructive" ? "#E11D48" : "#7E3AAB"}
              />
            </View>
            <Text
              style={[
                styles.optionLabel,
                option.role === "destructive" && styles.destructiveLabel,
              ]}
            >
              {option.label}
            </Text>
            {option.role !== "destructive" ? (
              <MaterialIcons name="chevron-right" size={16} color="rgba(125,92,153,0.7)" />
            ) : (
              <View style={styles.destructiveDot} />
            )}
          </Pressable>
        </React.Fragment>
      ))}
    </>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onDismiss}
      statusBarTranslucent
    >
      <Animated.View style={[styles.backdrop, { opacity: fadeAnim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onDismiss} />
        <Animated.View
          style={[
            styles.container,
            { transform: [{ translateY: slideAnim }], paddingBottom: insets.bottom + 12 },
          ]}
        >
          {Platform.OS === "ios" ? (
            <SolidSurface intensity={60} tint="light" style={styles.blurSheet}>
              {Sheet}
            </SolidSurface>
          ) : (
            <View style={styles.androidSheet}>{Sheet}</View>
          )}

          {cancelOption && (
            <Pressable
              style={({ pressed }) => [styles.cancelRow, pressed && styles.optionPressed]}
              onPress={() => handleOptionPress(cancelOption)}
              accessibilityRole="button"
              accessibilityLabel={cancelOption.label}
            >
              {Platform.OS === "ios" ? (
                <SolidSurface intensity={60} tint="light" style={styles.blurCancel}>
                  <Text style={styles.cancelLabel}>{cancelOption.label}</Text>
                </SolidSurface>
              ) : (
                <View style={styles.androidCancel}>
                  <Text style={styles.cancelLabel}>{cancelOption.label}</Text>
                </View>
              )}
            </Pressable>
          )}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(41,16,62,0.32)",
    justifyContent: "flex-end",
  },
  container: {
    paddingHorizontal: 14,
    gap: 10,
  },
  blurSheet: {
    borderRadius: 24,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.76)",
    shadowColor: "#B96DF2",
    shadowOffset: { width: 0, height: -10 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
  },
  androidSheet: {
    borderRadius: 24,
    overflow: "hidden",
    backgroundColor: "rgba(252,247,255,0.98)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.76)",
    shadowColor: "#B96DF2",
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 14,
  },
  sheetTitle: {
    fontSize: 12,
    color: "#8A689B",
    letterSpacing: 0.35,
    textTransform: "uppercase",
    textAlign: "center",
    paddingTop: 14,
    paddingHorizontal: 20,
    paddingBottom: 8,
    fontWeight: "700",
  },
  headerContentWrap: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  optionDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(143,98,171,0.24)",
    marginHorizontal: 16,
  },
  optionRow: {
    minHeight: 54,
    paddingVertical: 12,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  optionLabel: {
    flex: 1,
    fontSize: 16,
    fontWeight: "500",
    color: "#2A2030",
  },
  destructiveLabel: {
    color: "#E11D48",
    fontWeight: "600",
  },
  optionIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(145,93,181,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.66)",
  },
  optionIconWrapDestructive: {
    backgroundColor: "rgba(225,29,72,0.1)",
  },
  destructiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(225,29,72,0.8)",
  },
  optionPressed: {
    opacity: 0.74,
  },
  cancelRow: {
    borderRadius: 20,
    overflow: "hidden",
  },
  blurCancel: {
    borderRadius: 20,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.76)",
    paddingVertical: 15,
    alignItems: "center",
    backgroundColor: "rgba(253,249,255,0.88)",
  },
  androidCancel: {
    borderRadius: 20,
    backgroundColor: "rgba(252,247,255,0.98)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.76)",
    paddingVertical: 15,
    alignItems: "center",
  },
  cancelLabel: {
    fontSize: 16,
    fontWeight: "600",
    color: "#2A2030",
  },
});
