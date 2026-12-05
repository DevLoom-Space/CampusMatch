import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import Ionicons from "@expo/vector-icons/Ionicons";
import { VideoView, useVideoPlayer } from "expo-video";

import { AppAvatar } from "@/components/ui/app-avatar";
import { ProgressiveImage, buildProgressiveThumbnailUri } from "@/components/ui/progressive-image";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { AppPalette } from "@/constants/palette";
import { type Comment, type Post } from "@/src/api/posts";

export interface HomeFeedPostItem extends Post {
  is_following?: boolean;
}

type HomeFeedPostProps = {
  post: HomeFeedPostItem;
  mediaWidth: number;
  mediaAspectRatio?: number;
  activeVideo?: boolean;
  activeMediaIndex?: number;
  heartFlashVisible?: boolean;
  commentDislikesById?: Record<string, boolean>;
  commentLikeBusyById?: Record<string, boolean>;
  containerStyle?: StyleProp<ViewStyle>;
  onLikePost: (postId: string) => void;
  onOpenComments?: (postId: string, replyTarget?: Comment | null) => void;
  onSharePost: (post: HomeFeedPostItem) => void;
  onSavePost?: (postId: string) => void;
  onOpenProfile: (userId: string, source: string) => void;
  onOpenPostOptions?: (post: HomeFeedPostItem) => void;
  onPostImageTap: (post: HomeFeedPostItem) => void;
  onMediaPageChange?: (
    postId: string,
    event: NativeSyntheticEvent<NativeScrollEvent>
  ) => void;
  onCommentLike?: (postId: string, commentId: string) => void;
  onCommentDislike?: (postId: string, comment: Comment) => void;
  onCommentReply?: (postId: string, comment: Comment) => void;
};

const COLORS = {
  primary: AppPalette.brand.primary,
  primarySoft: AppPalette.background.tintIndigo,
  text: AppPalette.text.primary,
  lightText: AppPalette.text.secondary,
  like: "#E11D48",
};

const DEFAULT_POST_PHOTO_ASPECT_RATIO = 1.02;
const DEFAULT_POST_VIDEO_ASPECT_RATIO = 0.84;
const REPLY_PREFIX = "\u21A9 ";
const LEGACY_REPLY_PREFIX = "\u00e2\u2020\u00a9 ";

const animatedFeedPostIds = new Set<string>();

export function formatEngagementCount(count: number) {
  if (count <= 0) {
    return null;
  }

  if (count >= 1000) {
    const compact = count / 1000;
    return compact >= 10 ? `${Math.round(compact)}k` : `${compact.toFixed(1)}k`;
  }

  return String(count);
}

export function getCommentReplyHandle(comment: Pick<Comment, "author_name">) {
  const normalized = (comment.author_name || "student")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/\.{2,}/g, ".")
    .replace(/^\.|\.$/g, "");

  return normalized ? `@${normalized}` : "@student";
}

export function buildReplyCommentText(replyTarget: Comment | null, body: string) {
  const trimmedBody = body.trim();
  if (!replyTarget) {
    return trimmedBody;
  }

  return `${REPLY_PREFIX}${getCommentReplyHandle(replyTarget)}\n${trimmedBody}`;
}

export function parseReplyCommentText(text?: string | null) {
  const raw = (text || "").trim();
  const prefix = raw.startsWith(REPLY_PREFIX)
    ? REPLY_PREFIX
    : raw.startsWith(LEGACY_REPLY_PREFIX)
      ? LEGACY_REPLY_PREFIX
      : null;

  if (!prefix) {
    return {
      replyTarget: null as string | null,
      body: raw,
    };
  }

  const splitIndex = raw.indexOf("\n");
  if (splitIndex <= 0) {
    return {
      replyTarget: raw.slice(prefix.length).trim() || null,
      body: raw,
    };
  }

  const replyTarget = raw.slice(prefix.length, splitIndex).trim();
  const body = raw.slice(splitIndex + 1).trim();

  return {
    replyTarget: replyTarget || null,
    body: body || raw,
  };
}

function formatPostTime(isoDate: string) {
  const createdMs = new Date(isoDate).getTime();
  const diffMs = Date.now() - createdMs;
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diffMs < hour) {
    const mins = Math.max(1, Math.floor(diffMs / minute));
    return `${mins}m ago`;
  }

  if (diffMs < day) {
    return `${Math.floor(diffMs / hour)}h ago`;
  }

  if (diffMs < day * 7) {
    return `${Math.floor(diffMs / day)}d ago`;
  }

  return new Date(isoDate).toLocaleDateString();
}

function formatRelativeTime(isoDate: string) {
  const createdMs = new Date(isoDate).getTime();
  const diffMs = Date.now() - createdMs;
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diffMs < hour) {
    return `${Math.max(1, Math.floor(diffMs / minute))}m`;
  }
  if (diffMs < day) {
    return `${Math.floor(diffMs / hour)}h`;
  }
  if (diffMs < day * 7) {
    return `${Math.floor(diffMs / day)}d`;
  }
  return new Date(isoDate).toLocaleDateString();
}

function ActiveFeedVideo({
  uri,
  style,
  onMediaPress,
}: {
  uri: string;
  style: StyleProp<ViewStyle>;
  onMediaPress?: () => void;
}) {
  const [muted, setMuted] = useState(true);
  const player = useVideoPlayer(uri, (videoPlayer) => {
    videoPlayer.loop = true;
    videoPlayer.muted = true;
    videoPlayer.play();
  });

  useEffect(() => {
    player.muted = true;
    player.play();
  }, [player]);

  return (
    <View style={style}>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" />
      <Pressable
        accessibilityLabel="Open video"
        onPress={(event) => {
          event.stopPropagation();
          onMediaPress?.();
        }}
        style={StyleSheet.absoluteFill}
      />
      <Pressable
        accessibilityLabel={muted ? "Turn video sound on" : "Mute video"}
        hitSlop={8}
        onPress={(event) => {
          event.stopPropagation();
          const nextMuted = !muted;
          setMuted(nextMuted);
          player.muted = nextMuted;
        }}
        style={styles.feedSoundButton}
      >
        <MaterialIcons
          name={muted ? "volume-off" : "volume-up"}
          size={16}
          color="#FFFFFF"
        />
      </Pressable>
    </View>
  );
}

function FeedVideoPreview({
  uri,
  style,
  active,
  onMediaPress,
}: {
  uri: string;
  style: StyleProp<ViewStyle>;
  active: boolean;
  onMediaPress?: () => void;
}) {
  if (!active) {
    return (
      <View style={[style, styles.inactiveVideoPreview]}>
        <MaterialIcons name="videocam" size={30} color="#FFFFFF" />
      </View>
    );
  }

  return <ActiveFeedVideo uri={uri} style={style} onMediaPress={onMediaPress} />;
}

const FeedPostMotion = React.memo(function FeedPostMotion({
  postId,
  children,
}: {
  postId: string;
  children: React.ReactNode;
}) {
  const hasAnimated = animatedFeedPostIds.has(postId);
  const opacity = useRef(new Animated.Value(hasAnimated ? 1 : 0)).current;
  const translateY = useRef(new Animated.Value(hasAnimated ? 0 : 12)).current;
  const scale = useRef(new Animated.Value(hasAnimated ? 1 : 0.988)).current;

  useEffect(() => {
    if (animatedFeedPostIds.has(postId)) {
      return;
    }

    animatedFeedPostIds.add(postId);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        damping: 18,
        stiffness: 210,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        damping: 18,
        stiffness: 210,
        useNativeDriver: true,
      }),
    ]).start();
  }, [opacity, postId, scale, translateY]);

  return (
    <Animated.View
      style={{
        opacity,
        transform: [{ translateY }, { scale }],
      }}
    >
      {children}
    </Animated.View>
  );
});

export const HomeFeedCommentActionRow = React.memo(function HomeFeedCommentActionRow({
  likeCount,
  isLiked,
  isDisliked,
  likeBusy,
  onLike,
  onDislike,
  onReply,
}: {
  likeCount?: number;
  isLiked?: boolean;
  isDisliked?: boolean;
  likeBusy?: boolean;
  onLike: () => void;
  onDislike: () => void;
  onReply: () => void;
}) {
  const likeCountLabel =
    typeof likeCount === "number" && likeCount > 0
      ? formatEngagementCount(likeCount)
      : null;

  return (
    <View style={styles.commentActionsRow}>
      <Pressable
        style={({ pressed }) => [
          styles.commentActionButton,
          pressed && styles.commentActionButtonPressed,
        ]}
        onPress={onLike}
        hitSlop={6}
        disabled={!!likeBusy}
      >
        {likeBusy ? (
          <ActivityIndicator size="small" color="#8C57A8" />
        ) : (
          <MaterialIcons
            name={isLiked ? "thumb-up-alt" : "thumb-up-off-alt"}
            size={16}
            color={isLiked ? "#8C57A8" : "#8B7A98"}
          />
        )}
        {likeCountLabel ? (
          <Text
            style={[
              styles.commentActionText,
              isLiked && styles.commentActionTextActive,
            ]}
          >
            {likeCountLabel}
          </Text>
        ) : null}
      </Pressable>

      <Pressable
        style={({ pressed }) => [
          styles.commentActionButton,
          pressed && styles.commentActionButtonPressed,
        ]}
        onPress={onDislike}
        hitSlop={6}
        disabled={!!likeBusy}
      >
        <MaterialIcons
          name={isDisliked ? "thumb-down-alt" : "thumb-down-off-alt"}
          size={16}
          color={isDisliked ? "#8C57A8" : "#8B7A98"}
        />
      </Pressable>

      <Pressable
        style={({ pressed }) => [
          styles.commentReplyButton,
          pressed && styles.commentActionButtonPressed,
        ]}
        onPress={onReply}
        hitSlop={6}
      >
        <Text style={styles.commentReplyButtonText}>Reply</Text>
      </Pressable>
    </View>
  );
});

export const HomeFeedPost = React.memo(function HomeFeedPost({
  post,
  mediaWidth,
  mediaAspectRatio,
  activeVideo = false,
  activeMediaIndex = 0,
  heartFlashVisible = false,
  commentDislikesById = {},
  commentLikeBusyById = {},
  containerStyle,
  onLikePost,
  onOpenComments,
  onSharePost,
  onSavePost,
  onOpenProfile,
  onOpenPostOptions,
  onPostImageTap,
  onMediaPageChange,
  onCommentLike,
  onCommentDislike,
  onCommentReply,
}: HomeFeedPostProps) {
  const postId = String(post.id);
  const photos = Array.isArray(post.photos) ? post.photos : [];
  const comments = Array.isArray(post.comments) ? post.comments : [];
  const topComment = comments.length > 0 ? comments[comments.length - 1] : null;
  const parsedTopComment = topComment ? parseReplyCommentText(topComment.text) : null;
  const likeCountLabel = formatEngagementCount(Number(post.likes_count || 0));
  const commentCountLabel = formatEngagementCount(Number(post.comments_count || 0));
  const hasPhotoCarousel = !post.video_url && photos.length > 1;
  const resolvedMediaAspectRatio =
    mediaAspectRatio ||
    (post.video_url ? DEFAULT_POST_VIDEO_ASPECT_RATIO : DEFAULT_POST_PHOTO_ASPECT_RATIO);
  const postMediaStyle = [styles.postImage, { aspectRatio: resolvedMediaAspectRatio }];
  const carouselMediaStyle = [
    styles.postImage,
    styles.postCarouselImage,
    { aspectRatio: resolvedMediaAspectRatio, width: mediaWidth },
  ];

  return (
    <FeedPostMotion postId={postId}>
      <View style={[styles.postContainer, containerStyle]}>
        <View style={styles.postHeaderRow}>
          <Pressable
            style={styles.postHeader}
            onPress={() => onOpenProfile(String(post.author_id), "feed")}
          >
            <AppAvatar
              uri={post.author_photo || null}
              name={post.author_name}
              size={42}
              containerStyle={styles.postAvatarBase}
              imageStyle={styles.avatar}
              fallbackStyle={[styles.avatar, styles.avatarPlaceholder]}
              initialsStyle={styles.initials}
              logKey={`feed-post-author:${post.id}`}
            />
            <View style={styles.headerInfo}>
              <View style={styles.authorNameRow}>
                <Text style={styles.authorName}>{post.author_name}</Text>
                {post.author_is_verified ? <VerifiedBadge variant="campus" size={13} /> : null}
                {post.author_is_premium ? <VerifiedBadge variant="premium" size={13} /> : null}
              </View>
              <Text style={styles.timestamp}>{formatPostTime(post.created_at)}</Text>
            </View>
          </Pressable>
          {onOpenPostOptions ? (
            <Pressable
              style={styles.postMenuBtn}
              onPress={() => onOpenPostOptions(post)}
              hitSlop={8}
              accessibilityLabel="Post options"
            >
              <MaterialIcons name="more-vert" size={20} color={COLORS.lightText} />
            </Pressable>
          ) : null}
        </View>

        {post.caption ? (
          <View style={styles.captionWrap}>
            <Text style={styles.captionText}>{post.caption}</Text>
          </View>
        ) : null}

        {(photos.length > 0 || post.video_url) && (
          <View style={styles.postImageWrap}>
            {post.video_url ? (
              <Pressable onPress={() => onPostImageTap(post)}>
                <View>
                  <FeedVideoPreview
                    uri={post.video_url}
                    style={postMediaStyle}
                    active={activeVideo}
                    onMediaPress={() => onPostImageTap(post)}
                  />
                </View>
              </Pressable>
            ) : hasPhotoCarousel ? (
              <View>
                <ScrollView
                  horizontal
                  pagingEnabled
                  bounces={false}
                  decelerationRate="fast"
                  nestedScrollEnabled
                  showsHorizontalScrollIndicator={false}
                  onMomentumScrollEnd={(event) => onMediaPageChange?.(postId, event)}
                  scrollEventThrottle={16}
                >
                  {photos.map((photo, index) => (
                    <Pressable
                      key={photo.id}
                      style={{ width: mediaWidth }}
                      onPress={() => onPostImageTap(post)}
                    >
                      <ProgressiveImage
                        sourceUri={photo.image_url}
                        thumbnailUri={buildProgressiveThumbnailUri(photo.image_url, 96)}
                        style={carouselMediaStyle}
                        contentFit="cover"
                        recycleKey={`${post.id}:${index}`}
                      />
                    </Pressable>
                  ))}
                </ScrollView>

                <View style={styles.mediaPagerCounter} pointerEvents="none">
                  <Text style={styles.mediaPagerCounterText}>
                    {activeMediaIndex + 1}/{photos.length}
                  </Text>
                </View>
                <View style={styles.mediaPagerDots} pointerEvents="none">
                  {photos.map((photo, index) => (
                    <View
                      key={photo.id}
                      style={[
                        styles.mediaPagerDot,
                        index === activeMediaIndex && styles.mediaPagerDotActive,
                      ]}
                    />
                  ))}
                </View>
              </View>
            ) : photos[0] ? (
              <Pressable onPress={() => onPostImageTap(post)}>
                <ProgressiveImage
                  sourceUri={photos[0].image_url}
                  thumbnailUri={buildProgressiveThumbnailUri(photos[0].image_url, 96)}
                  style={postMediaStyle}
                  contentFit="cover"
                  recycleKey={`${post.id}:0`}
                />
              </Pressable>
            ) : null}

            {heartFlashVisible ? (
              <View style={styles.heartFlashWrap}>
                <MaterialIcons name="favorite" size={70} color="rgba(255,255,255,0.95)" />
              </View>
            ) : null}
          </View>
        )}

        <View style={styles.postActions}>
          <Pressable
            style={({ pressed }) => [
              styles.actionButton,
              post.is_liked && styles.actionButtonLikeActive,
              pressed && styles.actionButtonPressed,
            ]}
            onPress={() => onLikePost(postId)}
            hitSlop={6}
          >
            <Ionicons
              name={post.is_liked ? "heart" : "heart-outline"}
              size={20}
              color={post.is_liked ? COLORS.like : COLORS.text}
            />
            {likeCountLabel ? (
              <Text style={[styles.actionText, post.is_liked && styles.actionTextLiked]}>
                {likeCountLabel}
              </Text>
            ) : null}
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.actionButton, pressed && styles.actionButtonPressed]}
            onPress={() => onOpenComments?.(postId)}
            hitSlop={6}
          >
            <Ionicons name="chatbubble-outline" size={19} color={COLORS.text} />
            {commentCountLabel ? (
              <Text style={styles.actionText}>{commentCountLabel}</Text>
            ) : null}
          </Pressable>

          <View style={styles.postActionsSpacer} />

          <Pressable
            style={({ pressed }) => [
              styles.actionButton,
              styles.actionButtonShare,
              pressed && styles.actionButtonPressed,
            ]}
            onPress={() => onSharePost(post)}
            hitSlop={6}
          >
            <Ionicons name="paper-plane-outline" size={18} color={COLORS.text} />
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.actionButton,
              styles.actionButtonSave,
              pressed && styles.actionButtonPressed,
            ]}
            onPress={() => onSavePost?.(postId)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={post.is_saved ? "Unsave post" : "Save post"}
          >
            <Ionicons
              name={post.is_saved ? "bookmark" : "bookmark-outline"}
              size={20}
              color={post.is_saved ? "#5F4FEC" : COLORS.text}
            />
          </Pressable>
        </View>

        {topComment ? (
          <View style={styles.postMetaWrap}>
            <View style={styles.commentsPreview}>
              <View key={topComment.id} style={styles.commentPreviewRow}>
                <Pressable
                  onPress={() => onOpenProfile(String(topComment.author_id), "post_comment")}
                  style={styles.commentPreviewAvatarWrap}
                >
                  <AppAvatar
                    uri={topComment.author_photo || null}
                    name={topComment.author_name}
                    size={24}
                    containerStyle={styles.commentPreviewAvatarBase}
                    imageStyle={styles.commentPreviewAvatar}
                    fallbackStyle={styles.commentPreviewAvatarFallback}
                    initialsStyle={styles.commentPreviewAvatarInitials}
                    logKey={`post-comment-preview:${topComment.id}`}
                  />
                </Pressable>

                <View style={styles.commentPreviewBody}>
                  {parsedTopComment?.replyTarget ? (
                    <Text style={styles.commentReplyContextText} numberOfLines={1}>
                      Replying to {parsedTopComment.replyTarget}
                    </Text>
                  ) : null}
                  <View style={styles.commentAuthorRow}>
                    <Text style={styles.commentPreviewAuthor}>{topComment.author_name}</Text>
                    {topComment.author_is_verified ||
                    (String(topComment.author_id) === String(post.author_id) &&
                      !!post.author_is_verified) ? (
                      <VerifiedBadge variant="campus" size={12} />
                    ) : null}
                    {topComment.author_is_premium ||
                    (String(topComment.author_id) === String(post.author_id) &&
                      !!post.author_is_premium) ? (
                      <VerifiedBadge variant="premium" size={12} />
                    ) : null}
                  </View>
                  <Text
                    style={styles.commentPreviewInlineText}
                    numberOfLines={2}
                    ellipsizeMode="tail"
                  >
                    <Text style={styles.commentPreviewText}>
                      {parsedTopComment?.body || topComment.text}
                    </Text>
                  </Text>
                  <Text style={styles.commentPreviewTime}>
                    {formatRelativeTime(topComment.created_at)}
                  </Text>
                  <HomeFeedCommentActionRow
                    likeCount={topComment.likes_count ?? 0}
                    isLiked={!!topComment.is_liked}
                    isDisliked={!!commentDislikesById[topComment.id]}
                    likeBusy={!!commentLikeBusyById[topComment.id]}
                    onLike={() => onCommentLike?.(postId, topComment.id)}
                    onDislike={() => onCommentDislike?.(postId, topComment)}
                    onReply={() => onCommentReply?.(postId, topComment)}
                  />
                </View>
              </View>
            </View>
          </View>
        ) : null}
      </View>
    </FeedPostMotion>
  );
});

const styles = StyleSheet.create({
  postContainer: {
    paddingTop: 14,
    paddingBottom: 16,
    borderBottomWidth: 0.5,
    borderBottomColor: "rgba(0,0,0,0.06)",
    backgroundColor: "transparent",
  },
  inactiveVideoPreview: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#171321",
  },
  feedSoundButton: {
    position: "absolute",
    right: 10,
    bottom: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#241536",
  },
  postHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
  },
  postMenuBtn: {
    padding: 4,
    marginRight: -4,
  },
  postHeader: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    paddingVertical: 0,
  },
  captionWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
  },
  postAvatarBase: {
    overflow: "hidden",
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  avatarPlaceholder: {
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
  },
  initials: {
    color: "#FFFFFF",
    fontWeight: "bold",
    fontSize: 16,
  },
  headerInfo: {
    marginLeft: 12,
    flex: 1,
  },
  authorNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  authorName: {
    fontWeight: "700",
    color: COLORS.text,
    fontSize: 14.5,
  },
  timestamp: {
    color: "#9588A4",
    fontSize: 11,
    marginTop: 2,
  },
  postImage: {
    width: "100%",
    aspectRatio: 1.08,
    backgroundColor: COLORS.primarySoft,
  },
  postCarouselImage: {
    width: undefined,
  },
  postImageWrap: {
    position: "relative",
    backgroundColor: COLORS.primarySoft,
    marginHorizontal: 16,
    marginBottom: 0,
    borderRadius: 18,
    overflow: "hidden",
  },
  mediaPagerCounter: {
    position: "absolute",
    top: 10,
    left: 10,
    borderRadius: 999,
    backgroundColor: "rgba(35,24,32,0.68)",
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  mediaPagerCounterText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  mediaPagerDots: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 12,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
  },
  mediaPagerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.5)",
  },
  mediaPagerDotActive: {
    width: 18,
    backgroundColor: "#FFFFFF",
  },
  heartFlashWrap: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
  },
  postActions: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 2,
    gap: 18,
  },
  actionButton: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 30,
    minWidth: 0,
    paddingHorizontal: 0,
    borderRadius: 999,
    gap: 6,
    backgroundColor: "transparent",
  },
  actionButtonShare: {
    gap: 0,
  },
  postActionsSpacer: {
    flex: 1,
  },
  actionButtonSave: {
    gap: 0,
  },
  actionButtonLikeActive: {
    backgroundColor: "transparent",
  },
  actionButtonPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.94 }],
  },
  actionText: {
    color: "#3D3046",
    fontSize: 12,
    fontWeight: "700",
  },
  actionTextLiked: {
    color: COLORS.like,
  },
  captionText: {
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "500",
  },
  postMetaWrap: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 0,
    gap: 7,
  },
  commentsPreview: {
    gap: 9,
  },
  commentPreviewRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
  },
  commentPreviewAvatarWrap: {
    marginTop: 1,
  },
  commentPreviewAvatarBase: {
    backgroundColor: "rgba(255,255,255,0.94)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.78)",
    shadowColor: "rgba(79,41,125,0.12)",
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  commentPreviewAvatar: {
    borderRadius: 12,
  },
  commentPreviewAvatarFallback: {
    backgroundColor: "rgba(139,92,246,0.14)",
  },
  commentPreviewAvatarInitials: {
    color: COLORS.primary,
    fontSize: 10.5,
    fontWeight: "700",
  },
  commentPreviewBody: {
    flex: 1,
    minWidth: 0,
  },
  commentReplyContextText: {
    color: "#8C57A8",
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 3,
  },
  commentPreviewInlineText: {
    color: "#544760",
    fontSize: 12.5,
    lineHeight: 18,
  },
  commentAuthorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginBottom: 2,
  },
  commentPreviewAuthor: {
    fontWeight: "700",
    color: COLORS.text,
    fontSize: 12.5,
  },
  commentPreviewText: {
    color: "#544760",
    fontSize: 12.5,
    lineHeight: 18,
  },
  commentPreviewTime: {
    color: COLORS.lightText,
    fontSize: 10.5,
    marginTop: 3,
    flexShrink: 0,
  },
  commentActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginTop: 7,
    marginLeft: -2,
    flexWrap: "wrap",
  },
  commentActionButton: {
    minHeight: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 2,
    backgroundColor: "transparent",
  },
  commentActionButtonPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.96 }],
  },
  commentActionText: {
    color: "#8B7A98",
    fontSize: 11,
    fontWeight: "700",
  },
  commentActionTextActive: {
    color: "#8C57A8",
  },
  commentReplyButton: {
    minHeight: 24,
    justifyContent: "center",
    borderRadius: 999,
    paddingHorizontal: 2,
  },
  commentReplyButtonText: {
    color: "#8B7A98",
    fontSize: 11.5,
    fontWeight: "700",
  },
});
