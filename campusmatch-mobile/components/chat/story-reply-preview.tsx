import React from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";

type StoryContext = {
  story_id: string;
  author_id: string;
  image_url: string;
  video_url?: string | null;
  caption?: string;
  created_at: string;
  expires_at: string;
};

type StoryReplyPreviewProps = {
  story: StoryContext;
  tone?: "mine" | "theirs" | "card";
  label?: string;
};

const TONE_STYLES = {
  mine: {
    backgroundColor: "rgba(255,255,255,0.38)",
    borderColor: "rgba(255,255,255,0.22)",
    eyebrowColor: "rgba(37,58,32,0.72)",
    titleColor: "#253A20",
    captionColor: "rgba(37,58,32,0.76)",
  },
  theirs: {
    backgroundColor: "rgba(255,255,255,0.82)",
    borderColor: "rgba(129,103,158,0.12)",
    eyebrowColor: "#8B5CF6",
    titleColor: "#231820",
    captionColor: "#7E6673",
  },
  card: {
    backgroundColor: "rgba(255,255,255,0.84)",
    borderColor: "rgba(139,92,246,0.16)",
    eyebrowColor: "#8B5CF6",
    titleColor: "#231820",
    captionColor: "#7E6673",
  },
} as const;

export function StoryReplyPreview({
  story,
  tone = "card",
  label = "Status reply",
}: StoryReplyPreviewProps) {
  const palette = TONE_STYLES[tone];
  const caption = (story.caption || "").trim() || "24-hour story";

  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: palette.backgroundColor,
          borderColor: palette.borderColor,
        },
      ]}
    >
      <View style={styles.thumbWrap}>
        <Image source={{ uri: story.image_url }} style={styles.thumb} resizeMode="cover" />
        {story.video_url ? (
          <View style={styles.videoBadge}>
            <MaterialIcons name="play-arrow" size={12} color="#FFFFFF" />
          </View>
        ) : null}
      </View>
      <View style={styles.copy}>
        <Text style={[styles.eyebrow, { color: palette.eyebrowColor }]} numberOfLines={1}>
          {label}
        </Text>
        <Text style={[styles.title, { color: palette.titleColor }]} numberOfLines={1}>
          Story
        </Text>
        <Text style={[styles.caption, { color: palette.captionColor }]} numberOfLines={2}>
          {caption}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    padding: 8,
  },
  thumbWrap: {
    position: "relative",
    width: 46,
    height: 46,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "rgba(139,92,246,0.08)",
  },
  thumb: {
    width: "100%",
    height: "100%",
  },
  videoBadge: {
    position: "absolute",
    right: 4,
    bottom: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "rgba(0,0,0,0.58)",
    alignItems: "center",
    justifyContent: "center",
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  title: {
    marginTop: 1,
    fontSize: 12,
    fontWeight: "700",
  },
  caption: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 15,
  },
});
