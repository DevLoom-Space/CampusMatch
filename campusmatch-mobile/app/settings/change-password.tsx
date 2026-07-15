import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { changePassword } from "@/src/api/auth";
import { SETTINGS_COLORS, SettingsScreenShell, SettingsTextField } from "./_components";
import { goBackOrFallback } from "@/src/navigation/go-back";

export default function ChangePasswordScreen() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);

  const passwordsMatch = useMemo(() => {
    if (!confirmPassword) return true;
    return newPassword === confirmPassword;
  }, [confirmPassword, newPassword]);

  const handleSave = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      Alert.alert("Missing details", "Please fill in all password fields.");
      return;
    }

    if (newPassword !== confirmPassword) {
      Alert.alert(
        "Passwords do not match",
        "Confirm your new password exactly before continuing."
      );
      return;
    }

    try {
      setSaving(true);
      await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      Alert.alert("Password updated", "Your password was updated successfully.", [
        {
          text: "OK",
          onPress: () =>
            goBackOrFallback({
              signedInFallback: "/settings/account",
              signedOutFallback: "/login",
            }),
        },
      ]);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err: any) {
      const detail =
        err?.response?.data?.current_password?.[0] ||
        err?.response?.data?.new_password?.[0] ||
        err?.response?.data?.confirm_password?.[0] ||
        err?.response?.data?.detail ||
        "Could not update your password.";
      Alert.alert("Update failed", detail);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsScreenShell title="Change Password">
      <View style={styles.hero}>
        <Text style={styles.heroEyebrow}>Security</Text>
        <Text style={styles.heroTitle}>Refresh your password safely.</Text>
        <Text style={styles.heroHint}>
          Use your current password, choose a new one, and we will validate it
          before saving anything.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Password details</Text>
        <Text style={styles.sectionHint}>
          A strong password keeps your chats, profile, and notifications secure.
        </Text>

        <View style={styles.field}>
          <Text style={styles.label}>Current password</Text>
          <SettingsTextField
            value={currentPassword}
            onChangeText={setCurrentPassword}
            placeholder="Enter current password"
            placeholderTextColor={SETTINGS_COLORS.lightText}
            secureTextEntry={!showCurrent}
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="password"
            rightAccessory={
              <Pressable
                onPress={() => setShowCurrent((prev) => !prev)}
                style={styles.eyeButton}
              >
                <MaterialIcons
                  name={showCurrent ? "visibility" : "visibility-off"}
                  size={18}
                  color={SETTINGS_COLORS.lightText}
                />
              </Pressable>
            }
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>New password</Text>
          <SettingsTextField
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder="Create a new password"
            placeholderTextColor={SETTINGS_COLORS.lightText}
            secureTextEntry={!showNew}
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="newPassword"
            rightAccessory={
              <Pressable
                onPress={() => setShowNew((prev) => !prev)}
                style={styles.eyeButton}
              >
                <MaterialIcons
                  name={showNew ? "visibility" : "visibility-off"}
                  size={18}
                  color={SETTINGS_COLORS.lightText}
                />
              </Pressable>
            }
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Confirm new password</Text>
          <SettingsTextField
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="Re-enter new password"
            placeholderTextColor={SETTINGS_COLORS.lightText}
            secureTextEntry={!showConfirm}
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="password"
            error={!passwordsMatch}
            hint={
              !passwordsMatch
                ? "Confirm password must match the new password."
                : "Use at least 8 characters and avoid something easy to guess."
            }
            rightAccessory={
              <Pressable
                onPress={() => setShowConfirm((prev) => !prev)}
                style={styles.eyeButton}
              >
                <MaterialIcons
                  name={showConfirm ? "visibility" : "visibility-off"}
                  size={18}
                  color={SETTINGS_COLORS.lightText}
                />
              </Pressable>
            }
          />
        </View>
      </View>

      <View style={styles.footerCard}>
        <Pressable
          style={({ pressed }) => [
            styles.saveButton,
            pressed && styles.pressed,
            saving && styles.disabled,
          ]}
          onPress={handleSave}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <MaterialIcons name="lock-reset" size={18} color="#FFFFFF" />
              <Text style={styles.saveText}>Update password</Text>
            </>
          )}
        </Pressable>
      </View>
    </SettingsScreenShell>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    backgroundColor: "rgba(255,255,255,0.76)",
    padding: 18,
    gap: 8,
    shadowColor: "rgba(39, 23, 52, 0.12)",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 5,
  },
  heroEyebrow: {
    color: SETTINGS_COLORS.primary,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  heroTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 22,
    fontWeight: "700",
    lineHeight: 28,
  },
  heroHint: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 13,
    lineHeight: 20,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.7)",
    backgroundColor: "rgba(255,255,255,0.66)",
    padding: 16,
    gap: 12,
    shadowColor: "rgba(30, 19, 42, 0.16)",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.32,
    shadowRadius: 12,
    elevation: 4,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: SETTINGS_COLORS.text,
  },
  sectionHint: {
    fontSize: 12,
    color: SETTINGS_COLORS.lightText,
    lineHeight: 18,
    marginTop: -4,
  },
  field: {
    gap: 6,
  },
  label: {
    color: SETTINGS_COLORS.text,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  eyeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(244, 95, 122, 0.12)",
  },
  footerCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.65)",
    backgroundColor: "rgba(255,255,255,0.6)",
    padding: 14,
    shadowColor: "rgba(30, 19, 42, 0.12)",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 4,
  },
  saveButton: {
    borderRadius: 16,
    backgroundColor: SETTINGS_COLORS.primary,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    shadowColor: "rgba(244,95,122,0.45)",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 5,
  },
  saveText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  disabled: {
    opacity: 0.7,
  },
  pressed: {
    transform: [{ scale: 0.985 }],
  },
});
