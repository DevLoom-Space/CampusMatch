import React, { useMemo, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import * as Application from "expo-application";
import Constants from "expo-constants";
import { LinearGradient } from "expo-linear-gradient";
import { SettingsScreenShell, SETTINGS_COLORS } from "./_components";

type ReleaseNote = {
  version: string;
  summary: string;
  changes: string[];
};

const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: "1.0.3",
    summary: "Smoother conversations and cleaner social surfaces.",
    changes: [
      "Improved chat performance and composer responsiveness.",
      "Fixed notification and delivery issues across social flows.",
      "Added UI polish for settings, discovery, and profile screens.",
    ],
  },
  {
    version: "1.0.2",
    summary: "Better profile editing and discovery improvements.",
    changes: [
      "Added richer profile update controls and settings polish.",
      "Improved discovery feed presentation and swipe flow stability.",
    ],
  },
  {
    version: "1.0.1",
    summary: "Stability and onboarding refinements.",
    changes: [
      "Improved account onboarding reliability.",
      "Applied bug fixes across stories, feed, and notifications.",
    ],
  },
];

function getConfiguredBuild(): string | null {
  const expoVersionCode = Constants.expoConfig?.android?.versionCode;
  const expoBuildNumber = Constants.expoConfig?.ios?.buildNumber;

  if (Platform.OS === "android" && expoVersionCode != null) {
    return String(expoVersionCode);
  }

  if (Platform.OS === "ios" && expoBuildNumber) {
    return expoBuildNumber;
  }

  return null;
}

export default function AppUpdatesScreen() {
  const [notesVisible, setNotesVisible] = useState(false);

  const versionLabel = useMemo(() => {
    return (
      Application.nativeApplicationVersion ||
      Constants.expoConfig?.version ||
      "1.0.0"
    );
  }, []);

  const buildLabel = useMemo(() => {
    return Application.nativeBuildVersion || getConfiguredBuild();
  }, []);

  const releaseNotesLabel = useMemo(() => {
    if (!RELEASE_NOTES.length) {
      return "No recent updates to show";
    }
    return `Latest notes for ${RELEASE_NOTES[0]?.version}`;
  }, []);

  return (
    <>
      <SettingsScreenShell title="App Updates">
        <View style={styles.heroCard}>
          <View style={styles.statusRow}>
            <View style={styles.statusIconWrap}>
              <MaterialIcons
                name="verified"
                size={24}
                color={SETTINGS_COLORS.primary}
              />
            </View>

            <View style={styles.statusCopy}>
              <Text style={styles.title}>You are up to date</Text>
              <Text style={styles.body}>
                CampusMatch is running the latest available build for this
                environment.
              </Text>
            </View>
          </View>

          <View style={styles.versionRow}>
            <View style={styles.versionPill}>
              <Text style={styles.versionLabel}>Version</Text>
              <Text style={styles.versionValue}>{versionLabel}</Text>
            </View>

            {buildLabel ? (
              <View style={styles.versionPill}>
                <Text style={styles.versionLabel}>Build</Text>
                <Text style={styles.versionValue}>{buildLabel}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.metaRow}>
            <View style={styles.metaPill}>
              <MaterialIcons
                name="schedule"
                size={14}
                color={SETTINGS_COLORS.primary}
              />
              <Text style={styles.metaText}>Last checked: just now</Text>
            </View>
          </View>

          <Pressable
            style={({ pressed }) => [
              styles.primaryActionWrap,
              pressed && styles.pressed,
            ]}
            onPress={() => setNotesVisible(true)}
          >
            <LinearGradient
              colors={["#6B53D0", "#8663DB", "#A987F3"]}
              start={{ x: 0, y: 0.2 }}
              end={{ x: 1, y: 1 }}
              style={styles.primaryAction}
            >
              <MaterialIcons name="history" size={17} color="#FFFFFF" />
              <Text style={styles.primaryActionText}>View release notes</Text>
            </LinearGradient>
          </Pressable>

          <Text style={styles.releaseHint}>{releaseNotesLabel}</Text>
        </View>
      </SettingsScreenShell>

      <Modal
        visible={notesVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setNotesVisible(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={styles.backdrop}
            onPress={() => setNotesVisible(false)}
          />

          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalEyebrow}>Release notes</Text>
                <Text style={styles.modalTitle}>What changed recently</Text>
              </View>

              <Pressable
                onPress={() => setNotesVisible(false)}
                style={({ pressed }) => [
                  styles.closeButton,
                  pressed && styles.pressed,
                ]}
              >
                <MaterialIcons
                  name="close"
                  size={18}
                  color={SETTINGS_COLORS.text}
                />
              </Pressable>
            </View>

            {RELEASE_NOTES.length ? (
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.notesContent}
              >
                {RELEASE_NOTES.map((note, index) => (
                  <View
                    key={note.version}
                    style={[
                      styles.noteSection,
                      index !== RELEASE_NOTES.length - 1
                        ? styles.noteSectionBorder
                        : null,
                    ]}
                  >
                    <View style={styles.noteHeader}>
                      <Text style={styles.noteVersion}>Version {note.version}</Text>
                      <View style={styles.latestBadge}>
                        <Text style={styles.latestBadgeText}>
                          {index === 0 ? "Latest" : "Recent"}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.noteSummary}>{note.summary}</Text>

                    <View style={styles.noteList}>
                      {note.changes.map((change) => (
                        <View key={change} style={styles.noteItem}>
                          <View style={styles.noteBullet} />
                          <Text style={styles.noteItemText}>{change}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ))}
              </ScrollView>
            ) : (
              <View style={styles.emptyState}>
                <MaterialIcons
                  name="update-disabled"
                  size={28}
                  color={SETTINGS_COLORS.lightText}
                />
                <Text style={styles.emptyTitle}>No recent updates to show</Text>
                <Text style={styles.emptyText}>
                  New release notes will appear here after the next app update.
                </Text>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    backgroundColor: "rgba(255,255,255,0.72)",
    padding: 16,
    gap: 14,
    shadowColor: "rgba(33, 20, 44, 0.1)",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 4,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  statusIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(124,94,219,0.12)",
  },
  statusCopy: {
    flex: 1,
  },
  title: {
    color: SETTINGS_COLORS.text,
    fontSize: 19,
    fontWeight: "800",
  },
  body: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 13,
    marginTop: 4,
    lineHeight: 20,
  },
  versionRow: {
    flexDirection: "row",
    gap: 10,
  },
  versionPill: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(124,94,219,0.12)",
    backgroundColor: "rgba(255,255,255,0.82)",
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 4,
  },
  versionLabel: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  versionValue: {
    color: SETTINGS_COLORS.text,
    fontSize: 17,
    fontWeight: "800",
  },
  metaRow: {
    flexDirection: "row",
  },
  metaPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(124,94,219,0.12)",
    backgroundColor: "rgba(124,94,219,0.08)",
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  metaText: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 12,
    fontWeight: "600",
  },
  primaryActionWrap: {
    borderRadius: 16,
    overflow: "hidden",
    shadowColor: "rgba(124,94,219,0.28)",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 14,
    elevation: 4,
  },
  primaryAction: {
    minHeight: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
  },
  primaryActionText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
  releaseHint: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 12.5,
    lineHeight: 18,
  },
  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(24, 16, 32, 0.3)",
  },
  modalCard: {
    maxHeight: "76%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.74)",
    backgroundColor: "rgba(253,250,255,0.98)",
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 20,
    shadowColor: "rgba(24, 16, 32, 0.18)",
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.28,
    shadowRadius: 20,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 8,
  },
  modalEyebrow: {
    color: SETTINGS_COLORS.primary,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.55,
    textTransform: "uppercase",
  },
  modalTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 21,
    fontWeight: "800",
    marginTop: 3,
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(124,94,219,0.08)",
  },
  notesContent: {
    paddingBottom: 8,
  },
  noteSection: {
    paddingVertical: 14,
  },
  noteSectionBorder: {
    borderBottomWidth: 0.5,
    borderBottomColor: "rgba(0,0,0,0.08)",
  },
  noteHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  noteVersion: {
    color: SETTINGS_COLORS.text,
    fontSize: 16,
    fontWeight: "800",
  },
  latestBadge: {
    borderRadius: 999,
    backgroundColor: "rgba(124,94,219,0.1)",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  latestBadgeText: {
    color: SETTINGS_COLORS.primary,
    fontSize: 11.5,
    fontWeight: "700",
  },
  noteSummary: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 12.5,
    lineHeight: 19,
    marginTop: 6,
  },
  noteList: {
    marginTop: 12,
    gap: 10,
  },
  noteItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  noteBullet: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: SETTINGS_COLORS.primary,
    marginTop: 6,
  },
  noteItemText: {
    flex: 1,
    color: SETTINGS_COLORS.text,
    fontSize: 13.5,
    lineHeight: 20,
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    gap: 8,
  },
  emptyTitle: {
    color: SETTINGS_COLORS.text,
    fontSize: 16,
    fontWeight: "700",
  },
  emptyText: {
    color: SETTINGS_COLORS.lightText,
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
    maxWidth: 260,
  },
  pressed: {
    transform: [{ scale: 0.985 }],
  },
});
