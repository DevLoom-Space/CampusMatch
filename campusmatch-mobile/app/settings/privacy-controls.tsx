import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import {
  BlockedUser,
  blockUser,
  getBlockedUsers,
  getPrivacySettings,
  LastSeenVisibility,
  unblockUser,
  updatePrivacySettings,
} from "@/src/api/privacy";
import { SETTINGS_COLORS, SettingsScreenShell, SettingsTextField } from "./_components";

const LAST_SEEN_OPTIONS: {
  value: LastSeenVisibility;
  title: string;
  description: string;
}[] = [
  {
    value: "everyone",
    title: "Everyone",
    description: "Anyone you chat with can see when you were last active.",
  },
  {
    value: "matches",
    title: "Matches only",
    description:
      "Only people you have an active match with can see your last seen. If you hide yours, you won't see theirs either.",
  },
  {
    value: "nobody",
    title: "Nobody",
    description:
      "Hide your last seen from other people in chat. You won't see theirs either.",
  },
];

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
    .slice(0, 24);
}

function buildInitials(name: string, username: string) {
  const source = name.trim() || username.trim();
  const parts = source.split(/\s+/).filter(Boolean).slice(0, 2);
  if (!parts.length) return "?";
  return parts.map((part) => part[0]?.toUpperCase() || "").join("");
}

function getPrivacyErrorMessage(error: any) {
  return (
    error?.response?.data?.username?.[0] ||
    error?.response?.data?.detail ||
    error?.message ||
    "Something went wrong."
  );
}

export default function PrivacyControlsScreen() {
  const inputRef = useRef<TextInput | null>(null);
  const didPrefillRef = useRef(false);
  const { prefillUsername, prefillLabel, autoFocusBlock } = useLocalSearchParams<{
    prefillUsername?: string;
    prefillLabel?: string;
    autoFocusBlock?: string;
  }>();

  const [blockedInput, setBlockedInput] = useState("");
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [lastSeenVisibility, setLastSeenVisibility] =
    useState<LastSeenVisibility | null>(null);
  const [savingLastSeen, setSavingLastSeen] =
    useState<LastSeenVisibility | null>(null);
  const [isBlockInputFocused, setIsBlockInputFocused] = useState(false);

  const suggestedBlockId = useMemo(() => {
    const raw = normalizeUsernameInput(String(prefillUsername || ""));
    return raw ? `@${raw}` : "";
  }, [prefillUsername]);

  const normalizedBlockedInput = useMemo(
    () => normalizeUsernameInput(blockedInput),
    [blockedInput]
  );

  const isSuggestedUserBlocked = useMemo(() => {
    if (!suggestedBlockId) return false;
    const suggestedUsername = suggestedBlockId.replace(/^@/, "");
    return blockedUsers.some((user) => user.username === suggestedUsername);
  }, [blockedUsers, suggestedBlockId]);

  useEffect(() => {
    const loadPrivacyState = async () => {
      try {
        const [blockedResponse, settingsResponse] = await Promise.all([
          getBlockedUsers(),
          getPrivacySettings(),
        ]);
        setBlockedUsers(blockedResponse.results);
        setLastSeenVisibility(settingsResponse.last_seen_visibility);
      } catch (error: any) {
        setLastSeenVisibility((current) => current || "everyone");
        Alert.alert("Could not load privacy settings", getPrivacyErrorMessage(error));
      } finally {
        setLoading(false);
      }
    };

    void loadPrivacyState();
  }, []);

  const handleLastSeenVisibilityChange = async (
    nextValue: LastSeenVisibility
  ) => {
    if (nextValue === lastSeenVisibility || savingLastSeen) {
      return;
    }

    const previousValue = lastSeenVisibility;
    try {
      setSavingLastSeen(nextValue);
      setLastSeenVisibility(nextValue);
      const updated = await updatePrivacySettings({
        last_seen_visibility: nextValue,
      });
      setLastSeenVisibility(updated.last_seen_visibility);
    } catch (error: any) {
      setLastSeenVisibility(previousValue);
      Alert.alert(
        "Could not update last seen",
        getPrivacyErrorMessage(error)
      );
    } finally {
      setSavingLastSeen(null);
    }
  };

  useEffect(() => {
    if (!suggestedBlockId || didPrefillRef.current) {
      return;
    }

    didPrefillRef.current = true;
    setBlockedInput((current) => current || suggestedBlockId);
  }, [suggestedBlockId]);

  useEffect(() => {
    if (!suggestedBlockId) {
      return;
    }

    if (autoFocusBlock !== "1" && autoFocusBlock !== "true") {
      return;
    }

    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 220);

    return () => clearTimeout(timer);
  }, [autoFocusBlock, suggestedBlockId]);

  const performBlock = async () => {
    if (!normalizedBlockedInput) {
      Alert.alert(
        "Enter a username",
        "Add the username you want to block before continuing."
      );
      return;
    }

    try {
      setSubmitting(true);
      const createdBlock = await blockUser(normalizedBlockedInput);
      setBlockedUsers((prev) => [createdBlock, ...prev]);
      setBlockedInput("");
      Alert.alert(
        "User blocked",
        `@${createdBlock.username} was added to your blocked list.`
      );
    } catch (error: any) {
      Alert.alert("Could not block user", getPrivacyErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const confirmBlock = () => {
    if (!normalizedBlockedInput) {
      Alert.alert(
        "Enter a username",
        "Add the username you want to block before continuing."
      );
      return;
    }

    Alert.alert(
      `Block @${normalizedBlockedInput}?`,
      "This person will be added to your blocked users list. You can unblock them later from this screen.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block user",
          style: "destructive",
          onPress: () => {
            void performBlock();
          },
        },
      ]
    );
  };

  const handleUnblock = (user: BlockedUser) => {
    Alert.alert(
      `Unblock @${user.username}?`,
      "They will be removed from your blocked users list.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Unblock",
          onPress: async () => {
            try {
              setRemovingId(user.id);
              await unblockUser(user.id);
              setBlockedUsers((prev) => prev.filter((item) => item.id !== user.id));
              Alert.alert("User unblocked", `@${user.username} is no longer blocked.`);
            } catch (error: any) {
              Alert.alert("Could not unblock user", getPrivacyErrorMessage(error));
            } finally {
              setRemovingId(null);
            }
          },
        },
      ]
    );
  };

  return (
    <SettingsScreenShell title="Privacy & Safety">
      <View style={styles.hero}>
        <Text style={styles.heroEyebrow}>Privacy & Safety</Text>
        <Text style={styles.heroTitle}>
          Control who can still reach your space.
        </Text>
        <Text style={styles.heroHint}>
          Blocked users are kept in one place, and legal information stays easy
          to access without cluttering the rest of your settings.
        </Text>
      </View>

      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Chat presence</Text>
        <Text style={styles.sectionHint}>
          Choose who can see when you were last active in chat.
        </Text>

        <View style={styles.listContainer}>
          {loading && lastSeenVisibility === null ? (
            <View style={styles.emptyState}>
              <ActivityIndicator size="small" color={SETTINGS_COLORS.primary} />
              <Text style={styles.emptyTitle}>Loading visibility options...</Text>
            </View>
          ) : (
            LAST_SEEN_OPTIONS.map((option, index) => {
              const isSelected = lastSeenVisibility === option.value;
              const isSaving = savingLastSeen === option.value;

              return (
                <Pressable
                  key={option.value}
                  style={({ pressed }) => [
                    styles.visibilityRow,
                    index !== LAST_SEEN_OPTIONS.length - 1
                      ? styles.blockedRowDivider
                      : null,
                    isSelected ? styles.visibilityRowSelected : null,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => {
                    void handleLastSeenVisibilityChange(option.value);
                  }}
                  disabled={Boolean(savingLastSeen)}
                >
                  <View
                    style={[
                      styles.visibilityDotWrap,
                      isSelected ? styles.visibilityDotWrapSelected : null,
                    ]}
                  >
                    <View
                      style={[
                        styles.visibilityDot,
                        isSelected ? styles.visibilityDotSelected : null,
                      ]}
                    >
                      {isSelected ? (
                        <MaterialIcons
                          name="check"
                          size={14}
                          color={SETTINGS_COLORS.primary}
                        />
                      ) : null}
                    </View>
                  </View>

                  <View style={styles.visibilityCopy}>
                    <Text style={styles.visibilityTitle}>{option.title}</Text>
                    <Text style={styles.visibilityHint}>{option.description}</Text>
                  </View>

                  <View style={styles.visibilityIndicatorWrap}>
                    {isSaving ? (
                      <ActivityIndicator
                        size="small"
                        color={SETTINGS_COLORS.primary}
                      />
                    ) : null}
                  </View>
                </Pressable>
              );
            })
          )}
        </View>

        <View style={styles.inlineNoteRow}>
          <MaterialIcons
            name="info-outline"
            size={16}
            color={SETTINGS_COLORS.lightText}
          />
          <Text style={styles.inlineNoteText}>
            If you hide your last seen, you won&apos;t be able to see other people&apos;s last seen either.
          </Text>
        </View>
      </View>

      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Safety / Blocking</Text>
        <Text style={styles.sectionHint}>
          Add someone by username to keep your privacy controls tidy and easy to
          manage.
        </Text>

        {suggestedBlockId ? (
          <View style={styles.prefillBanner}>
            <View style={styles.prefillBannerIcon}>
              <MaterialIcons
                name="shield"
                size={16}
                color={SETTINGS_COLORS.primary}
              />
            </View>
            <View style={styles.prefillBannerTextWrap}>
              <Text style={styles.prefillBannerTitle}>
                {isSuggestedUserBlocked
                  ? `${prefillLabel || suggestedBlockId} is already blocked`
                  : `Ready to block ${prefillLabel || suggestedBlockId}`}
              </Text>
              <Text style={styles.prefillBannerSubtitle}>
                {isSuggestedUserBlocked
                  ? "You can remove them from your blocked list below whenever you want."
                  : "We prefilled this user from chat so you can confirm the action without retyping."}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={styles.field}>
          <Text style={styles.label}>Block user</Text>
          <View style={styles.blockInputHeadRow}>
            <MaterialIcons
              name="alternate-email"
              size={18}
              color={SETTINGS_COLORS.primary}
            />
            <Text style={styles.blockInputLabel}>
              {normalizedBlockedInput ? `@${normalizedBlockedInput}` : "Username to block"}
            </Text>
          </View>
          <SettingsTextField
            ref={inputRef}
            value={blockedInput}
            onChangeText={setBlockedInput}
            placeholder="e.g. @user123"
            placeholderTextColor={SETTINGS_COLORS.lightText}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            importantForAutofill="no"
            keyboardType="default"
            returnKeyType="next"
            blurOnSubmit={false}
            onFocus={() => setIsBlockInputFocused(true)}
            onBlur={() => setIsBlockInputFocused(false)}
            containerStyle={[
              styles.blockTextField,
              isBlockInputFocused ? styles.blockTextFieldFocused : null,
            ]}
            inputStyle={styles.blockTextFieldInput}
          />
          <Text style={styles.blockInputHint}>
            {normalizedBlockedInput
              ? `This will block @${normalizedBlockedInput}.`
              : "Enter the username exactly as it appears in the app."}
          </Text>
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.blockButton,
            pressed && styles.pressed,
            (submitting || !normalizedBlockedInput) && styles.disabled,
          ]}
          onPress={confirmBlock}
          disabled={submitting || !normalizedBlockedInput}
        >
          {submitting ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <MaterialIcons name="block" size={18} color="#FFFFFF" />
              <Text style={styles.blockButtonText}>Block user</Text>
            </>
          )}
        </Pressable>
      </View>

      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Blocked users</Text>
        <Text style={styles.sectionHint}>
          Review and reverse blocks anytime from this list.
        </Text>

        <View style={styles.listContainer}>
          {loading ? (
            <View style={styles.emptyState}>
              <ActivityIndicator size="small" color={SETTINGS_COLORS.primary} />
              <Text style={styles.emptyTitle}>Loading blocked users...</Text>
            </View>
          ) : blockedUsers.length === 0 ? (
            <View style={styles.emptyState}>
              <View style={styles.emptyIcon}>
                <MaterialIcons
                  name="verified-user"
                  size={22}
                  color={SETTINGS_COLORS.primary}
                />
              </View>
              <Text style={styles.emptyTitle}>No blocked users yet</Text>
              <Text style={styles.emptyHint}>
                When you block someone, they will appear here for quick review and unblock access.
              </Text>
            </View>
          ) : (
            blockedUsers.map((user, index) => {
              const initials = buildInitials(user.full_name, user.username);
              const isRemoving = removingId === user.id;

              return (
                <View
                  key={user.id}
                  style={[
                    styles.blockedRow,
                    index !== blockedUsers.length - 1 ? styles.blockedRowDivider : null,
                  ]}
                >
                  <View style={styles.blockedUserMeta}>
                    {user.avatar_image_url ? (
                      <Image
                        source={{ uri: user.avatar_image_url }}
                        style={styles.avatar}
                      />
                    ) : (
                      <View style={styles.avatarFallback}>
                        <Text style={styles.avatarFallbackText}>{initials}</Text>
                      </View>
                    )}

                    <View style={styles.blockedTextWrap}>
                      <Text style={styles.blockedName} numberOfLines={1}>
                        {user.full_name || user.username}
                      </Text>
                      <Text style={styles.blockedUsername} numberOfLines={1}>
                        @{user.username}
                      </Text>
                    </View>
                  </View>

                  <Pressable
                    onPress={() => handleUnblock(user)}
                    style={({ pressed }) => [
                      styles.unblockButton,
                      pressed && styles.pressed,
                      isRemoving && styles.disabled,
                    ]}
                    disabled={isRemoving}
                  >
                    {isRemoving ? (
                      <ActivityIndicator
                        size="small"
                        color={SETTINGS_COLORS.primary}
                      />
                    ) : (
                      <Text style={styles.unblockText}>Unblock</Text>
                    )}
                  </Pressable>
                </View>
              );
            })
          )}
        </View>
      </View>

      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Legal / Information</Text>
        <Text style={styles.sectionHint}>
          Open the privacy summary for the current in-app legal overview.
        </Text>

        <Pressable
          style={({ pressed }) => [
            styles.policyRow,
            pressed && styles.pressed,
          ]}
          onPress={() => router.push("/privacy")}
        >
          <View style={styles.policyIcon}>
            <MaterialIcons name="policy" size={18} color={SETTINGS_COLORS.primary} />
          </View>
          <View style={styles.policyTextWrap}>
            <Text style={styles.policyTitle}>Privacy Policy</Text>
            <Text style={styles.policyHint}>
              Review the current in-app summary of how CampusMatch handles data.
            </Text>
          </View>
          <MaterialIcons
            name="chevron-right"
            size={20}
            color={SETTINGS_COLORS.lightText}
          />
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
  sectionCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.65)",
    backgroundColor: "rgba(255,255,255,0.64)",
    padding: 16,
    gap: 12,
    shadowColor: "rgba(30, 19, 42, 0.11)",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 4,
  },
  sectionTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 15,
    fontWeight: "700",
  },
  sectionHint: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 12,
    lineHeight: 18,
    marginTop: -4,
  },
  prefillBanner: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(244,95,122,0.18)",
    backgroundColor: "rgba(255,247,250,0.76)",
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: "row",
    gap: 10,
  },
  prefillBannerIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(244,95,122,0.12)",
  },
  prefillBannerTextWrap: {
    flex: 1,
  },
  prefillBannerTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  prefillBannerSubtitle: {
    marginTop: 3,
    color: SETTINGS_COLORS.lightText,
    fontSize: 12.5,
    lineHeight: 18,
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
  blockButton: {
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
  blockButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  listContainer: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.7)",
    backgroundColor: "rgba(255,255,255,0.7)",
    overflow: "hidden",
  },
  inlineNoteRow: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  inlineNoteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: SETTINGS_COLORS.lightText,
  },
  visibilityRow: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  visibilityRowSelected: {
    backgroundColor: "rgba(124,94,219,0.09)",
    borderWidth: 1,
    borderColor: "rgba(124,94,219,0.16)",
    borderRadius: 14,
    shadowColor: "rgba(124,94,219,0.12)",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 1,
    shadowRadius: 12,
    elevation: 2,
  },
  visibilityDotWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.9)",
    borderWidth: 1,
    borderColor: "rgba(124,94,219,0.08)",
  },
  visibilityDotWrapSelected: {
    backgroundColor: "rgba(124,94,219,0.12)",
    borderColor: "rgba(124,94,219,0.18)",
  },
  visibilityDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: "rgba(124,94,219,0.24)",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  visibilityDotSelected: {
    backgroundColor: "rgba(124,94,219,0.12)",
    borderColor: "rgba(124,94,219,0.24)",
  },
  visibilityCopy: {
    flex: 1,
  },
  visibilityTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  visibilityHint: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 3,
  },
  visibilityIndicator: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(124,94,219,0.16)",
    backgroundColor: "rgba(255,255,255,0.86)",
    alignItems: "center",
    justifyContent: "center",
  },
  visibilityIndicatorSelected: {
    borderColor: "rgba(124,94,219,0.28)",
    backgroundColor: "rgba(124,94,219,0.12)",
  },
  visibilityIndicatorWrap: {
    minWidth: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  blockInputHeadRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 2,
  },
  blockTextField: {
    borderRadius: 16,
    borderColor: SETTINGS_COLORS.border,
    backgroundColor: "rgba(255,255,255,0.76)",
  },
  blockTextFieldFocused: {
    borderColor: "rgba(124,94,219,0.3)",
    backgroundColor: "rgba(255,255,255,0.96)",
    shadowColor: "rgba(124,94,219,0.14)",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 1,
    shadowRadius: 14,
    elevation: 2,
  },
  blockTextFieldInput: {
    fontSize: 15,
    fontWeight: "600",
  },
  blockInputLabel: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 11.5,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  blockInputHint: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 12,
    lineHeight: 18,
  },
  emptyState: {
    paddingHorizontal: 18,
    paddingVertical: 26,
    alignItems: "center",
    gap: 10,
  },
  emptyIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(244,95,122,0.12)",
  },
  emptyTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  emptyHint: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  blockedRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  blockedRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(37,26,43,0.08)",
  },
  blockedUserMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(244,95,122,0.12)",
  },
  avatarFallback: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(244,95,122,0.14)",
  },
  avatarFallbackText: {
    color: SETTINGS_COLORS.primary,
    fontSize: 13,
    fontWeight: "800",
  },
  blockedTextWrap: {
    flex: 1,
  },
  blockedName: {
    color: SETTINGS_COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  blockedUsername: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 12,
    marginTop: 2,
  },
  unblockButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(244,95,122,0.2)",
    backgroundColor: "rgba(255,247,250,0.76)",
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 78,
    alignItems: "center",
    justifyContent: "center",
  },
  unblockText: {
    color: SETTINGS_COLORS.primary,
    fontSize: 12,
    fontWeight: "700",
  },
  policyRow: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: SETTINGS_COLORS.border,
    backgroundColor: "rgba(255,255,255,0.75)",
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  policyIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(244,95,122,0.12)",
  },
  policyTextWrap: {
    flex: 1,
  },
  policyTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  policyHint: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  disabled: {
    opacity: 0.7,
  },
  pressed: {
    transform: [{ scale: 0.985 }],
  },
});
