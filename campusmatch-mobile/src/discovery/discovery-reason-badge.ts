import { MaterialIcons } from "@expo/vector-icons";

export type DiscoveryReasonProfileLike = {
  recommendation_reason?: string | null;
  is_same_campus?: boolean | null;
  is_related_campus?: boolean | null;
  is_same_major?: boolean | null;
  is_same_year?: boolean | null;
  is_verified?: boolean | null;
};

export type DiscoveryReasonBadge = {
  key:
    | "same_campus"
    | "social_relevance"
    | "same_major"
    | "same_year"
    | "verified_profile"
    | "active_recently";
  label: string;
  icon: keyof typeof MaterialIcons.glyphMap;
};

export function getDiscoveryReasonBadge(
  profile?: DiscoveryReasonProfileLike | null
): DiscoveryReasonBadge | null {
  if (!profile) {
    return null;
  }

  const recommendationReason = String(profile.recommendation_reason || "")
    .trim()
    .toLowerCase();

  if (profile.is_same_campus || recommendationReason === "same_campus") {
    return {
      key: "same_campus",
      label: "Same campus 🎓",
      icon: "school",
    };
  }

  if (profile.is_related_campus || recommendationReason === "mutual_interest") {
    return {
      key: "social_relevance",
      label: "You may know them 👀",
      icon: "visibility",
    };
  }

  if (profile.is_same_major) {
    return {
      key: "same_major",
      label: "Same major 📚",
      icon: "menu-book",
    };
  }

  if (profile.is_same_year) {
    return {
      key: "same_year",
      label: "Same year ✨",
      icon: "auto-awesome",
    };
  }

  if (recommendationReason === "verified_profile" || profile.is_verified) {
    return {
      key: "verified_profile",
      label: "Verified profile ✅",
      icon: "verified",
    };
  }

  if (
    recommendationReason === "active_recently" ||
    recommendationReason === "premium_active"
  ) {
    return {
      key: "active_recently",
      label: "Active lately ⚡",
      icon: "bolt",
    };
  }

  return null;
}
