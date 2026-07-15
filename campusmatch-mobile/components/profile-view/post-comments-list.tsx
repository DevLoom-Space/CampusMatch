import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { Comment } from "@/src/api/posts";
import { AppAvatar } from "@/components/ui/app-avatar";
import { VerifiedBadge } from "@/components/ui/verified-badge";

type PostCommentsListProps = {
  comments: Comment[];
  expanded: boolean;
  onViewAll: () => void;
  onOpenProfile: (userId: string) => void;
  formatRelativeTime: (isoDate: string) => string;
};

const INITIAL_VISIBLE_COMMENTS = 4;

export function PostCommentsList({
  comments,
  expanded,
  onViewAll,
  onOpenProfile,
  formatRelativeTime,
}: PostCommentsListProps) {
  const visibleComments = useMemo(() => {
    if (expanded) {
      return comments;
    }

    return comments.slice(-INITIAL_VISIBLE_COMMENTS);
  }, [comments, expanded]);

  if (!comments.length) {
    return (
      <View style={styles.emptyWrap}>
        <View style={styles.emptyIconBubble}>
          <MaterialIcons name="auto-awesome" size={18} color="#9A62BC" />
        </View>
        <Text style={styles.emptyTitle}>Start the conversation ✨</Text>
        <Text style={styles.emptyText}>
          Leave the first comment and get the vibe going.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {visibleComments.map((comment) => {
        return (
          <View key={comment.id} style={styles.commentRow}>
            <Pressable
              style={styles.avatarButton}
              onPress={() => onOpenProfile(String(comment.author_id))}
            >
              <AppAvatar
                uri={comment.author_photo || null}
                name={comment.author_name}
                size={34}
                imageStyle={styles.avatar}
                fallbackStyle={[styles.avatar, styles.avatarFallback]}
                initialsStyle={styles.avatarInitial}
                logKey={`profile-post-comment:${comment.id}`}
              />
            </Pressable>

            <View style={styles.commentBody}>
              <View style={styles.commentCard}>
                <Pressable
                  onPress={() => onOpenProfile(String(comment.author_id))}
                >
                  <View style={styles.authorNameRow}>
                    <Text style={styles.authorName}>{comment.author_name}</Text>
                    {comment.author_is_verified ? (
                      <VerifiedBadge variant="campus" size={12} />
                    ) : null}
                    {comment.author_is_premium ? (
                      <VerifiedBadge variant="premium" size={12} />
                    ) : null}
                  </View>
                </Pressable>
                <Text style={styles.commentText}>{comment.text}</Text>
              </View>
              <Text style={styles.commentTime}>
                {formatRelativeTime(comment.created_at)}
              </Text>
            </View>
          </View>
        );
      })}

      {!expanded && comments.length > visibleComments.length ? (
        <Pressable style={styles.viewAllButton} onPress={onViewAll}>
          <Text style={styles.viewAllText}>
            View all comments ({comments.length})
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 12,
  },
  commentRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  avatarButton: {
    paddingTop: 2,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  avatarFallback: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(226,206,240,0.92)",
  },
  avatarInitial: {
    color: "#6D4A87",
    fontSize: 14,
    fontWeight: "800",
  },
  commentBody: {
    flex: 1,
    gap: 5,
  },
  commentCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(233,218,243,0.84)",
    backgroundColor: "rgba(255,255,255,0.74)",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  authorName: {
    color: "#4A355A",
    fontSize: 13,
    fontWeight: "800",
  },
  authorNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  commentText: {
    color: "#5F4C70",
    fontSize: 13,
    lineHeight: 19,
  },
  commentTime: {
    marginLeft: 12,
    color: "#97849F",
    fontSize: 11,
    fontWeight: "700",
  },
  emptyWrap: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(233,218,243,0.88)",
    backgroundColor: "rgba(255,255,255,0.62)",
    paddingHorizontal: 18,
    paddingVertical: 18,
    alignItems: "center",
    gap: 8,
  },
  emptyIconBubble: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(247,237,255,0.96)",
  },
  emptyTitle: {
    color: "#4A355A",
    fontSize: 16,
    fontWeight: "800",
  },
  emptyText: {
    color: "#826E91",
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
  },
  viewAllButton: {
    alignSelf: "flex-start",
    paddingVertical: 4,
  },
  viewAllText: {
    color: "#8E55AF",
    fontSize: 13,
    fontWeight: "800",
  },
});
