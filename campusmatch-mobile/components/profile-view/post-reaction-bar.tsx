import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import {
  PostReactionCount,
  PostReactionType,
} from "@/src/api/posts";

const REACTION_META: Record<
  PostReactionType,
  { emoji: string; label: string; colors: [string, string] }
> = {
  love: { emoji: "❤️", label: "Love", colors: ["#FF9ABA", "#F45F7A"] },
  fire: { emoji: "🔥", label: "Fire", colors: ["#FFB36B", "#FF7A59"] },
  laugh: { emoji: "😂", label: "Laugh", colors: ["#FFD86B", "#FFB347"] },
  wow: { emoji: "😮", label: "Wow", colors: ["#9FB4FF", "#7F86FF"] },
};

type PostReactionBarProps = {
  reactionCounts: PostReactionCount[];
  myReaction: PostReactionType | null;
  commentsCount: number;
  trayVisible: boolean;
  pending?: boolean;
  onPrimaryPress: () => void;
  onLongPressReaction: () => void;
  onSelectReaction: (reaction: PostReactionType) => void;
  onCommentPress: () => void;
};

export function PostReactionBar({
  reactionCounts,
  myReaction,
  commentsCount,
  trayVisible,
  pending = false,
  onPrimaryPress,
  onLongPressReaction,
  onSelectReaction,
  onCommentPress,
}: PostReactionBarProps) {
  const totalReactions = reactionCounts.reduce(
    (sum, reaction) => sum + reaction.count,
    0
  );
  const activeReactionMeta = myReaction ? REACTION_META[myReaction] : null;
  const visibleReactions = reactionCounts
    .filter((reaction) => reaction.count > 0)
    .slice(0, 4);

  return (
    <View style={styles.root}>
      <View style={styles.actionsRow}>
        <View style={styles.reactionButtonWrap}>
          {trayVisible ? (
            <View style={styles.reactionTray}>
              {(
                Object.keys(REACTION_META) as PostReactionType[]
              ).map((reaction) => {
                const meta = REACTION_META[reaction];
                const selected = myReaction === reaction;
                return (
                  <Pressable
                    key={reaction}
                    style={({ pressed }) => [
                      styles.reactionOption,
                      selected && styles.reactionOptionActive,
                      pressed && styles.reactionOptionPressed,
                    ]}
                    onPress={() => onSelectReaction(reaction)}
                    disabled={pending}
                  >
                    <LinearGradient
                      colors={
                        selected
                          ? meta.colors
                          : ["rgba(255,255,255,0.95)", "rgba(249,240,255,0.92)"]
                      }
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.reactionOptionGradient}
                    >
                      <Text style={styles.reactionOptionEmoji}>{meta.emoji}</Text>
                    </LinearGradient>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <Pressable
            style={({ pressed }) => [
              styles.actionButton,
              activeReactionMeta && styles.actionButtonActive,
              pressed && styles.actionButtonPressed,
              pending && styles.actionButtonDisabled,
            ]}
            onPress={onPrimaryPress}
            onLongPress={onLongPressReaction}
            delayLongPress={160}
            disabled={pending}
          >
            {activeReactionMeta ? (
              <Text style={styles.activeReactionEmoji}>
                {activeReactionMeta.emoji}
              </Text>
            ) : (
              <MaterialIcons
                name="favorite-border"
                size={20}
                color="#5B466B"
              />
            )}
            <Text
              style={[
                styles.actionLabel,
                activeReactionMeta && styles.actionLabelActive,
              ]}
            >
              {activeReactionMeta?.label || "React"}
            </Text>
          </Pressable>
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.actionButton,
            pressed && styles.actionButtonPressed,
          ]}
          onPress={onCommentPress}
        >
          <MaterialIcons
            name="chat-bubble-outline"
            size={20}
            color="#5B466B"
          />
          <Text style={styles.actionLabel}>Comment</Text>
        </Pressable>
      </View>

      <View style={styles.summaryRow}>
        <View style={styles.summaryLeft}>
          {visibleReactions.length > 0 ? (
            <View style={styles.reactionStack}>
              {visibleReactions.map((reaction, index) => (
                <View
                  key={`${reaction.reaction}-${index}`}
                  style={[
                    styles.reactionStackBubble,
                    { marginLeft: index === 0 ? 0 : -8 },
                  ]}
                >
                  <Text style={styles.reactionStackEmoji}>
                    {REACTION_META[reaction.reaction].emoji}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          <Text style={styles.summaryText}>
            {totalReactions > 0
              ? `${totalReactions} ${
                  totalReactions === 1 ? "reaction" : "reactions"
                }`
              : "Be the first to react"}
          </Text>
        </View>

        <Text style={styles.summaryText}>
          {commentsCount} {commentsCount === 1 ? "comment" : "comments"}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 12,
    zIndex: 4,
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  reactionButtonWrap: {
    position: "relative",
  },
  actionButton: {
    minHeight: 42,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(223,204,235,0.92)",
    backgroundColor: "rgba(255,255,255,0.72)",
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  actionButtonActive: {
    borderColor: "rgba(244,95,122,0.28)",
    backgroundColor: "rgba(255,241,247,0.94)",
  },
  actionButtonPressed: {
    transform: [{ scale: 0.98 }],
  },
  actionButtonDisabled: {
    opacity: 0.78,
  },
  activeReactionEmoji: {
    fontSize: 17,
  },
  actionLabel: {
    color: "#5B466B",
    fontSize: 13,
    fontWeight: "700",
  },
  actionLabelActive: {
    color: "#E2548B",
  },
  reactionTray: {
    position: "absolute",
    bottom: 50,
    left: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.88)",
    backgroundColor: "rgba(255,249,252,0.98)",
    shadowColor: "#CE8AB5",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 8,
    zIndex: 10,
  },
  reactionOption: {
    width: 42,
    height: 42,
    borderRadius: 21,
    overflow: "hidden",
  },
  reactionOptionActive: {
    transform: [{ scale: 1.04 }],
  },
  reactionOptionPressed: {
    transform: [{ scale: 0.95 }],
  },
  reactionOptionGradient: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.88)",
    borderRadius: 21,
  },
  reactionOptionEmoji: {
    fontSize: 20,
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  summaryLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  reactionStack: {
    flexDirection: "row",
    alignItems: "center",
  },
  reactionStackBubble: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
    backgroundColor: "rgba(255,255,255,0.94)",
  },
  reactionStackEmoji: {
    fontSize: 12,
  },
  summaryText: {
    color: "#7A6787",
    fontSize: 12,
    fontWeight: "700",
  },
});
