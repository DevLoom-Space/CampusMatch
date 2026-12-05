import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  Image,
  ActivityIndicator,
  Alert,
  Animated,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { MaterialIcons } from "@expo/vector-icons";
import { VideoView, useVideoPlayer } from "expo-video";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { THEME_BG } from "@/constants/palette";
import { createPost, uploadPostMedia } from "../../src/api/posts";
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";

const COLORS = {
  text: "#1F2430",
  lightText: "#9AA3B2",
  border: "#D1D5DB",
};

function VideoPreview({ uri, style }: { uri: string; style: any }) {
  const player = useVideoPlayer(uri, (videoPlayer) => {
    videoPlayer.loop = false;
  });

  return <VideoView player={player} style={style} contentFit="cover" nativeControls />;
}

export default function CreatePostScreen() {
  const queryClient = useQueryClient();
  const entry = useRef(new Animated.Value(0)).current;
  const [caption, setCaption] = useState("");
  const [selectedMedia, setSelectedMedia] = useState<{
    uri: string;
    kind: "image" | "video";
    mimeType?: string;
    fileName?: string;
    fileSize?: number;
    duration?: number;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Animated.timing(entry, {
      toValue: 1,
      duration: 420,
      useNativeDriver: true,
    }).start();
  }, [entry]);

  const pickMedia = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission needed", "Allow photo and video access to create posts.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      quality: 0.9,
      allowsEditing: false,
    });

    if (!result.canceled && result.assets?.length) {
      const asset = result.assets[0];
      const mimeType = asset.mimeType || undefined;
      if (mimeType?.startsWith("audio/")) {
        Alert.alert(
          "Audio posts aren't supported",
          "CampusMatch posts currently support photos and videos, not standalone audio files."
        );
        return;
      }
      setSelectedMedia({
        uri: asset.uri,
        kind: asset.type === "video" ? "video" : "image",
        mimeType,
        fileName: asset.fileName || undefined,
        fileSize: asset.fileSize || undefined,
        duration: asset.duration || undefined,
      });
    }
  };

  const publish = async () => {
    if (!caption.trim() && !selectedMedia) {
      Alert.alert("Missing content", "Add a caption, a photo, or a video.");
      return;
    }

    try {
      setSaving(true);
      let photoUrls: string[] = [];
      let videoUrl: string | undefined;

      if (selectedMedia) {
        const maxBytes =
          selectedMedia.kind === "video"
            ? 100 * 1024 * 1024
            : 10 * 1024 * 1024;
        if (
          typeof selectedMedia.fileSize === "number" &&
          selectedMedia.fileSize > maxBytes
        ) {
          Alert.alert(
            "File too large",
            selectedMedia.kind === "video"
              ? "Choose a video smaller than 100 MB."
              : "Choose a photo smaller than 10 MB."
          );
          setSaving(false);
          return;
        }

        const uploaded = await uploadPostMedia({
          uri: selectedMedia.uri,
          name:
            selectedMedia.fileName ||
            `post-${Date.now()}.${selectedMedia.kind === "video" ? "mp4" : "jpg"}`,
          type:
            selectedMedia.mimeType ||
            (selectedMedia.kind === "video" ? "video/mp4" : "image/jpeg"),
        });

        if (selectedMedia.kind === "video") {
          videoUrl = uploaded.url;
        } else {
          photoUrls = [uploaded.url];
        }
      }

      const createdPost = await createPost({
        caption: caption.trim(),
        photo_urls: photoUrls,
        video_url: videoUrl,
      });

      // Invalidate Home and Profile posts queries so new post appears instantly
      void queryClient.invalidateQueries({ queryKey: ["homeFeed"] });
      void queryClient.invalidateQueries({ queryKey: ["myPosts"] });
      void queryClient.invalidateQueries({ queryKey: ["profilePosts"] });

      router.navigate({
        pathname: "/(tabs)/home",
        params: { focusPostId: String(createdPost.id) },
      } as any);
    } catch (err: any) {
      const data = err?.response?.data;
      const detail =
        (typeof data?.detail === "string" && data.detail) ||
        (typeof data?.error === "string" && data.error) ||
        (Array.isArray(data?.non_field_errors) && data.non_field_errors[0]) ||
        "Could not publish post.";
      Alert.alert("Failed", String(detail));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuroraBackground variant="romantic">
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        >
          <Text style={styles.title}>Create Post</Text>

          <Animated.View
            style={{
              opacity: entry,
              transform: [
                {
                  translateY: entry.interpolate({
                    inputRange: [0, 1],
                    outputRange: [18, 0],
                  }),
                },
              ],
            }}
          >
            <View style={styles.formBody}>
              <Pressable
                style={({ pressed }) => [styles.imagePicker, pressed && styles.pressed]}
                onPress={pickMedia}
              >
                {selectedMedia ? (
                  <>
                    {selectedMedia.kind === "video" ? (
                      <VideoPreview uri={selectedMedia.uri} style={styles.preview} />
                    ) : (
                      <Image source={{ uri: selectedMedia.uri }} style={styles.preview} />
                    )}
                    {selectedMedia.kind === "video" ? (
                      <View style={styles.videoBadge}>
                        <MaterialIcons name="videocam" size={18} color="#FFFFFF" />
                        <Text style={styles.videoBadgeText}>Video post</Text>
                      </View>
                    ) : null}
                  </>
                ) : (
                  <View style={styles.placeholder}>
                    <MaterialIcons name="add-photo-alternate" size={30} color="#6D5DF6" />
                    <Text style={styles.placeholderText}>Add photo or video</Text>
                  </View>
                )}
              </Pressable>

              <TextInput
                style={styles.input}
                multiline
                placeholder="Write a caption..."
                value={caption}
                onChangeText={setCaption}
                placeholderTextColor={COLORS.lightText}
              />

              <Pressable
                style={({ pressed }) => [styles.button, pressed && styles.pressed]}
                onPress={publish}
                disabled={saving}
              >
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Publish</Text>}
              </Pressable>
            </View>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </AuroraBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME_BG },
  content: { paddingHorizontal: 16, paddingTop: 22, paddingBottom: 32, backgroundColor: THEME_BG },
  title: {
    fontSize: 30,
    fontWeight: "800",
    color: "#1F2430",
    marginBottom: 18,
  },
  formBody: {
    gap: 18,
  },
  imagePicker: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#D1D5DB",
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#F3F4F7",
  },
  preview: { width: "100%", aspectRatio: 1 },
  videoBadge: {
    position: "absolute",
    right: 12,
    bottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(15, 23, 42, 0.82)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  videoBadgeText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 12,
  },
  placeholder: {
    width: "100%",
    aspectRatio: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#F3F4F7",
    gap: 8,
  },
  placeholderText: {
    color: "#1F2430",
    fontSize: 16,
    fontWeight: "600",
  },
  input: {
    minHeight: 128,
    borderWidth: 0,
    backgroundColor: "#F3F4F7",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: COLORS.text,
    fontSize: 15,
    lineHeight: 22,
    textAlignVertical: "top",
  },
  button: {
    backgroundColor: "#5B6EF5",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#5B6EF5",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 3,
  },
  buttonText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  pressed: {
    transform: [{ scale: 0.988 }],
    opacity: 0.96,
  },
});
