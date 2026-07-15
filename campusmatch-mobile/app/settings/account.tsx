import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import {
  checkUsernameAvailability,
  getProfile,
  updateProfile,
} from "../../src/api/profile";
import { useAuthStore } from "@/src/api/store/authStore";
import { useNotificationBadgeStore } from "@/src/notifications/notification-badge-store";
import { usernameGlowStyle } from "@/src/profile/username-style";
import { SETTINGS_COLORS, SettingsScreenShell, SettingsTextField } from "./_components";

const USERNAME_MIN_LENGTH = 3;
const USERNAME_MAX_LENGTH = 24;
const ACCOUNT_COLORS = {
  accent: "#7C5EDB",
  accentDeep: "#5F49B3",
  accentMuted: "rgba(95,73,179,0.76)",
  accentSoft: "rgba(124,94,219,0.12)",
  accentSoftStrong: "rgba(124,94,219,0.18)",
  accentBorder: "rgba(124,94,219,0.22)",
  success: "#2C9A68",
  successSoft: "rgba(44,154,104,0.12)",
  successBorder: "rgba(44,154,104,0.18)",
  successSurface: "rgba(246,255,250,0.92)",
};

function normalizeUsernameInput(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/@/g, "")
    .trim()
    .replace(/[\s-]+/g, ".")
    .replace(/[^a-z0-9._]/g, "")
    .replace(/[._]{2,}/g, ".")
    .replace(/^\.|\.$/g, "")
    .slice(0, USERNAME_MAX_LENGTH);
}

function getUsernameFormatError(value: string) {
  if (!value) {
    return "Username is required.";
  }
  if (value.length < USERNAME_MIN_LENGTH) {
    return `Use at least ${USERNAME_MIN_LENGTH} characters.`;
  }
  if (!/^[a-z0-9](?:[a-z0-9._]{1,22}[a-z0-9])?$/.test(value)) {
    return "Use lowercase letters, numbers, dots, or underscores.";
  }
  if (
    value.includes("..") ||
    value.includes("__") ||
    value.includes("._") ||
    value.includes("_.")
  ) {
    return "Avoid repeated punctuation.";
  }
  return null;
}

export default function AccountScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [username, setUsername] = useState("");
  const [initialUsername, setInitialUsername] = useState("");
  const [usernameCheckLoading, setUsernameCheckLoading] = useState(false);
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(
    null
  );
  const [usernameSuggestions, setUsernameSuggestions] = useState<string[]>([]);
  const [usernameFeedback, setUsernameFeedback] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [bio, setBio] = useState("");
  const [major, setMajor] = useState("");
  const [year, setYear] = useState("");
  const [interests, setInterests] = useState("");
  const [hobbies, setHobbies] = useState("");
  const [height, setHeight] = useState("");
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const saveNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTokens = useAuthStore((state) => state.clearTokens);
  const clearNotificationState = useNotificationBadgeStore(
    (state) => state.clearNotificationState
  );

  const normalizedUsername = useMemo(
    () => normalizeUsernameInput(username),
    [username]
  );
  const usernameFormatError = useMemo(
    () => getUsernameFormatError(normalizedUsername),
    [normalizedUsername]
  );
  const accountHandle = normalizedUsername || initialUsername || "your.handle";

  const handleLogout = useCallback(() => {
    Alert.alert("Log out", "You will need to sign in again on this device.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Log out",
        style: "destructive",
        onPress: () => {
          clearNotificationState();
          clearTokens();
          router.replace("/login");
        },
      },
    ]);
  }, [clearNotificationState, clearTokens]);

  const handleDeleteAccountPlaceholder = useCallback(() => {
    Alert.alert(
      "Delete account coming soon",
      "This area is ready for a verified deletion flow, but that backend is not live yet."
    );
  }, []);

  const showSaveNotice = useCallback((message: string) => {
    setSaveNotice(message);
    if (saveNoticeTimerRef.current) {
      clearTimeout(saveNoticeTimerRef.current);
    }
    saveNoticeTimerRef.current = setTimeout(() => {
      setSaveNotice(null);
      saveNoticeTimerRef.current = null;
    }, 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (saveNoticeTimerRef.current) {
        clearTimeout(saveNoticeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        const profile = await getProfile();
        setUsername(profile.username || "");
        setInitialUsername(profile.username || "");
        setFullName(profile.full_name || "");
        setBio(profile.bio || "");
        setMajor(profile.major || "");
        setYear(profile.year_of_study || "");
        setInterests(profile.interests || "");
        setHobbies(profile.hobbies || "");
        setHeight(profile.height_cm ? String(profile.height_cm) : "");
      } catch (err: any) {
        Alert.alert(
          "Load failed",
          err?.response?.data?.detail || "Could not load account details."
        );
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, []);

  useEffect(() => {
    if (!normalizedUsername) {
      setUsernameAvailable(null);
      setUsernameFeedback(null);
      setUsernameSuggestions([]);
      return;
    }

    if (usernameFormatError) {
      setUsernameAvailable(false);
      setUsernameFeedback(usernameFormatError);
      setUsernameSuggestions([]);
      return;
    }

    let cancelled = false;
    setUsernameCheckLoading(true);

    const timeoutId = setTimeout(async () => {
      try {
        const response = await checkUsernameAvailability(normalizedUsername);
        if (cancelled) return;
        setUsernameAvailable(response.available);
        setUsernameSuggestions(response.suggestions || []);

        if (response.is_current_user) {
          setUsernameFeedback("This is your current username.");
        } else if (response.available) {
          setUsernameFeedback("Available and ready to use.");
        } else {
          setUsernameFeedback("That username is taken.");
        }
      } catch (err: any) {
        if (cancelled) return;
        setUsernameAvailable(null);
        setUsernameFeedback(
          err?.response?.data?.username?.[0] ||
            err?.response?.data?.detail ||
            "Could not check username availability."
        );
        setUsernameSuggestions([]);
      } finally {
        if (!cancelled) {
          setUsernameCheckLoading(false);
        }
      }
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [normalizedUsername, usernameFormatError]);

  const save = async () => {
    if (!fullName.trim()) {
      Alert.alert("Missing name", "Full name is required.");
      return;
    }

    const parsedHeight = height.trim() ? Number(height.trim()) : null;
    if (parsedHeight !== null && Number.isNaN(parsedHeight)) {
      Alert.alert("Invalid height", "Height must be a number in centimeters.");
      return;
    }

    if (usernameFormatError) {
      Alert.alert("Invalid username", usernameFormatError);
      return;
    }

    if (usernameCheckLoading) {
      Alert.alert(
        "Checking username",
        "Give us a second to validate that username."
      );
      return;
    }

    if (usernameAvailable === false && normalizedUsername !== initialUsername) {
      Alert.alert(
        "Username unavailable",
        "Choose an available username before saving."
      );
      return;
    }

    try {
      setSaving(true);
      const updatedProfile = await updateProfile({
        username: normalizedUsername,
        full_name: fullName.trim(),
        bio: bio.trim(),
        major: major.trim(),
        year_of_study: year.trim(),
        interests: interests.trim(),
        hobbies: hobbies.trim(),
        height_cm: parsedHeight,
      });
      const nextUsername = updatedProfile.username || normalizedUsername;
      setUsername(nextUsername);
      setInitialUsername(nextUsername);
      setUsernameAvailable(true);
      setUsernameFeedback("Saved across your profile.");
      showSaveNotice("Account details updated.");
    } catch (err: any) {
      Alert.alert(
        "Update failed",
        err?.response?.data?.detail || "Could not update account details."
      );
    } finally {
      setSaving(false);
    }
  };

  const saveFooter = (
    <View style={styles.stickyFooter}>
      <View style={styles.stickyFooterCopy}>
        <Text style={styles.stickyFooterTitle}>Save changes</Text>
        <Text style={styles.stickyFooterHint}>
          Apply updates everywhere in CampusMatch.
        </Text>
      </View>

      <Pressable
        style={({ pressed }) => [
          styles.saveButtonOuter,
          styles.stickySaveButton,
          pressed && styles.pressed,
          saving && styles.disabled,
        ]}
        onPress={save}
        disabled={saving}
      >
        <LinearGradient
          colors={["#6B53D0", "#8A68DD", "#B496F4"]}
          start={{ x: 0, y: 0.1 }}
          end={{ x: 1, y: 1 }}
          style={styles.saveButton}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <MaterialIcons name="check" size={18} color="#FFFFFF" />
              <Text style={styles.saveText}>Save</Text>
            </>
          )}
        </LinearGradient>
      </Pressable>
    </View>
  );

  if (loading) {
    return (
      <SettingsScreenShell title="Account">
        <View style={styles.center}>
          <ActivityIndicator size="small" color={SETTINGS_COLORS.primary} />
          <Text style={styles.hint}>Loading account details...</Text>
        </View>
      </SettingsScreenShell>
    );
  }

  return (
    <SettingsScreenShell
      title="Account"
      footer={saveFooter}
      contentBottomPadding={124}
    >
      <View style={styles.hero}>
        <Text style={styles.heroEyebrow}>Profile settings</Text>
        <Text style={styles.heroTitle}>
          Shape how people see you on CampusMatch.
        </Text>
        <Text style={styles.heroHint}>
          These details flow into discovery, your public profile, and social
          surfaces across the app.
        </Text>

        <View style={styles.heroMetaRow}>
          <View style={styles.heroHandlePill}>
            <MaterialIcons
              name="alternate-email"
              size={13}
              color={ACCOUNT_COLORS.accentDeep}
            />
            <Text style={[styles.heroHandleText, usernameGlowStyle]}>
              @{accountHandle}
            </Text>
          </View>

          <View style={styles.heroSyncPill}>
            <MaterialIcons
              name="check-circle"
              size={13}
              color={ACCOUNT_COLORS.success}
            />
            <Text style={styles.heroSyncText}>Synced</Text>
          </View>
        </View>
      </View>

      {saveNotice ? (
        <View style={styles.saveNotice}>
          <View style={styles.saveNoticeIconWrap}>
            <MaterialIcons name="check-circle" size={16} color={ACCOUNT_COLORS.success} />
          </View>
          <Text style={styles.saveNoticeText}>{saveNotice}</Text>
        </View>
      ) : null}

      <View style={styles.sectionCard}>
        <View style={styles.sectionHead}>
          <View style={styles.sectionIconWrap}>
            <MaterialIcons name="person-outline" size={16} color={ACCOUNT_COLORS.accentDeep} />
          </View>
          <View style={styles.sectionCopy}>
            <Text style={styles.sectionTitle}>Profile / Identity</Text>
            <Text style={styles.sectionHint}>
              How your profile appears across discovery and content.
            </Text>
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Username</Text>
          <SettingsTextField
            value={username}
            onChangeText={setUsername}
            placeholder="your.handle"
            placeholderTextColor={SETTINGS_COLORS.lightText}
            containerStyle={styles.inputSurface}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            importantForAutofill="no"
            rightAccessory={
              usernameCheckLoading ? (
                <ActivityIndicator size="small" color={SETTINGS_COLORS.primary} />
              ) : null
            }
          />

          <Text
            style={[
              styles.usernamePreview,
              usernameGlowStyle,
              usernameAvailable === false ? styles.usernameError : null,
              usernameAvailable === true ? styles.usernameSuccess : null,
            ]}
          >
            {normalizedUsername ? `@${normalizedUsername}` : "Choose a username"}
          </Text>

          {usernameFeedback ? (
            <Text
              style={[
                styles.usernameFeedback,
                usernameAvailable === false ? styles.usernameError : null,
                usernameAvailable === true ? styles.usernameSuccess : null,
              ]}
            >
              {usernameFeedback}
            </Text>
          ) : null}

          {usernameSuggestions.length ? (
            <View style={styles.suggestionsWrap}>
              {usernameSuggestions.map((suggestion) => (
                <Pressable
                  key={suggestion}
                  onPress={() => setUsername(suggestion)}
                  style={({ pressed }) => [
                    styles.suggestionChip,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.suggestionChipText}>@{suggestion}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Full name</Text>
          <SettingsTextField
            value={fullName}
            onChangeText={setFullName}
            placeholder="Full name"
            placeholderTextColor={SETTINGS_COLORS.lightText}
            containerStyle={styles.inputSurface}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Bio</Text>
          <SettingsTextField
            value={bio}
            onChangeText={setBio}
            placeholder="Share a little about yourself"
            placeholderTextColor={SETTINGS_COLORS.lightText}
            multiline
            containerStyle={[styles.inputSurface, styles.inputMultiline]}
          />
        </View>
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHead}>
          <View style={styles.sectionIconWrap}>
            <MaterialIcons name="school" size={16} color={ACCOUNT_COLORS.accentDeep} />
          </View>
          <View style={styles.sectionCopy}>
            <Text style={styles.sectionTitle}>Academic info</Text>
            <Text style={styles.sectionHint}>
              Keep your campus context current.
            </Text>
          </View>
        </View>

        <View style={styles.fieldRow}>
          <View style={styles.fieldHalf}>
            <Text style={styles.label}>Major</Text>
            <SettingsTextField
              value={major}
              onChangeText={setMajor}
              placeholder="Major"
              placeholderTextColor={SETTINGS_COLORS.lightText}
              containerStyle={styles.inputSurface}
            />
          </View>

          <View style={styles.fieldHalf}>
            <Text style={styles.label}>Year of study</Text>
            <SettingsTextField
              value={year}
              onChangeText={setYear}
              placeholder="Year"
              placeholderTextColor={SETTINGS_COLORS.lightText}
              containerStyle={styles.inputSurface}
            />
          </View>
        </View>
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHead}>
          <View style={styles.sectionIconWrap}>
            <MaterialIcons name="auto-awesome" size={16} color={ACCOUNT_COLORS.accentDeep} />
          </View>
          <View style={styles.sectionCopy}>
            <Text style={styles.sectionTitle}>Interests & lifestyle</Text>
            <Text style={styles.sectionHint}>
              Quick details that make your profile easier to connect with.
            </Text>
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Interests</Text>
          <SettingsTextField
            value={interests}
            onChangeText={setInterests}
            placeholder="Interests"
            placeholderTextColor={SETTINGS_COLORS.lightText}
            containerStyle={styles.inputSurface}
          />
        </View>

        <View style={styles.fieldRow}>
          <View style={styles.fieldHalf}>
            <Text style={styles.label}>Hobbies</Text>
            <SettingsTextField
              value={hobbies}
              onChangeText={setHobbies}
              placeholder="Hobbies"
              placeholderTextColor={SETTINGS_COLORS.lightText}
              containerStyle={styles.inputSurface}
            />
          </View>

          <View style={styles.fieldHalf}>
            <Text style={styles.label}>Height (cm)</Text>
            <SettingsTextField
              value={height}
              onChangeText={setHeight}
              placeholder="175"
              placeholderTextColor={SETTINGS_COLORS.lightText}
              keyboardType="number-pad"
              containerStyle={styles.inputSurface}
            />
          </View>
        </View>
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHead}>
          <View style={styles.sectionIconWrap}>
            <MaterialIcons name="shield" size={16} color={ACCOUNT_COLORS.accentDeep} />
          </View>
          <View style={styles.sectionCopy}>
            <Text style={styles.sectionTitle}>Security</Text>
            <Text style={styles.sectionHint}>
              Manage your password and account access.
            </Text>
          </View>
        </View>

        <Pressable
          onPress={() => router.push("/settings/change-password")}
          style={({ pressed }) => [styles.actionRow, pressed && styles.pressed]}
        >
          <View style={styles.actionIcon}>
            <MaterialIcons
              name="lock-outline"
              size={17}
              color={SETTINGS_COLORS.primary}
            />
          </View>
          <View style={styles.actionCopy}>
            <Text style={styles.actionTitle}>Change password</Text>
            <Text style={styles.actionHint}>
              Update it with current-password confirmation.
            </Text>
          </View>
          <MaterialIcons
            name="chevron-right"
            size={19}
            color={SETTINGS_COLORS.lightText}
          />
        </Pressable>
      </View>

      <View style={styles.dangerCard}>
        <View style={styles.sectionHead}>
          <View style={[styles.sectionIconWrap, styles.sectionIconWrapDanger]}>
            <MaterialIcons name="warning-amber" size={16} color="#B33D62" />
          </View>
          <View style={styles.sectionCopy}>
            <Text style={styles.dangerTitle}>Danger Zone</Text>
            <Text style={styles.dangerHint}>
              Low-frequency actions that affect account access.
            </Text>
          </View>
        </View>

        <Pressable
          onPress={handleLogout}
          style={({ pressed }) => [
            styles.dangerAction,
            styles.logoutAction,
            pressed && styles.pressed,
          ]}
        >
          <View style={[styles.dangerIcon, styles.logoutIcon]}>
            <MaterialIcons name="logout" size={17} color="#C74D78" />
          </View>
          <View style={styles.dangerCopy}>
            <Text style={styles.dangerActionTitle}>Log out</Text>
            <Text style={styles.dangerActionHint}>
              Sign out on this device.
            </Text>
          </View>
          <MaterialIcons name="chevron-right" size={19} color="#B78196" />
        </Pressable>

        <Pressable
          onPress={handleDeleteAccountPlaceholder}
          style={({ pressed }) => [
            styles.dangerAction,
            styles.deleteAction,
            pressed && styles.pressed,
          ]}
        >
          <View style={[styles.dangerIcon, styles.deleteIcon]}>
            <MaterialIcons name="delete-outline" size={17} color="#D95074" />
          </View>
          <View style={styles.dangerCopy}>
            <Text style={styles.deleteActionTitle}>Delete account</Text>
            <Text style={styles.dangerActionHint}>
              Reserved for the verified deletion flow.
            </Text>
          </View>
          <MaterialIcons name="schedule" size={17} color="#D79AAA" />
        </Pressable>
      </View>
    </SettingsScreenShell>
  );
}

const styles = StyleSheet.create({
  center: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.border,
    backgroundColor: "rgba(255,255,255,0.62)",
    padding: 16,
    alignItems: "center",
    gap: 8,
  },
  hint: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 13,
  },
  hero: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(159,130,230,0.26)",
    backgroundColor: "rgba(248,242,255,0.88)",
    paddingHorizontal: 16,
    paddingVertical: 15,
    gap: 7,
    shadowColor: "rgba(86, 51, 132, 0.2)",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.34,
    shadowRadius: 18,
    elevation: 5,
  },
  heroEyebrow: {
    color: ACCOUNT_COLORS.accentMuted,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.9,
    textTransform: "uppercase",
  },
  heroTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 20,
    fontWeight: "700",
    lineHeight: 25,
  },
  heroHint: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 12.5,
    lineHeight: 18,
  },
  heroMetaRow: {
    marginTop: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  heroHandlePill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ACCOUNT_COLORS.accentBorder,
    backgroundColor: ACCOUNT_COLORS.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  heroHandleText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  heroSyncPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ACCOUNT_COLORS.successBorder,
    backgroundColor: ACCOUNT_COLORS.successSurface,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  heroSyncText: {
    color: ACCOUNT_COLORS.success,
    fontSize: 11.5,
    fontWeight: "700",
  },
  sectionCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(154,126,224,0.22)",
    backgroundColor: "rgba(247,241,255,0.82)",
    padding: 14,
    gap: 12,
    shadowColor: "rgba(48, 27, 79, 0.14)",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 3,
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  sectionIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(124,94,219,0.24)",
    backgroundColor: "rgba(124,94,219,0.14)",
  },
  sectionIconWrapDanger: {
    borderColor: "rgba(217,80,116,0.3)",
    backgroundColor: "rgba(217,80,116,0.12)",
  },
  sectionCopy: {
    flex: 1,
    gap: 3,
    paddingTop: 1,
  },
  sectionTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 15,
    fontWeight: "800",
  },
  sectionHint: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 12,
    lineHeight: 16,
  },
  field: {
    gap: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(140,110,216,0.18)",
    backgroundColor: "rgba(255,255,255,0.54)",
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  fieldRow: {
    flexDirection: "row",
    gap: 10,
  },
  fieldHalf: {
    flex: 1,
    gap: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(140,110,216,0.18)",
    backgroundColor: "rgba(255,255,255,0.54)",
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  label: {
    color: SETTINGS_COLORS.text,
    fontSize: 11.8,
    fontWeight: "700",
    letterSpacing: 0.2,
    marginLeft: 1,
  },
  inputSurface: {
    borderRadius: 14,
    borderColor: "rgba(144,112,221,0.24)",
    backgroundColor: "rgba(242,235,255,0.9)",
  },
  inputMultiline: {
    minHeight: 118,
  },
  usernamePreview: {
    fontSize: 12.5,
    fontWeight: "600",
    marginTop: 2,
  },
  usernameFeedback: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 11.5,
    lineHeight: 16,
  },
  usernameSuccess: {
    color: "#208C62",
  },
  usernameError: {
    color: "#D95074",
  },
  suggestionsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
    marginTop: 4,
  },
  suggestionChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(124,94,219,0.28)",
    backgroundColor: "rgba(237,229,255,0.9)",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  suggestionChipText: {
    color: ACCOUNT_COLORS.accentDeep,
    fontSize: 11.5,
    fontWeight: "700",
  },
  actionRow: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(140,110,216,0.22)",
    backgroundColor: "rgba(245,238,255,0.86)",
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  actionIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: ACCOUNT_COLORS.accentSoft,
  },
  actionCopy: {
    flex: 1,
  },
  actionTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 13.5,
    fontWeight: "700",
  },
  actionHint: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 11.5,
    marginTop: 2,
    lineHeight: 16,
  },
  stickyFooter: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(153,123,226,0.22)",
    backgroundColor: "rgba(247,240,255,0.9)",
    paddingHorizontal: 14,
    paddingVertical: 12,
    shadowColor: "rgba(66, 36, 109, 0.18)",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 6,
  },
  stickyFooterCopy: {
    marginBottom: 10,
  },
  stickyFooterTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 13.5,
    fontWeight: "700",
  },
  stickyFooterHint: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 2,
  },
  stickySaveButton: {
    minHeight: 48,
  },
  saveButtonOuter: {
    borderRadius: 15,
    overflow: "hidden",
    shadowColor: "rgba(124,94,219,0.3)",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 5,
  },
  saveButton: {
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  saveText: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "700",
  },
  disabled: {
    opacity: 0.7,
  },
  saveNotice: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(44,154,104,0.22)",
    backgroundColor: "rgba(240,255,247,0.92)",
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    shadowColor: "rgba(44,154,104,0.2)",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 3,
  },
  saveNoticeIconWrap: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(44,154,104,0.12)",
  },
  saveNoticeText: {
    flex: 1,
    color: "#216C4B",
    fontSize: 12.5,
    fontWeight: "700",
  },
  dangerCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(229, 191, 205, 0.5)",
    backgroundColor: "rgba(255,241,246,0.74)",
    padding: 14,
    gap: 10,
    shadowColor: "rgba(71, 37, 57, 0.08)",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 2,
  },
  dangerTitle: {
    color: "#5B3347",
    fontSize: 14,
    fontWeight: "800",
  },
  dangerHint: {
    color: "#8B6676",
    fontSize: 12,
    lineHeight: 16,
  },
  dangerAction: {
    borderRadius: 15,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  logoutAction: {
    borderColor: "rgba(232,191,208,0.52)",
    backgroundColor: "rgba(255,252,253,0.86)",
  },
  deleteAction: {
    borderColor: "rgba(217,80,116,0.14)",
    backgroundColor: "rgba(255,249,250,0.9)",
  },
  dangerIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  logoutIcon: {
    backgroundColor: "rgba(199,77,120,0.08)",
  },
  deleteIcon: {
    backgroundColor: "rgba(217,80,116,0.1)",
  },
  dangerCopy: {
    flex: 1,
  },
  dangerActionTitle: {
    color: "#5B3347",
    fontSize: 13.5,
    fontWeight: "700",
  },
  deleteActionTitle: {
    color: "#B33D62",
    fontSize: 13.5,
    fontWeight: "700",
  },
  dangerActionHint: {
    color: "#8B6676",
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 2,
  },
  pressed: {
    transform: [{ scale: 0.985 }],
  },
});
