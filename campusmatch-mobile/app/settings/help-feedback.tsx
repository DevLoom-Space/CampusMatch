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
import { LinearGradient } from "expo-linear-gradient";
import { submitFeedback, type FeedbackCategory } from "@/src/api/feedback";
import { SettingsScreenShell, SETTINGS_COLORS, SettingsTextField } from "./_components";

type FeedbackOption = {
  value: FeedbackCategory;
  label: string;
  icon: keyof typeof MaterialIcons.glyphMap;
};

const FEEDBACK_OPTIONS: FeedbackOption[] = [
  { value: "bug", label: "Bug", icon: "bug-report" },
  { value: "feature_request", label: "Feature request", icon: "auto-awesome" },
  { value: "ui_issue", label: "UI issue", icon: "palette" },
  { value: "other", label: "Other", icon: "chat-bubble-outline" },
];

const FEEDBACK_COLORS = {
  accent: "#7C5EDB",
  accentDeep: "#6450B8",
  accentSoft: "rgba(124,94,219,0.12)",
  accentSoftStrong: "rgba(124,94,219,0.18)",
  accentBorder: "rgba(124,94,219,0.24)",
  accentGlow: "rgba(124,94,219,0.16)",
  chipIdleText: "#5E5574",
  chipIdleBorder: "rgba(196,188,220,0.76)",
  chipIdleBackground: "rgba(255,255,255,0.78)",
  ctaMutedStart: "rgba(174,167,197,0.95)",
  ctaMutedEnd: "rgba(195,189,214,0.95)",
};

export default function HelpFeedbackScreen() {
  const [category, setCategory] = useState<FeedbackCategory>("bug");
  const [feedback, setFeedback] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const selectedOption = useMemo(
    () => FEEDBACK_OPTIONS.find((option) => option.value === category) ?? FEEDBACK_OPTIONS[0],
    [category]
  );
  const canSubmit = feedback.trim().length >= 8 && !submitting;

  const sendFeedbackNow = async () => {
    try {
      setSubmitting(true);
      const response = await submitFeedback({
        category,
        message: feedback.trim(),
        source: "settings_help_feedback",
      });
      setFeedback("");
      setSuccessMessage(response.message || "Thanks! Your feedback has been sent.");
    } catch (error: any) {
      const detail =
        error?.response?.data?.message?.[0] ||
        error?.response?.data?.detail ||
        "We could not send your feedback right now. Please try again.";
      Alert.alert("Send failed", detail);
    } finally {
      setSubmitting(false);
    }
  };

  const onPressSend = () => {
    if (!feedback.trim()) {
      Alert.alert("Empty feedback", "Tell us a bit more before sending.");
      return;
    }
    if (feedback.trim().length < 8) {
      Alert.alert(
        "Add a little more detail",
        "A few extra words will help us understand the issue or idea."
      );
      return;
    }
    void sendFeedbackNow();
  };

  return (
    <SettingsScreenShell title="Help & Feedback">
      <LinearGradient
        colors={["rgba(124,94,219,0.16)", "rgba(182,163,235,0.12)", "rgba(255,255,255,0.86)"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <View style={styles.heroBadge}>
          <MaterialIcons name="support-agent" size={14} color={FEEDBACK_COLORS.accent} />
          <Text style={styles.heroBadgeText}>Support channel</Text>
        </View>
        <Text style={styles.heroTitle}>Need help?</Text>
        <Text style={styles.heroHint}>
          Tell us what is not working, what feels off, or what you would love to
          see improved.
        </Text>
      </LinearGradient>

      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Choose a category</Text>
        <Text style={styles.sectionHint}>
          Pick the option that best fits your feedback so we can route it faster.
        </Text>

        <View style={styles.chipsWrap}>
          {FEEDBACK_OPTIONS.map((option) => {
            const isSelected = category === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => {
                  setCategory(option.value);
                  setSuccessMessage(null);
                }}
                style={({ pressed }) => [
                  styles.chip,
                  isSelected ? styles.chipActive : null,
                  pressed && styles.pressed,
                ]}
              >
                <MaterialIcons
                  name={option.icon}
                  size={15}
                  color={isSelected ? FEEDBACK_COLORS.accentDeep : FEEDBACK_COLORS.chipIdleText}
                />
                <Text
                  style={[
                    styles.chipText,
                    isSelected ? styles.chipTextActive : null,
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Your message</Text>
        <Text style={styles.sectionHint}>
          Describe the issue or suggestion clearly and we will review it.
        </Text>

        <SettingsTextField
          value={feedback}
          onChangeText={(value) => {
            setFeedback(value);
            if (successMessage) {
              setSuccessMessage(null);
            }
          }}
          placeholder="Describe your issue or suggestion..."
          placeholderTextColor={SETTINGS_COLORS.lightText}
          multiline
          textAlignVertical="top"
          autoCorrect
          autoComplete="off"
          importantForAutofill="no"
          keyboardType="default"
          returnKeyType="default"
          blurOnSubmit={false}
          hint="Clear details help us reproduce bugs and review ideas faster."
        />

        <View style={styles.metaRow}>
          <View style={styles.metaPill}>
            <MaterialIcons name={selectedOption.icon} size={14} color={FEEDBACK_COLORS.accentDeep} />
            <Text style={styles.metaText}>{selectedOption.label}</Text>
          </View>
          <Text style={styles.charHint}>{feedback.trim().length} characters</Text>
        </View>

        {successMessage ? (
          <View style={styles.successCard}>
            <MaterialIcons name="check-circle" size={18} color="#6D4FDB" />
            <Text style={styles.successText}>{successMessage}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.supportCard}>
        <Text style={styles.supportTitle}>What happens next</Text>
        <Text style={styles.supportText}>
          We log your message with its category so the right issue reaches the
          right queue. Short, clear details help us act faster.
        </Text>

        <Pressable
          style={({ pressed }) => [
            styles.sendButton,
            !canSubmit ? styles.sendButtonDisabled : null,
            pressed && canSubmit ? styles.pressed : null,
          ]}
          onPress={onPressSend}
          disabled={!canSubmit}
        >
          <LinearGradient
            colors={
              canSubmit
                ? ["#7C5EDB", "#A06DE0", "#E19BC0"]
                : [FEEDBACK_COLORS.ctaMutedStart, FEEDBACK_COLORS.ctaMutedEnd]
            }
            start={{ x: 0, y: 0.2 }}
            end={{ x: 1, y: 1 }}
            style={styles.sendButtonGradient}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <MaterialIcons name="send" size={17} color="#FFFFFF" />
                <Text style={styles.sendButtonText}>Send feedback</Text>
              </>
            )}
          </LinearGradient>
        </Pressable>
      </View>
    </SettingsScreenShell>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    paddingHorizontal: 16,
    paddingVertical: 16,
    gap: 8,
    shadowColor: "rgba(61, 39, 92, 0.12)",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 5,
  },
  heroBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: FEEDBACK_COLORS.accentBorder,
    backgroundColor: "rgba(255,255,255,0.72)",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  heroBadgeText: {
    color: FEEDBACK_COLORS.accent,
    fontSize: 11.5,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  heroTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 21,
    fontWeight: "800",
    lineHeight: 27,
  },
  heroHint: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 12.5,
    lineHeight: 19,
  },
  sectionCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.66)",
    backgroundColor: "rgba(255,255,255,0.64)",
    padding: 14,
    gap: 10,
    shadowColor: "rgba(30, 19, 42, 0.1)",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.26,
    shadowRadius: 12,
    elevation: 4,
  },
  sectionTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 15,
    fontWeight: "800",
  },
  sectionHint: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 11.8,
    lineHeight: 17,
    marginTop: -2,
  },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderColor: FEEDBACK_COLORS.chipIdleBorder,
    borderRadius: 999,
    backgroundColor: FEEDBACK_COLORS.chipIdleBackground,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  chipActive: {
    backgroundColor: FEEDBACK_COLORS.accentSoft,
    borderColor: FEEDBACK_COLORS.accentBorder,
    shadowColor: FEEDBACK_COLORS.accentGlow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 10,
    elevation: 2,
  },
  chipText: {
    color: FEEDBACK_COLORS.chipIdleText,
    fontSize: 12.5,
    fontWeight: "700",
  },
  chipTextActive: {
    color: FEEDBACK_COLORS.accentDeep,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  metaPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    backgroundColor: FEEDBACK_COLORS.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  metaText: {
    color: FEEDBACK_COLORS.accentDeep,
    fontSize: 11.5,
    fontWeight: "700",
  },
  charHint: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 11.5,
  },
  successCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(124,94,219,0.16)",
    backgroundColor: "rgba(248,243,255,0.82)",
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  successText: {
    flex: 1,
    color: "#5C4A73",
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: "600",
  },
  supportCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.66)",
    backgroundColor: "rgba(255,255,255,0.64)",
    padding: 14,
    gap: 10,
    shadowColor: "rgba(30, 19, 42, 0.1)",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.26,
    shadowRadius: 12,
    elevation: 4,
  },
  supportTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 14.5,
    fontWeight: "800",
  },
  supportText: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 11.8,
    lineHeight: 17,
  },
  sendButton: {
    marginTop: 2,
    borderRadius: 16,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "rgba(124,94,219,0.32)",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.38,
    shadowRadius: 12,
    elevation: 5,
  },
  sendButtonDisabled: {
    shadowOpacity: 0.08,
    elevation: 1,
  },
  sendButtonGradient: {
    width: "100%",
    paddingVertical: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  sendButtonText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 14,
  },
  pressed: {
    transform: [{ scale: 0.985 }],
  },
});
