import React from "react";
import {
  ActivityIndicator,
  Modal,
  View,
  Text,
  Pressable,
  StyleSheet,
  Platform,
} from "react-native";
import { SolidSurface } from "@/components/ui/solid-surface";
import * as Haptics from "expo-haptics";

export type ConfirmDeleteModalProps = {
  visible: boolean;
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  isLoading?: boolean;
  /** Use "destructive" (rose) vs "warning" (amber) accent. Defaults to "destructive". */
  tone?: "destructive" | "warning";
};

const ACCENT = {
  destructive: "#E11D48",
  warning: "#D97706",
} as const;

export function ConfirmDeleteModal({
  visible,
  title = "Are you sure?",
  message,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
  isLoading = false,
  tone = "destructive",
}: ConfirmDeleteModalProps) {
  const accentColour = ACCENT[tone];

  function handleConfirm() {
    if (isLoading) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onConfirm();
  }

  const Inner = (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      <View style={styles.row}>
        <Pressable
          style={[styles.btn, styles.cancelBtn]}
          onPress={onCancel}
          disabled={isLoading}
          accessibilityRole="button"
          accessibilityLabel={cancelLabel}
        >
          <Text style={styles.cancelLabel}>{cancelLabel}</Text>
        </Pressable>
        <Pressable
          style={[
            styles.btn,
            styles.confirmBtn,
            { backgroundColor: accentColour },
            isLoading && styles.btnDisabled,
          ]}
          onPress={handleConfirm}
          disabled={isLoading}
          accessibilityRole="button"
          accessibilityLabel={confirmLabel}
        >
          {isLoading ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.confirmLabel}>{confirmLabel}</Text>
          )}
        </Pressable>
      </View>
    </View>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      statusBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <Pressable>
          {Platform.OS === "ios" ? (
            <SolidSurface intensity={50} tint="light" style={styles.blurWrap}>
              {Inner}
            </SolidSurface>
          ) : (
            <View style={styles.androidWrap}>{Inner}</View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.38)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 28,
  },
  blurWrap: {
    borderRadius: 22,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.62)",
    minWidth: 300,
  },
  androidWrap: {
    borderRadius: 22,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.62)",
    backgroundColor: "rgba(255,255,255,0.94)",
    minWidth: 300,
    shadowColor: "#CC7AA3",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 10,
  },
  card: {
    padding: 28,
    gap: 8,
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
    color: "#1F1A18",
    marginBottom: 4,
    textAlign: "center",
  },
  message: {
    fontSize: 14,
    color: "#4B3A3A",
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 12,
  },
  row: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  btn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  btnDisabled: {
    opacity: 0.8,
  },
  cancelBtn: {
    backgroundColor: "rgba(0,0,0,0.06)",
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
  },
  cancelLabel: {
    fontSize: 15,
    fontWeight: "600",
    color: "#1F1A18",
  },
  confirmBtn: {},
  confirmLabel: {
    fontSize: 15,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});
