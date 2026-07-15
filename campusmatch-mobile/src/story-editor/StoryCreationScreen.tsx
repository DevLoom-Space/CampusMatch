import React, { useState } from "react";
import { Alert, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { MaterialIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { GlassCard } from "@/components/ui/glass-card";
import { THEME_BG } from "@/constants/palette";

const COLORS = {
  text: "#2D1A36",
  lightText: "#6E5E79",
};

export function StoryCreationScreen() {
  const [imageUri, setImageUri] = useState<string | null>(null);

  const pickImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission needed", "Allow photo access to create stories.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 1,
      allowsEditing: false,
    });

    if (!result.canceled && result.assets?.length) {
      const pickedUri = result.assets[0].uri;
      setImageUri(pickedUri);
      router.push({ pathname: "/stories/editor", params: { mediaUri: pickedUri } });
    }
  };

  const continueToEditor = () => {
    if (!imageUri) {
      Alert.alert("Missing photo", "Pick a photo first.");
      return;
    }

    router.push({ pathname: "/stories/editor", params: { mediaUri: imageUri } });
  };

  return (
    <AuroraBackground variant="romantic">
      <View style={styles.container}>
        <Text style={styles.title}>Create Story</Text>
        <Text style={styles.subtitle}>Pick a photo, then style it with CampusMatch filters, text, music, and stickers.</Text>

        <GlassCard style={styles.card} intensity={42}>
          <Pressable style={({ pressed }) => [styles.previewWrap, pressed && styles.pressed]} onPress={pickImage}>
            {imageUri ? (
              <Image source={{ uri: imageUri }} style={styles.preview} />
            ) : (
              <View style={styles.placeholder}>
                <MaterialIcons name="add-photo-alternate" size={38} color={COLORS.lightText} />
                <Text style={styles.placeholderText}>Select a photo</Text>
                <Text style={styles.placeholderHint}>Your editor opens next with richer filters and crop tools.</Text>
              </View>
            )}
          </Pressable>

          <Pressable style={({ pressed }) => [styles.primaryOuter, pressed && styles.pressed]} onPress={continueToEditor}>
            <LinearGradient
              colors={["#FF7BA5", "#DE5CBA", "#8F86FF"]}
              start={{ x: 0, y: 0.2 }}
              end={{ x: 1, y: 1 }}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryText}>Open Editor</Text>
            </LinearGradient>
          </Pressable>
        </GlassCard>
      </View>
    </AuroraBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 20,
    backgroundColor: THEME_BG,
  },
  title: {
    fontSize: 30,
    fontWeight: "800",
    color: COLORS.text,
    marginBottom: 6,
  },
  subtitle: {
    color: COLORS.lightText,
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 16,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    backgroundColor: "rgba(255,255,255,0.5)",
  },
  previewWrap: {
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.82)",
    marginBottom: 12,
  },
  preview: {
    width: "100%",
    aspectRatio: 9 / 16,
  },
  placeholder: {
    width: "100%",
    aspectRatio: 9 / 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.42)",
    gap: 6,
    paddingHorizontal: 24,
  },
  placeholderText: {
    color: COLORS.lightText,
    fontWeight: "600",
  },
  placeholderHint: {
    color: COLORS.lightText,
    textAlign: "center",
    fontSize: 12,
    lineHeight: 18,
  },
  primaryOuter: {
    borderRadius: 12,
    overflow: "hidden",
  },
  primaryButton: {
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  pressed: {
    transform: [{ scale: 0.985 }],
  },
});
