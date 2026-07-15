import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

interface StickerPickerProps {
  onPick: (emoji: string) => void;
}

const STICKERS = ["🔥", "✨", "💖", "🎉", "😍", "😎", "🌙", "⚡", "🦋", "🌈", "🫶", "💯", "📚", "🎧", "☕"];

export function StickerPicker({ onPick }: StickerPickerProps) {
  return (
    <View style={styles.container}>
      <ScrollView horizontal contentContainerStyle={styles.row} showsHorizontalScrollIndicator={false}>
        {STICKERS.map((sticker) => (
          <Pressable key={sticker} onPress={() => onPick(sticker)} style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
            <Text style={styles.emoji}>{sticker}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.16)",
    backgroundColor: "#120916",
    paddingVertical: 10,
  },
  row: {
    paddingHorizontal: 12,
    gap: 10,
  },
  item: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.09)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.96 }],
  },
  emoji: {
    fontSize: 27,
  },
});
