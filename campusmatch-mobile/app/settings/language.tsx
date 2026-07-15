import React, { useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { SettingsScreenShell, SETTINGS_COLORS } from "./_components";

type LanguageOption = {
  code: "en" | "sw" | "fr";
  label: string;
  subtitle: string;
  supported: boolean;
};

const LANGUAGE_OPTIONS: LanguageOption[] = [
  {
    code: "en",
    label: "English",
    subtitle: "Currently supported across the app",
    supported: true,
  },
  {
    code: "sw",
    label: "Swahili",
    subtitle: "Planned for a future release",
    supported: false,
  },
  {
    code: "fr",
    label: "French",
    subtitle: "Planned for a future release",
    supported: false,
  },
];

export default function LanguageScreen() {
  const [selected, setSelected] = useState<LanguageOption["code"]>("en");

  const selectedLanguage = useMemo(
    () => LANGUAGE_OPTIONS.find((language) => language.code === selected) ?? LANGUAGE_OPTIONS[0],
    [selected]
  );

  const handlePressLanguage = (language: LanguageOption) => {
    if (!language.supported) {
      Alert.alert(
        "Coming soon",
        `${language.label} is not available yet. English is currently the supported app language.`
      );
      return;
    }

    setSelected(language.code);
  };

  return (
    <SettingsScreenShell title="App Language">
      <LinearGradient
        colors={["rgba(124,94,219,0.14)", "rgba(244,95,122,0.1)", "rgba(255,255,255,0.84)"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <View style={styles.heroBadge}>
          <MaterialIcons name="language" size={14} color={SETTINGS_COLORS.primary} />
          <Text style={styles.heroBadgeText}>Language support</Text>
        </View>
        <Text style={styles.heroTitle}>English is currently the supported app language.</Text>
        <Text style={styles.heroHint}>
          We are keeping language settings honest for now, while making room for
          more languages in a future release.
        </Text>
      </LinearGradient>

      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Available now</Text>
        <Text style={styles.sectionHint}>
          Choose from the languages that are fully supported today.
        </Text>

        <View style={styles.optionsList}>
          {LANGUAGE_OPTIONS.map((language) => {
            const isSelected = selected === language.code;

            return (
              <Pressable
                key={language.code}
                onPress={() => handlePressLanguage(language)}
                style={({ pressed }) => [
                  styles.optionRow,
                  isSelected ? styles.optionRowActive : null,
                  !language.supported ? styles.optionRowDisabled : null,
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.optionIconWrap,
                    isSelected ? styles.optionIconWrapActive : null,
                    !language.supported ? styles.optionIconWrapDisabled : null,
                  ]}
                >
                  <MaterialIcons
                    name={language.supported ? "translate" : "schedule"}
                    size={18}
                    color={
                      isSelected
                        ? "#FFFFFF"
                        : language.supported
                          ? SETTINGS_COLORS.primary
                          : "rgba(117,106,129,0.78)"
                    }
                  />
                </View>

                <View style={styles.optionCopy}>
                  <View style={styles.optionLabelRow}>
                    <Text
                      style={[
                        styles.optionLabel,
                        !language.supported ? styles.optionLabelDisabled : null,
                      ]}
                    >
                      {language.label}
                    </Text>
                    {!language.supported ? (
                      <View style={styles.comingSoonPill}>
                        <Text style={styles.comingSoonText}>Coming soon</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.optionSubtitle,
                      !language.supported ? styles.optionSubtitleDisabled : null,
                    ]}
                  >
                    {language.subtitle}
                  </Text>
                </View>

                {isSelected ? (
                  <MaterialIcons name="check-circle" size={20} color="#7B4FC0" />
                ) : (
                  <MaterialIcons
                    name="chevron-right"
                    size={20}
                    color={
                      language.supported
                        ? SETTINGS_COLORS.lightText
                        : "rgba(117,106,129,0.6)"
                    }
                  />
                )}
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.noteCard}>
        <Text style={styles.noteTitle}>Current app language</Text>
        <Text style={styles.noteText}>
          {selectedLanguage.label} is active. More languages are coming soon, but
          they are not selectable until their translations are fully implemented.
        </Text>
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
    borderColor: "rgba(244,95,122,0.16)",
    backgroundColor: "rgba(255,255,255,0.66)",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  heroBadgeText: {
    color: SETTINGS_COLORS.primary,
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
  optionsList: {
    gap: 10,
  },
  optionRow: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.68)",
    backgroundColor: "rgba(255,255,255,0.74)",
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  optionRowActive: {
    borderColor: "rgba(123,79,192,0.22)",
    backgroundColor: "rgba(255,248,255,0.88)",
  },
  optionRowDisabled: {
    backgroundColor: "rgba(255,255,255,0.54)",
    borderColor: "rgba(255,255,255,0.54)",
  },
  optionIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(244,95,122,0.12)",
  },
  optionIconWrapActive: {
    backgroundColor: "#7B4FC0",
  },
  optionIconWrapDisabled: {
    backgroundColor: "rgba(117,106,129,0.1)",
  },
  optionCopy: {
    flex: 1,
  },
  optionLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  optionLabel: {
    color: SETTINGS_COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  optionLabelDisabled: {
    color: "rgba(45,26,54,0.72)",
  },
  optionSubtitle: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 11.8,
    lineHeight: 17,
    marginTop: 2,
  },
  optionSubtitleDisabled: {
    color: "rgba(117,106,129,0.82)",
  },
  comingSoonPill: {
    borderRadius: 999,
    backgroundColor: "rgba(117,106,129,0.12)",
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  comingSoonText: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  noteCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.66)",
    backgroundColor: "rgba(255,255,255,0.6)",
    padding: 14,
    gap: 6,
  },
  noteTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 13.5,
    fontWeight: "700",
  },
  noteText: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 12,
    lineHeight: 18,
  },
  pressed: {
    transform: [{ scale: 0.985 }],
  },
});
