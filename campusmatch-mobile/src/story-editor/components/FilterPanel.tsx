import React from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import type { EditorFilter } from "../types";
import { FILTER_PRESETS } from "../filter-presets";

interface FilterPanelProps {
  value: EditorFilter;
  previewUri?: string;
  onChange: (filter: EditorFilter) => void;
}

export function FilterPanel({ value, previewUri, onChange }: FilterPanelProps) {
  return (
    <View style={styles.wrapper}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>Mood Filters</Text>
        <Text style={styles.headerTitle}>Pick a story vibe</Text>
        <Text style={styles.headerSubtitle}>Each look updates your status instantly while keeping the CampusMatch glow.</Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {FILTER_PRESETS.map((filter) => {
          const selected = value === filter.key;
          return (
            <Pressable
              key={filter.key}
              onPress={() => onChange(filter.key)}
              style={({ pressed }) => [
                styles.item,
                selected && styles.itemSelected,
                pressed && styles.itemPressed,
              ]}
            >
              <View style={styles.previewFrame}>
                {previewUri ? (
                  <Image source={{ uri: previewUri }} style={styles.previewImage} />
                ) : (
                  <LinearGradient
                    colors={["rgba(255,255,255,0.22)", "rgba(255,255,255,0.08)", "rgba(255,255,255,0.16)"]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.previewImage}
                  />
                )}

                <LinearGradient
                  colors={filter.previewGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFillObject}
                />

                {filter.overlayColor ? (
                  <View
                    style={[
                      StyleSheet.absoluteFillObject,
                      {
                        backgroundColor: filter.overlayColor,
                        opacity: filter.overlayOpacity,
                      },
                    ]}
                  />
                ) : null}

                <LinearGradient
                  colors={["rgba(255,255,255,0.16)", "rgba(255,255,255,0.02)", "rgba(21,11,31,0.38)"]}
                  start={{ x: 0.1, y: 0 }}
                  end={{ x: 0.9, y: 1 }}
                  style={styles.previewSheen}
                />

                <View style={[styles.previewBadge, selected && styles.previewBadgeSelected]}>
                  <MaterialIcons
                    name={filter.icon}
                    size={16}
                    color={selected ? "#FFF7FB" : "#FCECF6"}
                  />
                </View>

                {selected ? (
                  <View style={styles.selectedPill}>
                    <MaterialIcons name="check" size={12} color="#FFF8FB" />
                    <Text style={styles.selectedPillText}>Selected</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.meta}>
                <Text style={[styles.itemText, selected && styles.itemTextSelected]}>{filter.label}</Text>
                <Text style={[styles.itemSubtitle, selected && styles.itemSubtitleSelected]}>{filter.subtitle}</Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(20,10,30,0.96)",
    paddingTop: 10,
    paddingBottom: 12,
    gap: 12,
  },
  header: {
    paddingHorizontal: 14,
    gap: 3,
  },
  eyebrow: {
    color: "#FF9DBB",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  headerTitle: {
    color: "#FFF1F7",
    fontSize: 17,
    fontWeight: "800",
  },
  headerSubtitle: {
    color: "#CCBDD7",
    fontSize: 12,
    lineHeight: 18,
  },
  row: {
    paddingHorizontal: 14,
    gap: 12,
    paddingRight: 26,
  },
  item: {
    width: 148,
    borderRadius: 24,
    padding: 10,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    shadowColor: "#000000",
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
    gap: 10,
  },
  itemSelected: {
    backgroundColor: "rgba(255,239,246,0.12)",
    borderColor: "rgba(255,162,202,0.68)",
    shadowColor: "#FF5FAD",
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 9,
  },
  itemPressed: {
    transform: [{ scale: 0.98 }],
  },
  previewFrame: {
    aspectRatio: 3 / 4,
    borderRadius: 20,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  previewImage: {
    width: "100%",
    height: "100%",
  },
  previewSheen: {
    ...StyleSheet.absoluteFillObject,
  },
  previewBadge: {
    position: "absolute",
    top: 10,
    left: 10,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.2)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.24)",
  },
  previewBadgeSelected: {
    backgroundColor: "rgba(255,111,176,0.38)",
    borderColor: "rgba(255,214,232,0.5)",
  },
  selectedPill: {
    position: "absolute",
    left: 10,
    right: 10,
    bottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderRadius: 999,
    paddingVertical: 6,
    backgroundColor: "rgba(23,10,31,0.56)",
    borderWidth: 1,
    borderColor: "rgba(255,214,232,0.28)",
  },
  selectedPillText: {
    color: "#FFF5FA",
    fontSize: 11,
    fontWeight: "800",
  },
  meta: {
    gap: 4,
  },
  itemText: {
    color: "#F6E9FB",
    fontWeight: "800",
    fontSize: 14,
  },
  itemTextSelected: {
    color: "#FFF7FB",
  },
  itemSubtitle: {
    color: "#C9BAD4",
    fontSize: 11,
    lineHeight: 16,
  },
  itemSubtitleSelected: {
    color: "#F6E8F0",
  },
});
