import React from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SolidSurface } from "@/components/ui/solid-surface";
import { MaterialIcons } from "@expo/vector-icons";

export type EditingMode =
  | "none"
  | "filter"
  | "adjust"
  | "text"
  | "sticker"
  | "draw"
  | "music"
  | "effects"
  | "crop";

interface EditingToolbarProps {
  mode: EditingMode;
  onModeChange: (mode: EditingMode) => void;
}

const ACTIONS: { mode: EditingMode; icon: keyof typeof MaterialIcons.glyphMap; label: string }[] = [
  { mode: "filter", icon: "filter-vintage", label: "Filter" },
  { mode: "adjust", icon: "tune", label: "Adjust" },
  { mode: "text", icon: "text-fields", label: "Text" },
  { mode: "sticker", icon: "sentiment-satisfied", label: "Sticker" },
  { mode: "draw", icon: "edit", label: "Draw" },
  { mode: "music", icon: "graphic-eq", label: "Music" },
  { mode: "effects", icon: "auto-awesome", label: "Effects" },
  { mode: "crop", icon: "crop", label: "Crop" },
];

function ToolButtons({ mode, onModeChange }: EditingToolbarProps) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {ACTIONS.map((action) => {
        const active = mode === action.mode;
        return (
          <Pressable
            key={action.mode}
            onPress={() => onModeChange(active ? "none" : action.mode)}
            style={({ pressed }) => [
              styles.action,
              active && styles.actionActive,
              pressed && styles.actionPressed,
            ]}
          >
            <MaterialIcons name={action.icon} size={20} color={active ? "#FFE4F3" : "#B8ABCC"} />
            <Text style={[styles.label, active && styles.labelActive]}>{action.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function EditingToolbar({ mode, onModeChange }: EditingToolbarProps) {
  if (Platform.OS === "android") {
    return (
      <View style={styles.toolbarWrap}>
        <View style={[styles.toolbar, styles.toolbarAndroid]}>
          <ToolButtons mode={mode} onModeChange={onModeChange} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.toolbarWrap}>
      <SolidSurface intensity={46} tint="dark" style={styles.toolbar}>
        <ToolButtons mode={mode} onModeChange={onModeChange} />
      </SolidSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  toolbarWrap: {
    paddingHorizontal: 10,
    paddingBottom: 10,
    paddingTop: 6,
    backgroundColor: "rgba(5,2,10,0.9)",
  },
  toolbar: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.13)",
    overflow: "hidden",
    backgroundColor: "rgba(18,9,29,0.8)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 6,
  },
  toolbarAndroid: {
    backgroundColor: "rgba(12,6,22,0.97)",
  },
  row: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  action: {
    minWidth: 70,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    paddingVertical: 9,
    paddingHorizontal: 8,
    backgroundColor: "rgba(255,255,255,0.05)",
    gap: 4,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.09)",
  },
  actionActive: {
    backgroundColor: "rgba(255,77,141,0.22)",
    borderWidth: 1.5,
    borderColor: "rgba(255,160,205,0.62)",
    shadowColor: "#FF4D8D",
    shadowOpacity: 0.58,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  actionPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.91 }],
  },
  label: {
    color: "#B8AACC",
    fontSize: 11,
    fontWeight: "800",
  },
  labelActive: {
    color: "#FFE9F4",
  },
});
