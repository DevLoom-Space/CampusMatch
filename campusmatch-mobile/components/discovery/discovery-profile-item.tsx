import React, { useEffect, useMemo, useState } from "react";
import { Feather, Ionicons, MaterialIcons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { FollowButton } from "@/components/profile-view/follow-button";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { useFollowState } from "@/src/social/use-follow-state";
import { getDiscoveryReasonBadge } from "@/src/discovery/discovery-reason-badge";
import { AppFonts } from "@/constants/fonts";

export type DiscoveryProfileItemData = {
  id: string;
  user_id: string;
  full_name: string;
  age: number | null;
  bio: string;
  campus: string | null;
  major: string;
  year_of_study: string;
  last_active_status: string;
  primary_photo: string | null;
  photos?: ({ image_url?: string | null } | string)[];
  is_following?: boolean;
  is_verified?: boolean;
  is_premium?: boolean;
  recommendation_reason?: string | null;
  is_same_campus?: boolean;
  is_related_campus?: boolean;
  is_same_major?: boolean;
  is_same_year?: boolean;
};

type DiscoveryProfileItemProps = {
  profile: DiscoveryProfileItemData;
  viewportHeight: number;
  likeBusy: boolean;
  passBusy: boolean;
  messageBusy: boolean;
  feedback?: "like" | "pass";
  onLike: () => void;
  onPass: () => void;
  onMessage: () => void;
  onOpenProfile?: () => void;
};

const LAYERED_CARD_RADIUS = 18;
const LAYERED_CARD_SHADOW = {
  shadowColor: "#4A2B6B",
  shadowOpacity: 0.1,
  shadowRadius: 18,
  shadowOffset: { width: 0, height: 6 },
  elevation: 4,
} as const;

// Photo height as a fraction of viewport height. Lowered from 0.54 so the
// card reads compact and scannable instead of filling the screen. Tune this
// single number to taste.
const PHOTO_VIEWPORT_RATIO = 0.46;
const PHOTO_MIN_HEIGHT = 320;
const PHOTO_MAX_HEIGHT = 470;

const CARD_COLORS = {
  like: "#F45F7A",
  purple: "#6D5DF6",
  activeDot: "#4ADE80",
  idleDot: "#C9BFD6",
  inkSoft: "#3F3150",
  tagText: "#78658D",
  tagBorder: "#E4CEF3",
  divider: "#F0ECF7",
  passBorder: "#E7DEF3",
  passIcon: "#8A8393",
  messageBorder: "#DCE9FF",
  aboutLabel: "#9B6CA9",
} as const;

// Four stops give a genuinely soft falloff. A three-stop ramp reads as a hard
// band across the bottom of the photo.
const SCRIM_COLORS = [
  "rgba(30,15,45,0)",
  "rgba(30,15,45,0.12)",
  "rgba(30,15,45,0.42)",
  "rgba(30,15,45,0.76)",
] as const;

const MAX_VISIBLE_DOTS = 8;

// The shared reason-badge helper appends emoji to its labels ("Verified
// profile ✅"), which double up with the chip's own icon. Stripped here so the
// shared helper keeps working unchanged for every other screen.
const EMOJI_PATTERN =
  /[\u{1F1E6}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu;

function stripEmoji(label: string): string {
  return label.replace(EMOJI_PATTERN, "").replace(/\s+/g, " ").trim();
}

function getProfilePhotos(profile: DiscoveryProfileItemData): string[] {
  const fromPhotos = (profile.photos || [])
    .map((item) => (typeof item === "string" ? item : item?.image_url || ""))
    .filter(Boolean) as string[];

  if (fromPhotos.length) return fromPhotos;
  if (profile.primary_photo) return [profile.primary_photo];
  return [];
}

function CompactTag({ icon, label }: { icon: keyof typeof Feather.glyphMap; label: string }) {
  return (
    <View style={styles.tagPill}>
      <Feather name={icon} size={12} color="#8B5CA9" />
      <Text style={styles.tagText} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

// Local action row. Deliberately NOT the shared ProfileActionRow: the
// asymmetric layout (dominant coral Like) is specific to discovery, and
// changing the shared component would also restyle the profile screen.
function DiscoveryActionRow({
  onPass,
  onMessage,
  onLike,
  passBusy,
  messageBusy,
  likeBusy,
  fullName,
}: {
  onPass: () => void;
  onMessage: () => void;
  onLike: () => void;
  passBusy: boolean;
  messageBusy: boolean;
  likeBusy: boolean;
  fullName: string;
}) {
  return (
    <View style={styles.actionRow}>
      <Pressable
        style={({ pressed }) => [
          styles.actionButton,
          styles.actionPass,
          pressed && styles.actionButtonPressed,
        ]}
        onPress={onPass}
        disabled={passBusy}
        accessibilityRole="button"
        accessibilityLabel={`Pass on ${fullName}`}
        accessibilityState={{ disabled: passBusy }}
      >
        {passBusy ? (
          <ActivityIndicator size="small" color={CARD_COLORS.passIcon} />
        ) : (
          <Feather name="x" size={21} color={CARD_COLORS.passIcon} />
        )}
      </Pressable>

      <Pressable
        style={({ pressed }) => [
          styles.actionButton,
          styles.actionMessage,
          pressed && styles.actionButtonPressed,
        ]}
        onPress={onMessage}
        disabled={messageBusy}
        accessibilityRole="button"
        accessibilityLabel={`Message ${fullName}`}
        accessibilityState={{ disabled: messageBusy }}
      >
        {messageBusy ? (
          <ActivityIndicator size="small" color={CARD_COLORS.purple} />
        ) : (
          <Feather name="message-circle" size={19} color={CARD_COLORS.purple} />
        )}
      </Pressable>

      <Pressable
        style={({ pressed }) => [
          styles.actionButton,
          styles.actionLike,
          pressed && styles.actionButtonPressed,
        ]}
        onPress={onLike}
        disabled={likeBusy}
        accessibilityRole="button"
        accessibilityLabel={`Like ${fullName}`}
        accessibilityState={{ disabled: likeBusy }}
      >
        {likeBusy ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <>
            <Ionicons name="heart" size={19} color="#FFFFFF" />
            <Text style={styles.actionLikeText}>Like</Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

function DiscoveryProfileItemComponent({
  profile,
  viewportHeight,
  likeBusy,
  passBusy,
  messageBusy,
  feedback,
  onLike,
  onPass,
  onMessage,
  onOpenProfile,
}: DiscoveryProfileItemProps) {
  const photos = useMemo(() => getProfilePhotos(profile), [profile]);
  const [photoIndex, setPhotoIndex] = useState(0);

  // Fix: if this component instance gets reused for a different profile
  // (list virtualization / key reuse), a leftover photoIndex from the
  // previous profile can point past the new profile's photo array,
  // silently showing the wrong photo or the fallback icon. Reset
  // whenever the underlying profile changes.
  useEffect(() => {
    setPhotoIndex(0);
  }, [profile.id]);

  const follow = useFollowState(profile.user_id, !!profile.is_following);
  const imageHeight = useMemo(() => {
    const preferred = Math.round(viewportHeight * PHOTO_VIEWPORT_RATIO);
    return Math.max(PHOTO_MIN_HEIGHT, Math.min(PHOTO_MAX_HEIGHT, preferred));
  }, [viewportHeight]);

  const headline =
    typeof profile.age === "number" ? `${profile.full_name}, ${profile.age}` : profile.full_name;
  const showCompactCounter = photos.length > MAX_VISIBLE_DOTS;
  const reasonBadge = useMemo(() => getDiscoveryReasonBadge(profile), [profile]);
  const reasonLabel = reasonBadge ? stripEmoji(reasonBadge.label) : "";
  const activityStatus = (profile.last_active_status || "").trim();
  const isActiveNow = /now|online/i.test(activityStatus);

  return (
    <View style={styles.root}>
      <Pressable
        style={[styles.imageWrap, { height: imageHeight }]}
        onPress={onOpenProfile}
        accessibilityRole="button"
        accessibilityLabel={`View ${profile.full_name}'s profile`}
      >
        {photos[photoIndex] ? (
          <ExpoImage
            source={{ uri: photos[photoIndex] }}
            style={styles.image}
            contentFit="cover"
            cachePolicy="memory-disk"
            priority="high"
            transition={120}
            accessibilityLabel={`Photo of ${profile.full_name}`}
          />
        ) : (
          <View style={styles.imageFallback}>
            <Feather name="user" size={50} color="rgba(130,109,146,0.55)" />
          </View>
        )}

        {photos.length > 1 ? (
          <>
            <Pressable
              style={styles.imageTapLeft}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Previous photo"
              onPress={() => setPhotoIndex((curr) => (curr - 1 + photos.length) % photos.length)}
            />
            <Pressable
              style={styles.imageTapRight}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Next photo"
              onPress={() => setPhotoIndex((curr) => (curr + 1) % photos.length)}
            />
            {showCompactCounter ? (
              <View
                style={styles.imageCounterPill}
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <Text style={styles.imageCounterText}>
                  {photoIndex + 1}/{photos.length}
                </Text>
              </View>
            ) : (
              <View
                style={styles.imageDotsRow}
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                {photos.map((_, idx) => (
                  <View
                    key={`${profile.user_id}-dot-${idx}`}
                    style={[styles.imageDot, idx === photoIndex && styles.imageDotActive]}
                  />
                ))}
              </View>
            )}
          </>
        ) : null}

        {reasonBadge && reasonLabel ? (
          <View style={styles.reasonChip} pointerEvents="none">
            <MaterialIcons name={reasonBadge.icon} size={11} color="#FFFFFF" />
            <Text style={styles.reasonChipText} numberOfLines={1}>
              {reasonLabel}
            </Text>
          </View>
        ) : null}

        <LinearGradient
          colors={SCRIM_COLORS as unknown as string[]}
          locations={[0, 0.35, 0.68, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.photoScrim}
          pointerEvents="none"
        />

        <View style={styles.photoInfo} pointerEvents="box-none">
          <View style={styles.photoNameRow} pointerEvents="box-none">
            <Text style={styles.photoNameText} numberOfLines={1}>
              {headline}
            </Text>
            {profile.is_verified || profile.is_premium ? (
              <View style={styles.badgeRow} pointerEvents="box-none">
                {profile.is_verified ? <VerifiedBadge variant="campus" size={15} /> : null}
                {profile.is_premium ? <VerifiedBadge variant="premium" size={15} /> : null}
              </View>
            ) : null}
          </View>
          {activityStatus ? (
            <View style={styles.photoStatusRow} pointerEvents="none">
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: isActiveNow ? CARD_COLORS.activeDot : CARD_COLORS.idleDot },
                ]}
              />
              <Text style={styles.photoStatusText} numberOfLines={1}>
                {activityStatus}
              </Text>
            </View>
          ) : null}
        </View>

        {feedback ? (
          <View
            style={[
              styles.feedbackIconWrap,
              feedback === "pass" ? styles.feedbackIconWrapPass : styles.feedbackIconWrapLike,
            ]}
            pointerEvents="none"
          >
            {feedback === "like" ? (
              <Ionicons name="heart" size={46} color="#FFFFFF" />
            ) : (
              <Feather name="x" size={46} color="#FFFFFF" />
            )}
          </View>
        ) : null}
      </Pressable>

      <View style={styles.detailsWrap}>
        <View style={styles.aboutHeaderRow}>
          <Text style={styles.aboutLabel}>About</Text>
          <FollowButton
            isFollowing={follow.isFollowing}
            busy={follow.isBusy}
            onPress={() => {
              void follow.toggle();
            }}
            variant="outline"
            style={styles.followButton}
          />
        </View>

        <Text style={styles.aboutText} numberOfLines={3}>
          {profile.bio || "No bio yet."}
        </Text>

        <View style={styles.tagsRow}>
          {profile.campus ? <CompactTag icon="map-pin" label={profile.campus} /> : null}
          {profile.year_of_study ? <CompactTag icon="award" label={profile.year_of_study} /> : null}
          {profile.major ? <CompactTag icon="book-open" label={profile.major} /> : null}
        </View>

        <View style={styles.actionsWrap}>
          <DiscoveryActionRow
            onPass={onPass}
            onLike={onLike}
            onMessage={onMessage}
            passBusy={passBusy}
            likeBusy={likeBusy}
            messageBusy={messageBusy}
            fullName={profile.full_name}
          />
        </View>
      </View>
    </View>
  );
}

export const DiscoveryProfileItem = React.memo(DiscoveryProfileItemComponent);

const styles = StyleSheet.create({
  root: {
    marginHorizontal: 12,
    marginBottom: 14,
    marginTop: 2,
    backgroundColor: "#FFFFFF",
    borderRadius: LAYERED_CARD_RADIUS,
    overflow: "hidden",
    borderWidth: 0,
    ...LAYERED_CARD_SHADOW,
  },
  imageWrap: {
    width: "100%",
    position: "relative",
    marginTop: 0,
    backgroundColor: "#F3F0F8",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  imageFallback: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  imageTapLeft: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: "33%",
  },
  imageTapRight: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
    width: "33%",
  },
  imageDotsRow: {
    position: "absolute",
    top: 12,
    left: 12,
    right: 12,
    flexDirection: "row",
    gap: 5,
  },
  imageDot: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.45)",
  },
  imageDotActive: {
    backgroundColor: "#FFFFFF",
  },
  imageCounterPill: {
    position: "absolute",
    top: 10,
    alignSelf: "center",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.35)",
  },
  imageCounterText: {
    fontFamily: AppFonts.semibold,
    color: "#FFFFFF",
    fontSize: 11,
  },
  reasonChip: {
    position: "absolute",
    top: 26,
    right: 12,
    maxWidth: "60%",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(109,93,246,0.94)",
  },
  reasonChipText: {
    fontFamily: AppFonts.semibold,
    color: "#FFFFFF",
    fontSize: 11,
    letterSpacing: 0.1,
    flexShrink: 1,
  },
  photoScrim: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 170,
  },
  photoInfo: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 14,
  },
  photoNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  photoNameText: {
    fontFamily: AppFonts.semibold,
    color: "#FFFFFF",
    fontSize: 22,
    letterSpacing: -0.3,
    flexShrink: 1,
    textShadowColor: "rgba(0,0,0,0.28)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 5,
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  photoStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  photoStatusText: {
    fontFamily: AppFonts.medium,
    color: "rgba(255,255,255,0.88)",
    fontSize: 12,
    letterSpacing: 0.1,
    flexShrink: 1,
  },
  feedbackIconWrap: {
    position: "absolute",
    alignSelf: "center",
    top: "40%",
    borderRadius: 999,
    padding: 10,
  },
  feedbackIconWrapLike: {
    backgroundColor: "rgba(244,95,122,0.42)",
  },
  feedbackIconWrapPass: {
    backgroundColor: "rgba(30,30,34,0.5)",
  },
  detailsWrap: {
    backgroundColor: "#FFFFFF",
    paddingTop: 14,
    paddingHorizontal: 16,
    paddingBottom: 16,
    justifyContent: "flex-start",
  },
  aboutHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 7,
  },
  aboutLabel: {
    fontFamily: AppFonts.semibold,
    color: CARD_COLORS.aboutLabel,
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  followButton: {
    minWidth: 88,
    height: 34,
    paddingVertical: 0,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  aboutText: {
    fontFamily: AppFonts.regular,
    color: CARD_COLORS.inkSoft,
    fontSize: 14,
    lineHeight: 21,
  },
  tagsRow: {
    marginTop: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },
  tagPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: CARD_COLORS.tagBorder,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: "100%",
  },
  tagText: {
    fontFamily: AppFonts.medium,
    color: CARD_COLORS.tagText,
    fontSize: 11.5,
    letterSpacing: 0.1,
    flexShrink: 1,
  },
  actionsWrap: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: CARD_COLORS.divider,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  actionButton: {
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
  },
  actionButtonPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  actionPass: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: CARD_COLORS.passBorder,
  },
  actionMessage: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: CARD_COLORS.messageBorder,
  },
  actionLike: {
    flex: 1.4,
    backgroundColor: CARD_COLORS.like,
    shadowColor: CARD_COLORS.like,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  actionLikeText: {
    fontFamily: AppFonts.semibold,
    color: "#FFFFFF",
    fontSize: 14,
    letterSpacing: 0.1,
  },
});