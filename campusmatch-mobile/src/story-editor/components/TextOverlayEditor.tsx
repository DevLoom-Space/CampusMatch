import React, { useCallback } from "react";
import { MaterialIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { TextOverlay } from "../types";

interface TextOverlayEditorProps {
  selectedOverlay: TextOverlay | null;
  draft: string;
  onDraftChange: (value: string) => void;
  onCreate: (text: string, color: string) => void;
  onUpdate: (id: string, patch: Partial<TextOverlay>) => void;
  onDelete: (id: string) => void;
}

const COLORS = ["#FFFFFF", "#FFD7E6", "#CFF8FF", "#FFE08C", "#A6FFCC", "#FF9B9B"];
const FONT_PRESETS: { key: "modern" | "classic" | "mono"; label: string }[] = [
  { key: "modern", label: "Modern" },
  { key: "classic", label: "Classic" },
  { key: "mono", label: "Mono" },
];
const ALIGNMENTS: { key: "left" | "center" | "right"; icon: keyof typeof MaterialIcons.glyphMap }[] = [
  { key: "left", icon: "format-align-left" },
  { key: "center", icon: "format-align-center" },
  { key: "right", icon: "format-align-right" },
];

export function TextOverlayEditor({
  selectedOverlay,
  draft,
  onDraftChange,
  onCreate,
  onUpdate,
  onDelete,
}: TextOverlayEditorProps) {
  const overlayId = selectedOverlay?.id ?? null;
  // When editing an existing overlay, push every keystroke live to the canvas so
  // the user gets a real-time preview.
  // Two-level guard against RN's controlled-TextInput mount behaviour:
  //   - When a key-based remount happens, React Native fires onChangeText("")
  //     during the native text sync phase BEFORE any user interaction.
  //   - If overlayId is already set we are in edit mode; an empty string at this
  //     point is never intentional user input — skip the whole handler so neither
  //     onDraftChange nor onUpdate wipe the committed text in the parent.
  //   - When overlayId is null (creating a new overlay from scratch) we let the
  //     empty string through normally so the placeholder text logic works.
  const handleChangeText = useCallback(
    (text: string) => {
      if (overlayId && !text) return;
      onDraftChange(text);
      if (overlayId && text) {
        onUpdate(overlayId, { text });
      }
    },
    [onDraftChange, overlayId, onUpdate],
  );

  const handleAdd = useCallback(() => {
    const value = draft.trim();
    if (!value) return;
    onCreate(value, "#FFFFFF");
    onDraftChange(value);
    // After onCreate the parent sets selectedTextId → key changes → component
    // remounts in "edit" mode with the newly created overlay. No draft reset needed here.
  }, [draft, onCreate, onDraftChange]);

  const handleUpdate = useCallback(() => {
    const value = draft.trim();
    if (!value || !overlayId) return;
    onUpdate(overlayId, { text: value });
  }, [draft, overlayId, onUpdate]);

  return (
    <View style={styles.container}>
      <TextInput
        value={draft}
        onChangeText={handleChangeText}
        placeholder={overlayId ? "Edit text" : "Add text overlay"}
        placeholderTextColor="#8A7A96"
        style={styles.input}
      />

      <View style={styles.row}>
        {!overlayId ? (
          <Pressable onPress={handleAdd} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
            <Text style={styles.actionLabel}>Add</Text>
          </Pressable>
        ) : (
          <Pressable onPress={handleUpdate} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
            <Text style={styles.actionLabel}>Update</Text>
          </Pressable>
        )}

        {overlayId ? (
          <Pressable
            onPress={() => onDelete(overlayId)}
            style={({ pressed }) => [styles.action, styles.danger, pressed && styles.pressed]}
          >
            <Text style={styles.actionLabel}>Delete</Text>
          </Pressable>
        ) : null}
      </View>

      {overlayId ? (
        <View style={styles.controlsRow}>
          {FONT_PRESETS.map((preset) => {
            const active = (selectedOverlay?.fontPreset ?? "modern") === preset.key;
            return (
              <Pressable
                key={preset.key}
                onPress={() => onUpdate(overlayId, { fontPreset: preset.key })}
                style={({ pressed }) => [styles.controlPill, active && styles.controlPillActive, pressed && styles.pressed]}
              >
                <Text style={[styles.controlLabel, active && styles.controlLabelActive]}>{preset.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {overlayId ? (
        <View style={styles.controlsRow}>
          <Pressable
            onPress={() => onUpdate(overlayId, { bold: !selectedOverlay?.bold })}
            style={({ pressed }) => [styles.controlPill, selectedOverlay?.bold && styles.controlPillActive, pressed && styles.pressed]}
          >
            <Text style={[styles.controlLabel, selectedOverlay?.bold && styles.controlLabelActive]}>Bold</Text>
          </Pressable>
          <Pressable
            onPress={() => onUpdate(overlayId, { backgroundEnabled: !selectedOverlay?.backgroundEnabled })}
            style={({ pressed }) => [
              styles.controlPill,
              selectedOverlay?.backgroundEnabled && styles.controlPillActive,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.controlLabel, selectedOverlay?.backgroundEnabled && styles.controlLabelActive]}>Highlight</Text>
          </Pressable>
          <View style={styles.alignRow}>
            {ALIGNMENTS.map((item) => {
              const active = (selectedOverlay?.align ?? "center") === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => onUpdate(overlayId, { align: item.key })}
                  style={({ pressed }) => [styles.alignButton, active && styles.alignButtonActive, pressed && styles.pressed]}
                >
                  <MaterialIcons name={item.icon} size={16} color={active ? "#FFF3F8" : "#C7B9D1"} />
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {overlayId ? (
        <View style={styles.colorRow}>
          {COLORS.map((color) => (
            <Pressable
              key={color}
              onPress={() => onUpdate(overlayId, { color })}
              style={({ pressed }) => [
                styles.colorSwatch,
                { backgroundColor: color },
                selectedOverlay?.color === color && styles.colorSelected,
                pressed && styles.pressed,
              ]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.16)",
    backgroundColor: "#120916",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 9,
  },
  input: {
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: "#F4EAFE",
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  row: {
    flexDirection: "row",
    gap: 8,
  },
  action: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.09)",
  },
  danger: {
    backgroundColor: "rgba(255,88,120,0.22)",
  },
  actionLabel: {
    color: "#FBEFF7",
    fontWeight: "700",
  },
  colorRow: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
  },
  controlsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
  },
  controlPill: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  controlPillActive: {
    backgroundColor: "rgba(255,125,171,0.22)",
    borderColor: "rgba(255,188,215,0.46)",
  },
  controlLabel: {
    color: "#D6C8E4",
    fontWeight: "700",
    fontSize: 12,
  },
  controlLabelActive: {
    color: "#FFEFF7",
  },
  alignRow: {
    flexDirection: "row",
    gap: 6,
    marginLeft: "auto",
  },
  alignButton: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.07)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  alignButtonActive: {
    backgroundColor: "rgba(255,132,175,0.25)",
    borderColor: "rgba(255,194,219,0.5)",
  },
  colorSwatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
  },
  colorSelected: {
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  pressed: {
    opacity: 0.84,
  },
});
