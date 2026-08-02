import React, { useEffect, useMemo, useState } from "react";
import { MaterialIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image as ExpoImage } from "expo-image";
import { FollowButton } from "@/components/profile-view/follow-button";
import { ProfileActionRow } from "@/components/profile-view/profile-action-row";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { useFollowState } from "@/src/social/use-follow-state";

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

const LAYERED_CARD_RADIUS = 15;
const LAYERED_CARD_SHADOW = {
  shadowColor: "#000",
  shadowOpacity: 0.04,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 3 },
  elevation: 3,
} as const;

// Above this count, individual dots become too small/cramped to tap or
// read meaningfully, so we switch to a compact "n / total" indicator.
const MAX_VISIBLE_DOTS = 8;

function getProfilePhotos(profile: DiscoveryProfileItemData): string[] {
  const fromPhotos = (profile.photos || [])
    .map((item) => (typeof item === "string" ? item : item?.image_url || ""))
    .filter(Boolean) as string[];

  if (fromPhotos.length) return fromPhotos;
  if (profile.primary_photo) return [profile.primary_photo];
  return [];
}

function CompactTag({ icon, label }: { icon: keyof typeof MaterialIcons.glyphMap; label: string }) {
  return (
    <View style={styles.tagPill}>
      <MaterialIcons name={icon} size={13} color="#8B5CA9" />
      <Text style={styles.tagText}>{label}</Text>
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
    const preferred = Math.round(viewportHeight * 0.54);
    return Math.max(330, Math.min(520, preferred));
  }, [viewportHeight]);

  const headline = typeof profile.age === "number" ? `${profile.full_name}, ${profile.age}` : profile.full_name;
  const showCompactCounter = photos.length > MAX_VISIBLE_DOTS;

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
            <MaterialIcons name="person" size={54} color="rgba(130,109,146,0.7)" />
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
              <View style={styles.imageCounterPill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Text style={styles.imageCounterText}>
                  {photoIndex + 1}/{photos.length}
                </Text>
              </View>
            ) : (
              <View style={styles.imageDotsRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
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

        {feedback ? (
          <View
            style={[
              styles.feedbackIconWrap,
              feedback === "pass" ? styles.feedbackIconWrapPass : styles.feedbackIconWrapLike,
            ]}
          >
            <MaterialIcons
              name={feedback === "like" ? "favorite" : "close"}
              size={48}
              color="#FFFFFF"
            />
          </View>
        ) : null}
      </Pressable>

      <View style={styles.detailsWrap}>
        <View style={styles.nameRow}>
          <View style={styles.nameLeft}>
            <Text style={styles.nameText} numberOfLines={2}>
              {headline}
            </Text>
            {profile.is_verified || profile.is_premium ? (
              <View style={styles.badgeRow}>
                {profile.is_verified ? <VerifiedBadge variant="campus" size={16} /> : null}
                {profile.is_premium ? <VerifiedBadge variant="premium" size={16} /> : null}
              </View>
            ) : null}
          </View>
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

        <View style={styles.aboutBlock}>
          <Text style={styles.aboutLabel}>About</Text>
          <Text style={styles.aboutText}>{profile.bio || "No bio yet."}</Text>
        </View>

        <View style={styles.tagsRow}>
          {profile.campus ? <CompactTag icon="location-on" label={profile.campus} /> : null}
          {profile.year_of_study ? <CompactTag icon="school" label={profile.year_of_study} /> : null}
          {profile.major ? <CompactTag icon="menu-book" label={profile.major} /> : null}
        </View>

        <View style={styles.actionsWrap}>
          <ProfileActionRow
            onPass={onPass}
            onLike={onLike}
            onMessage={onMessage}
            passBusy={passBusy}
            likeBusy={likeBusy}
            messageBusy={messageBusy}
            layout="discovery"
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
    marginBottom: 12,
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
    alignSelf: "center",
    flexDirection: "row",
    gap: 5,
  },
  imageDot: {
    width: 15,
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.5)",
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
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  feedbackIconWrap: {
    position: "absolute",
    alignSelf: "center",
    top: "40%",
    borderRadius: 999,
    padding: 8,
  },
  feedbackIconWrapLike: {
    backgroundColor: "rgba(244,95,122,0.42)",
  },
  feedbackIconWrapPass: {
    backgroundColor: "rgba(30,30,34,0.5)",
  },
  detailsWrap: {
    backgroundColor: "#FFFFFF",
    paddingTop: 0,
    paddingHorizontal: 16,
    paddingBottom: 16,
    justifyContent: "flex-start",
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  nameLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  nameText: {
    color: "#2E1E36",
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: -0.15,
    flexShrink: 1,
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  followButton: {
    minWidth: 96,
  },
  aboutBlock: {
    marginTop: 12,
    gap: 6,
  },
  aboutLabel: {
    color: "#9B6CA9",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.7,
    textTransform: "uppercase",
  },
  aboutText: {
    color: "#3F3150",
    fontSize: 14,
    lineHeight: 20,
  },
  tagsRow: {
    marginTop: 12,
    flexDirection: "row",
    flexWrap: "nowrap",
    gap: 6,
  },
  tagPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#E4CEF3",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  tagText: {
    color: "#78658D",
    fontSize: 11,
    fontWeight: "700",
  },
  actionsWrap: {
    paddingTop: 8,
    marginBottom: 20,
    borderTopWidth: 1,
    borderTopColor: "rgba(0,0,0,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
});