import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Slider from "@react-native-community/slider";
import type { AdjustmentState } from "../types";

interface AdjustmentPanelProps {
  value: AdjustmentState;
  onChange: (patch: Partial<AdjustmentState>) => void;
}

function AdjustmentRow({
  label,
  value,
  minimumValue,
  maximumValue,
  onValueChange,
}: {
  label: string;
  value: number;
  minimumValue: number;
  maximumValue: number;
  onValueChange: (nextValue: number) => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowHeader}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>{value.toFixed(2)}</Text>
      </View>
      <Slider
        value={value}
        minimumValue={minimumValue}
        maximumValue={maximumValue}
        step={0.02}
        minimumTrackTintColor="#FF94B0"
        maximumTrackTintColor="rgba(255,255,255,0.22)"
        thumbTintColor="#FFE8F0"
        onValueChange={onValueChange}
      />
    </View>
  );
}

export function AdjustmentPanel({ value, onChange }: AdjustmentPanelProps) {
  return (
    <View style={styles.container}>
      <AdjustmentRow
        label="Brightness"
        value={value.brightness}
        minimumValue={-0.7}
        maximumValue={0.7}
        onValueChange={(nextValue) => onChange({ brightness: nextValue })}
      />
      <AdjustmentRow
        label="Contrast"
        value={value.contrast}
        minimumValue={-0.6}
        maximumValue={0.8}
        onValueChange={(nextValue) => onChange({ contrast: nextValue })}
      />
      <AdjustmentRow
        label="Saturation"
        value={value.saturation}
        minimumValue={-1}
        maximumValue={1}
        onValueChange={(nextValue) => onChange({ saturation: nextValue })}
      />
      <AdjustmentRow
        label="Vignette"
        value={value.vignette}
        minimumValue={0}
        maximumValue={0.9}
        onValueChange={(nextValue) => onChange({ vignette: nextValue })}
      />
      <AdjustmentRow
        label="Blur"
        value={value.blur}
        minimumValue={0}
        maximumValue={12}
        onValueChange={(nextValue) => onChange({ blur: nextValue })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.16)",
    backgroundColor: "#120916",
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 8,
  },
  row: {
    gap: 4,
  },
  rowHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  label: {
    color: "#EFE3F8",
    fontWeight: "700",
    fontSize: 13,
  },
  value: {
    color: "#BAA6CC",
    fontSize: 12,
  },
});
