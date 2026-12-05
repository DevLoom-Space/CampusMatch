import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  InteractionManager,
  useWindowDimensions,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { SolidSurface } from "@/components/ui/solid-surface";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { VerifiedBadge } from "@/components/ui/verified-badge";
import { AppPalette, DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT, SCREEN_TINT_PROFILE, SCREEN_BORDER_PROFILE } from "@/constants/palette";
import { ProfilePhotoEditorModal } from "@/components/profile-editor/profile-photo-editor-modal";
import { useAuthStore } from "@/src/api/store/authStore";
import { useNotificationBadgeStore } from "@/src/notifications/notification-badge-store";
import { getMe } from "@/src/api/auth";
import {
  createProfilePhoto,
  getProfile,
  updateProfile,
  uploadProfileMedia,
} from "@/src/api/profile";
import { getFollowers, getFollowing } from "@/src/api/discovery";
import { formatCount, formatStatLabel } from "@/src/profile/format-profile-stat";
import { usernameGlowStyle } from "@/src/profile/username-style";
import { formatHandle } from "@/src/profile/format-handle";

const COLORS = {
  primary: AppPalette.brand.primary,
  primaryStrong: AppPalette.brand.primaryDark,
  accent: AppPalette.brand.accentPurple,
  text: AppPalette.text.primary,
  lightText: AppPalette.text.secondary,
  border: AppPalette.neutral.borderSubtle,
  surface: AppPalette.background.surfaceSoft,
  surfaceStrong: AppPalette.background.surfaceSolid,
  success: AppPalette.state.success,
};
const TAB_FOCUS_REFRESH_MIN_INTERVAL_MS = 15000;
const PROFILE_HEADER_AVATAR_SIZE = 116;
const PROFILE_HEADER_COLLAPSED_AVATAR_SIZE = 40;
const PROFILE_HEADER_AVATAR_DOCK_TOP = 178;
const PROFILE_HEADER_COLLAPSED_LEFT = 16;

const LAYERED_CARD_RADIUS = 15;
const LAYERED_CARD_SHADOW = {
  shadowColor: "#000",
  shadowOpacity: 0.04,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 3 },
  elevation: 2,
} as const;

type UserProfile = {
  id: string;
  user_id?: string;
  username?: string | null;
  display_handle?: string | null;
  handle?: string | null;
  full_name: string;
  bio: string;
  major: string;
  year_of_study: string;
  gender: string;
  interests?: string;
  hobbies?: string;
  height_cm?: number | null;
  avatar_image_url?: string;
  cover_image_url?: string;
  photos?: { id: string; image_url: string }[];
};

type SettingKey =
  | "campus"
  | "account"
  | "privacy"
  | "language"
  | "help"
  | "invite"
  | "updates"
  | "subscription";

type Tone = "pink" | "purple" | "blue" | "green" | "gold";

type ListRowProps = {
  icon: keyof typeof MaterialIcons.glyphMap;
  title: string;
  subtitle?: string;
  onPress: () => void;
  tone?: Tone;
  showDivider?: boolean;
};

function getMediaPath(value?: string | null) {
  if (!value) return "";
  try {
    return new URL(value, "http://localhost").pathname;
  } catch {
    return value;
  }
}

function isSameMediaAsset(left?: string | null, right?: string | null) {
  if (!left || !right) return false;
  const leftPath = getMediaPath(left);
  const rightPath = getMediaPath(right);
  if (leftPath && rightPath) {
    return leftPath === rightPath;
  }
  return left === right;
}

function getToneStyles(tone: Tone) {
  switch (tone) {
    case "purple":
      return {
        chipBackground: AppPalette.brand.primarySoft,
        chipBorder: "rgba(108, 92, 231, 0.26)",
        iconColor: AppPalette.brand.accentPurple,
      };
    case "blue":
      return {
        chipBackground: AppPalette.accent.sky,
        chipBorder: "rgba(125, 211, 252, 0.52)",
        iconColor: AppPalette.anchor.dark,
      };
    case "green":
      return {
        chipBackground: "rgba(22, 163, 74, 0.12)",
        chipBorder: "rgba(22, 163, 74, 0.24)",
        iconColor: AppPalette.state.success,
      };
    case "gold":
      return {
        chipBackground: AppPalette.accent.lilac,
        chipBorder: AppPalette.accent.lavender,
        iconColor: AppPalette.anchor.dark,
      };
    case "pink":
    default:
      return {
        chipBackground: "rgba(79, 70, 229, 0.12)",
        chipBorder: "rgba(129, 140, 248, 0.34)",
        iconColor: AppPalette.brand.primary,
      };
  }
}

function MeSectionHeading({
  eyebrow,
  title,
  rightAccessory,
}: {
  eyebrow?: string;
  title: string;
  rightAccessory?: React.ReactNode;
}) {
  return (
    <View style={styles.sectionHeadingRow}>
      <View style={styles.sectionHeadingTextBlock}>
        {eyebrow ? <Text style={styles.sectionEyebrow}>{eyebrow}</Text> : null}
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {rightAccessory}
    </View>
  );
}

function MeInlineStat({
  label,
  value,
  icon,
  onPress,
}: {
  label: string;
  value: number;
  icon: keyof typeof MaterialIcons.glyphMap;
  onPress?: () => void;
}) {
  const content = (
    <>
      <Text style={styles.inlineStatNumber}>{value}</Text>
      <View style={styles.inlineStatMeta}>
        <MaterialIcons name={icon} size={14} color={COLORS.accent} />
        <Text style={styles.inlineStatLabel}>{label}</Text>
      </View>
    </>
  );

  if (onPress) {
    return (
      <Pressable
        style={styles.inlineStat}
        onPress={onPress}
        accessible
        accessibilityRole="button"
        accessibilityLabel={formatCount(value, label, label)}
      >
        {content}
      </Pressable>
    );
  }

  return (
    <View
      style={styles.inlineStat}
      accessible
      accessibilityLabel={formatCount(value, label, label)}
    >
      {content}
    </View>
  );
}

function MeListRow({
  icon,
  title,
  subtitle,
  onPress,
  tone = "pink",
  showDivider = false,
}: ListRowProps) {
  const toneStyles = getToneStyles(tone);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.listRow,
        showDivider && styles.listRowDivider,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.listRowLeft}>
        <View
          style={[
            styles.listRowIconWrap,
            {
              backgroundColor: toneStyles.chipBackground,
              borderColor: toneStyles.chipBorder,
            },
          ]}
        >
          <MaterialIcons name={icon} size={17} color={toneStyles.iconColor} />
        </View>
        <View style={styles.listRowTextWrap}>
          <Text style={styles.listRowTitle}>{title}</Text>
          {subtitle ? <Text style={styles.listRowSubtitle}>{subtitle}</Text> : null}
        </View>
      </View>
      <MaterialIcons name="chevron-right" size={18} color="#A090AE" />
    </Pressable>
  );
}

export default function ProfileScreen() {
  const clearTokens = useAuthStore((state) => state.clearTokens);
  const clearNotificationState = useNotificationBadgeStore((state) => state.clearNotificationState);
  const insets = useSafeAreaInsets();
  const { width: viewportWidth } = useWindowDimensions();


  const statsAnim = useRef(new Animated.Value(0)).current;
  const heroAnim = useRef(new Animated.Value(0)).current;
  const actionsAnim = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<ScrollView | null>(null);
  const lastFocusRefreshAtRef = useRef(0);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [followers, setFollowers] = useState(0);
  const [following, setFollowing] = useState(0);
  const [uploading, setUploading] = useState<"profile" | "cover" | null>(null);
  const [pendingCoverUri, setPendingCoverUri] = useState<string | null>(null);
  const [pendingProfileUri, setPendingProfileUri] = useState<string | null>(null);
  const [localCoverPreviewUri, setLocalCoverPreviewUri] = useState<string | null>(null);
  const [localProfilePreviewUri, setLocalProfilePreviewUri] = useState<string | null>(null);
  const [coverImageFailed, setCoverImageFailed] = useState(false);
  const [profileImageFailed, setProfileImageFailed] = useState(false);
  const [profileEditorUri, setProfileEditorUri] = useState<string | null>(null);
  const [showProfileEditor, setShowProfileEditor] = useState(false);
  const [coverEditorUri, setCoverEditorUri] = useState<string | null>(null);
  const [showCoverEditor, setShowCoverEditor] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [isCampusVerified, setIsCampusVerified] = useState(false);
  const [isPremium, setIsPremium] = useState(false);
  const [campusName, setCampusName] = useState<string | null>(null);
  const [fullNameInput, setFullNameInput] = useState("");
  const [bioInput, setBioInput] = useState("");
  const [majorInput, setMajorInput] = useState("");
  const [yearInput, setYearInput] = useState("");
  const [interestsInput, setInterestsInput] = useState("");
  const [hobbiesInput, setHobbiesInput] = useState("");
  const [heightInput, setHeightInput] = useState("");
  const scrollY = useRef(new Animated.Value(0)).current;

  const collapsedAvatarScale = PROFILE_HEADER_COLLAPSED_AVATAR_SIZE / PROFILE_HEADER_AVATAR_SIZE;
  const avatarTargetTranslateX =
    PROFILE_HEADER_COLLAPSED_LEFT + PROFILE_HEADER_COLLAPSED_AVATAR_SIZE / 2 - viewportWidth / 2;
  const avatarTargetTranslateY =
    insets.top + 28 - (PROFILE_HEADER_AVATAR_DOCK_TOP + PROFILE_HEADER_AVATAR_SIZE / 2);

  const collapsedHeaderOpacity = scrollY.interpolate({
    inputRange: [0, 68, 138],
    outputRange: [0, 0.55, 1],
    extrapolate: "clamp",
  });
  const collapsedHeaderTranslateY = scrollY.interpolate({
    inputRange: [0, 138],
    outputRange: [-10, 0],
    extrapolate: "clamp",
  });
  const avatarTranslateX = scrollY.interpolate({
    inputRange: [0, 160],
    outputRange: [0, avatarTargetTranslateX],
    extrapolate: "clamp",
  });
  const avatarTranslateY = scrollY.interpolate({
    inputRange: [0, 160],
    outputRange: [0, avatarTargetTranslateY],
    extrapolate: "clamp",
  });
  const avatarScale = scrollY.interpolate({
    inputRange: [0, 160],
    outputRange: [1, collapsedAvatarScale],
    extrapolate: "clamp",
  });
  const infoOpacity = scrollY.interpolate({
    inputRange: [0, 82, 150],
    outputRange: [1, 0.32, 0],
    extrapolate: "clamp",
  });
  const infoTranslateY = scrollY.interpolate({
    inputRange: [0, 150],
    outputRange: [0, -20],
    extrapolate: "clamp",
  });
  const collapsedTitleOpacity = scrollY.interpolate({
    inputRange: [0, 78, 140],
    outputRange: [0, 0.5, 1],
    extrapolate: "clamp",
  });
  const collapsedTitleTranslateY = scrollY.interpolate({
    inputRange: [0, 140],
    outputRange: [4, 0],
    extrapolate: "clamp",
  });

  const fetchProfile = useCallback(async (showLoader: boolean = true) => {
    try {
      if (showLoader) setLoading(true);

      const [profileData, meData] = await Promise.all([getProfile(), getMe()]);
      setProfile(profileData);
      setIsCampusVerified(!!meData.is_verified);
      setIsPremium(!!meData.is_premium);
      setCampusName(meData.campus || null);

      if (!profileData.user_id) {
        setFollowers(0);
        setFollowing(0);
        return;
      }

      const [followersData, followingData] = await Promise.all([
        getFollowers(profileData.user_id),
        getFollowing(profileData.user_id),
      ]);

      setFollowers(followersData.count || 0);
      setFollowing(followingData.count || 0);
    } catch (err: any) {
      console.log("PROFILE ERROR:", err?.response?.data || err.message);
    } finally {
      if (showLoader) setLoading(false);
    }
  }, []);

  useEffect(() => {
    lastFocusRefreshAtRef.current = Date.now();
    void fetchProfile(true);
  }, [fetchProfile]);

  useEffect(() => {
    Animated.stagger(90, [
      Animated.timing(heroAnim, {
        toValue: 1,
        duration: 360,
        useNativeDriver: true,
      }),
      Animated.timing(statsAnim, {
        toValue: 1,
        duration: 360,
        useNativeDriver: true,
      }),
      Animated.timing(actionsAnim, {
        toValue: 1,
        duration: 360,
        useNativeDriver: true,
      }),
    ]).start();
  }, [actionsAnim, heroAnim, statsAnim]);

  useEffect(() => {
    if (!profile) return;
    setFullNameInput(profile.full_name || "");
    setBioInput(profile.bio || "");
    setMajorInput(profile.major || "");
    setYearInput(profile.year_of_study || "");
    setInterestsInput(profile.interests || "");
    setHobbiesInput(profile.hobbies || "");
    setHeightInput(profile.height_cm ? String(profile.height_cm) : "");
  }, [profile]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchProfile(false);
    setRefreshing(false);
  }, [fetchProfile]);

  useFocusEffect(
    useCallback(() => {
      const now = Date.now();
      if (now - lastFocusRefreshAtRef.current <= TAB_FOCUS_REFRESH_MIN_INTERVAL_MS) {
        return undefined;
      }

      lastFocusRefreshAtRef.current = now;
      const refreshTask = InteractionManager.runAfterInteractions(() => {
        void fetchProfile(false);
      });
      return () => {
        refreshTask.cancel();
      };
    }, [fetchProfile])
  );

  const handleLogout = useCallback(() => {
    clearNotificationState();
    clearTokens();
    router.replace("/login");
  }, [clearNotificationState, clearTokens]);

  const handleSettingPress = useCallback(
    (key: SettingKey) => {
      switch (key) {
        case "privacy":
          router.push("/settings/privacy-controls");
          return;
        case "account":
          router.push("/settings/account");
          return;
        case "subscription":
          router.push("/settings/subscription" as any);
          return;
        case "campus":
          router.push({
            pathname: "/settings/campus-verified",
            params: {
              verified: isCampusVerified ? "1" : "0",
              campus: campusName || "",
            },
          } as any);
          return;
        case "language":
          router.push("/settings/language");
          return;
        case "help":
          router.push("/settings/help-feedback");
          return;
        case "invite":
          router.push("/settings/invite-contact");
          return;
        case "updates":
          router.push("/settings/app-updates");
          return;
        default:
          return;
      }
    },
    [campusName, isCampusVerified]
  );

  const handleSaveDetails = useCallback(async () => {
    if (!fullNameInput.trim()) {
      Alert.alert("Missing name", "Full name is required.");
      return;
    }

    const parsedHeight = heightInput.trim() ? Number(heightInput.trim()) : null;
    if (parsedHeight !== null && Number.isNaN(parsedHeight)) {
      Alert.alert("Invalid height", "Height must be a number in centimeters.");
      return;
    }

    try {
      setSavingProfile(true);
      const updated = await updateProfile({
        full_name: fullNameInput.trim(),
        bio: bioInput.trim(),
        major: majorInput.trim(),
        year_of_study: yearInput.trim(),
        interests: interestsInput.trim(),
        hobbies: hobbiesInput.trim(),
        height_cm: parsedHeight,
      });
      setProfile(updated);
      Alert.alert("Saved", "Your profile details have been updated.");
    } catch (err: any) {
      Alert.alert(
        "Update failed",
        err?.response?.data?.detail || "Could not update profile details."
      );
    } finally {
      setSavingProfile(false);
    }
  }, [
    bioInput,
    fullNameInput,
    heightInput,
    hobbiesInput,
    interestsInput,
    majorInput,
    yearInput,
  ]);

  const pickImageAndUpload = useCallback(
    async (kind: "profile" | "cover") => {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission needed", "Allow photo access to update your profile media.");
        return;
      }

      const pickerResult = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 0.9,
      });

      if (pickerResult.canceled || !pickerResult.assets?.length) {
        return;
      }

      const localUri = pickerResult.assets[0].uri;
      if (kind === "profile") {
        setProfileEditorUri(localUri);
        setShowProfileEditor(true);
        return;
      }

      setCoverEditorUri(localUri);
      setShowCoverEditor(true);
    },
    []
  );

  const handleSaveProfilePhoto = useCallback(
    async (localUri: string) => {
      let uploadedUrl: string | null = null;
      try {
        setUploading("profile");
        setPendingProfileUri(localUri);
        setLocalProfilePreviewUri(localUri);
        setProfileImageFailed(false);

        const uploaded = await uploadProfileMedia({
          uri: localUri,
          name: `profile-${Date.now()}.jpg`,
          type: "image/jpeg",
        });
        uploadedUrl = uploaded.url;

        const createdPhoto = await createProfilePhoto({
          image_url: uploaded.url,
          is_primary: true,
        });
        const updatedProfile = await updateProfile({ avatar_image_url: uploaded.url });

        setProfile({
          ...updatedProfile,
          avatar_image_url: uploaded.url,
          photos: [
            { id: createdPhoto.id, image_url: createdPhoto.image_url },
            ...(updatedProfile.photos || []).filter((photo) => photo.id !== createdPhoto.id),
          ],
        });

        setShowProfileEditor(false);
        setProfileEditorUri(null);
      } catch (err: any) {
        if (uploadedUrl) {
          try {
            const recoveredProfile = await getProfile();
            const recoveredAvatar =
              recoveredProfile.avatar_image_url ||
              recoveredProfile.photos?.[0]?.image_url ||
              null;

            if (isSameMediaAsset(recoveredAvatar, uploadedUrl)) {
              setProfile(recoveredProfile);
              setShowProfileEditor(false);
              setProfileEditorUri(null);
              return;
            }
          } catch {
            // Fall through to the user-facing error if verification fails.
          }
        }

        if (__DEV__) {
          console.log("[profile] avatar upload failed", {
            error: err?.response?.data || err?.message || err,
          });
        }
        Alert.alert(
          "Upload failed",
          err?.response?.data?.detail || "Could not update your photo right now."
        );
        throw err;
      } finally {
        setUploading(null);
        setPendingProfileUri(null);
      }
    },
    []
  );

  const handleSaveCoverPhoto = useCallback(
    async (localUri: string) => {
      let uploadedUrl: string | null = null;
      try {
        setUploading("cover");
        setPendingCoverUri(localUri);
        setLocalCoverPreviewUri(localUri);
        setCoverImageFailed(false);

        const uploaded = await uploadProfileMedia({
          uri: localUri,
          name: `cover-${Date.now()}.jpg`,
          type: "image/jpeg",
        });
        uploadedUrl = uploaded.url;

        const updatedProfile = await updateProfile({ cover_image_url: uploaded.url });

        setProfile({
          ...updatedProfile,
          cover_image_url: uploaded.url,
        });

        setShowCoverEditor(false);
        setCoverEditorUri(null);
      } catch (err: any) {
        if (uploadedUrl) {
          try {
            const recoveredProfile = await getProfile();
            if (isSameMediaAsset(recoveredProfile.cover_image_url, uploadedUrl)) {
              setProfile(recoveredProfile);
              setShowCoverEditor(false);
              setCoverEditorUri(null);
              return;
            }
          } catch {
            // Fall through to the user-facing error if verification fails.
          }
        }

        if (__DEV__) {
          console.log("[profile] cover upload failed", {
            error: err?.response?.data || err?.message || err,
          });
        }
        Alert.alert(
          "Upload failed",
          err?.response?.data?.detail || "Could not update your cover right now."
        );
        throw err;
      } finally {
        setUploading(null);
        setPendingCoverUri(null);
      }
    },
    []
  );

  if (loading) {
    return (
      <View style={styles.screenRoot}>
        <LinearGradient
          colors={[DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={[styles.loadingContainer, { zIndex: 1 }]}>
          <ActivityIndicator size="large" color={COLORS.primary} />
        </View>
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={styles.screenRoot}>
        <LinearGradient
          colors={[DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={[styles.errorContainer, { zIndex: 1 }]}>
          <MaterialIcons name="error-outline" size={64} color={COLORS.primary} />
          <Text style={styles.errorText}>Failed to load profile</Text>
        </View>
      </View>
    );
  }

  const remotePrimaryPhoto = profile.photos?.[0]?.image_url || profile.avatar_image_url || null;
  const remoteCoverPhoto = profile.cover_image_url || null;
  const primaryPhoto =
    pendingProfileUri ||
    (!profileImageFailed ? remotePrimaryPhoto : null) ||
    localProfilePreviewUri;
  const coverPhoto =
    pendingCoverUri ||
    (!coverImageFailed ? remoteCoverPhoto : null) ||
    localCoverPreviewUri;
  const profileMetaLine = [profile.major, profile.year_of_study, campusName]
    .filter(Boolean)
    .join(" / ");
  const bioText =
    profile.bio?.trim() || "Add a short bio so your campus vibe feels instantly recognizable.";
  const explicitHandle = [
    profile.username,
    formatHandle(profile.display_handle, profile.username),
    profile.handle,
  ].find((value) => typeof value === "string" && value.trim());
  const displayHandle = (() => {
    if (explicitHandle) {
      const normalizedExplicitHandle = explicitHandle
        .trim()
        .replace(/^@+/, "")
        .toLowerCase()
        .replace(/[^a-z0-9._]/g, "");

      return normalizedExplicitHandle ? `@${normalizedExplicitHandle}` : null;
    }

    const normalizedFullName = (profile.full_name || "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9\s._-]/g, "")
      .replace(/[\s_-]+/g, ".")
      .replace(/\.{2,}/g, ".")
      .replace(/^\.|\.$/g, "");

    return normalizedFullName ? `@${normalizedFullName}` : null;
  })();

  return (
    <View style={styles.screenRoot}>
      <LinearGradient
        colors={[DYNAMIC_MESH_TOP_LEFT, DYNAMIC_MESH_BOTTOM_RIGHT]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFillObject}
      />
      <View style={[styles.container, { zIndex: 1 }]}>
          <Animated.ScrollView
            ref={scrollRef}
            showsVerticalScrollIndicator={false}
            contentInsetAdjustmentBehavior="never"
            scrollEventThrottle={16}
            contentContainerStyle={{
              paddingTop: 0,
              paddingBottom: Math.max(insets.bottom + 84, 104),
              paddingHorizontal: 16,
            }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={COLORS.primary}
              />
            }
            onScroll={Animated.event(
              [{ nativeEvent: { contentOffset: { y: scrollY } } }],
              { useNativeDriver: true }
            )}
          >
          <Animated.View
            style={{
              opacity: heroAnim,
              transform: [
                {
                  translateY: heroAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [16, 0],
                  }),
                },
              ],
            }}
          >
            <View style={styles.identitySection}>
              <View style={styles.identityHeaderSurface}>
                {coverPhoto ? (
                  <Image
                    source={{ uri: coverPhoto }}
                    style={styles.identityBackgroundImage}
                    resizeMode="cover"
                    onLoad={() => {
                      if (coverPhoto === remoteCoverPhoto) {
                        setCoverImageFailed(false);
                        setLocalCoverPreviewUri(null);
                      }
                    }}
                    onError={() => {
                      if (__DEV__) {
                        console.log("[profile] cover image failed", {
                          coverPhoto,
                          remoteCoverPhoto,
                        });
                      }
                      if (coverPhoto === remoteCoverPhoto) {
                        setCoverImageFailed(true);
                      }
                    }}
                  />
                ) : (
                  <LinearGradient
                    colors={[
                      "rgba(255,216,231,0.96)",
                      "rgba(247,229,255,0.95)",
                      "rgba(228,240,255,0.94)",
                    ]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.identityBackgroundFallback}
                  />
                )}
                <LinearGradient
                  colors={[
                    "rgba(0,0,0,0.16)",
                    "rgba(22,10,35,0.24)",
                    "rgba(0,0,0,0.56)",
                  ]}
                  start={{ x: 0.5, y: 0 }}
                  end={{ x: 0.5, y: 1 }}
                  style={styles.identityMediaOverlay}
                />
                <LinearGradient
                  colors={[
                    "rgba(255,255,255,0.05)",
                    "rgba(244,206,236,0.04)",
                    "rgba(255,255,255,0)",
                  ]}
                  start={{ x: 0.12, y: 0 }}
                  end={{ x: 0.88, y: 0.92 }}
                  style={styles.identityGlow}
                />

                <Animated.View
                  style={[
                    styles.identityContent,
                    {
                      opacity: collapsedTitleOpacity,
                      transform: [{ translateY: collapsedTitleTranslateY }],
                    },
                    { paddingTop: Math.max(insets.top + 14, 30) },
                  ]}
                >
                  <View style={styles.identityHeaderRow}>
                    <View>
                      <Text style={styles.cardEyebrow}>Campus Identity</Text>
                      <Text style={styles.meTitle}>Me</Text>
                    </View>
                  </View>
                </Animated.View>

                <Pressable
                  onPress={() => void pickImageAndUpload("cover")}
                  style={({ pressed }) => [
                    styles.utilityButton,
                    styles.coverCameraButton,
                    pressed && styles.pressed,
                  ]}
                >
                  {uploading === "cover" ? (
                    <ActivityIndicator size="small" color={COLORS.text} />
                  ) : (
                    <MaterialIcons name="photo-camera" size={18} color={COLORS.text} />
                  )}
                </Pressable>
              </View>

              <Animated.View
                style={[
                  styles.identityAvatarDock,
                  {
                    transform: [
                      { scale: avatarScale },
                      { translateX: avatarTranslateX },
                      { translateY: avatarTranslateY },
                    ],
                  },
                ]}
                pointerEvents="box-none"
              >
                <View style={styles.avatarColumn}>
                  <View style={styles.avatarWrap}>
                    <LinearGradient
                      colors={["#D7ACFF", "#F6A3CF", "#FFF7FB"]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.avatarRing}
                    >
                      {primaryPhoto ? (
                        <Image
                          source={{ uri: primaryPhoto }}
                          style={styles.profilePhoto}
                          onLoad={() => {
                            if (primaryPhoto === remotePrimaryPhoto) {
                              setProfileImageFailed(false);
                              setLocalProfilePreviewUri(null);
                            }
                          }}
                          onError={() => {
                            if (__DEV__) {
                              console.log("[profile] avatar image failed", {
                                primaryPhoto,
                                remotePrimaryPhoto,
                              });
                            }
                            if (primaryPhoto === remotePrimaryPhoto) {
                              setProfileImageFailed(true);
                            }
                          }}
                        />
                      ) : (
                        <View style={[styles.profilePhoto, styles.photoPlaceholder]}>
                          <MaterialIcons name="person" size={54} color="#B29CC0" />
                        </View>
                      )}
                    </LinearGradient>

                    <Pressable
                      onPress={() => void pickImageAndUpload("profile")}
                      style={({ pressed }) => [
                        styles.profileEditButton,
                        pressed && styles.pressed,
                      ]}
                    >
                      {uploading === "profile" ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <MaterialIcons name="edit" size={15} color="#FFFFFF" />
                      )}
                    </Pressable>
                  </View>
                </View>
              </Animated.View>

              <Animated.View
                style={[
                  styles.identityInfoSection,
                  {
                    opacity: infoOpacity,
                    transform: [{ translateY: infoTranslateY }],
                  },
                ]}
              >
                <View style={styles.identityInfoInner}>
                  <View style={styles.identityTextBlock}>
                    <View style={styles.nameBadgeRow}>
                      <Text style={styles.fullName}>{profile.full_name}</Text>
                      {isCampusVerified ? <VerifiedBadge variant="campus" size={18} /> : null}
                      {isPremium ? <VerifiedBadge variant="premium" size={18} /> : null}
                    </View>

                    {displayHandle ? (
                      <Text style={styles.userHandle} numberOfLines={1}>
                        {displayHandle}
                      </Text>
                    ) : null}
                    {profileMetaLine ? <Text style={styles.metaLine}>{profileMetaLine}</Text> : null}
                    <Text style={styles.bioText}>{bioText}</Text>
                  </View>

                  <Animated.View
                    style={[
                      styles.identityStatsSection,
                      {
                        opacity: statsAnim,
                        transform: [
                          {
                            translateY: statsAnim.interpolate({
                              inputRange: [0, 1],
                              outputRange: [12, 0],
                            }),
                          },
                        ],
                      },
                    ]}
                  >
                    <View style={styles.identityStatsDivider} />
                    <View style={styles.statsInlineRow}>
                      <MeInlineStat
                        label={formatStatLabel(followers, "Follower", "Followers")}
                        value={followers}
                        icon="groups-2"
                        onPress={() => {
                          if (!profile?.user_id) return;
                          router.push({
                            pathname: "/follow-list",
                            params: {
                              type: "followers",
                            },
                          });
                        }}
                      />
                      <View style={styles.statsInlineDivider} />
                      <MeInlineStat
                        label={formatStatLabel(following, "Following", "Following")}
                        value={following}
                        icon="favorite-border"
                        onPress={() => {
                          if (!profile?.user_id) return;
                          router.push({
                            pathname: "/follow-list",
                            params: {
                              type: "following",
                            },
                          });
                        }}
                      />
                    </View>
                  </Animated.View>
                </View>
              </Animated.View>
            </View>
          </Animated.View>

          <Animated.View
            style={{
              opacity: actionsAnim,
              transform: [
                {
                  translateY: actionsAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [16, 0],
                  }),
                },
              ],
            }}
          >
            <View style={[styles.sectionBlock, styles.sectionBlockFirst]}>
              <MeSectionHeading
                eyebrow="Profile Details"
                title="Edit your info"
                rightAccessory={
                  <Pressable
                    onPress={() => setEditOpen((prev) => !prev)}
                    style={({ pressed }) => [
                      styles.sectionChipButton,
                      pressed && styles.pressed,
                    ]}
                  >
                    <MaterialIcons
                      name={editOpen ? "expand-less" : "edit"}
                      size={16}
                      color={COLORS.accent}
                    />
                    <Text style={styles.sectionChipButtonText}>
                      {editOpen ? "Collapse" : "Edit"}
                    </Text>
                  </Pressable>
                }
              />

              {editOpen ? (
                <View style={styles.formCard}>
                  <Text style={styles.fieldLabel}>Full name</Text>
                  <TextInput
                    style={styles.fieldInput}
                    value={fullNameInput}
                    onChangeText={setFullNameInput}
                    placeholder="Your full name"
                    placeholderTextColor={COLORS.lightText}
                  />

                  <Text style={styles.fieldLabel}>Bio</Text>
                  <TextInput
                    style={[styles.fieldInput, styles.fieldInputMultiline]}
                    value={bioInput}
                    onChangeText={setBioInput}
                    placeholder="Tell people about yourself"
                    placeholderTextColor={COLORS.lightText}
                    multiline
                  />

                  <Text style={styles.fieldLabel}>Course / major</Text>
                  <TextInput
                    style={styles.fieldInput}
                    value={majorInput}
                    onChangeText={setMajorInput}
                    placeholder="Course or major"
                    placeholderTextColor={COLORS.lightText}
                  />

                  <Text style={styles.fieldLabel}>Year of study</Text>
                  <TextInput
                    style={styles.fieldInput}
                    value={yearInput}
                    onChangeText={setYearInput}
                    placeholder="Year 1, Year 2..."
                    placeholderTextColor={COLORS.lightText}
                  />

                  <Text style={styles.fieldLabel}>Interests</Text>
                  <TextInput
                    style={styles.fieldInput}
                    value={interestsInput}
                    onChangeText={setInterestsInput}
                    placeholder="tech, travel, fitness..."
                    placeholderTextColor={COLORS.lightText}
                  />

                  <Text style={styles.fieldLabel}>Hobbies</Text>
                  <TextInput
                    style={styles.fieldInput}
                    value={hobbiesInput}
                    onChangeText={setHobbiesInput}
                    placeholder="Your hobbies"
                    placeholderTextColor={COLORS.lightText}
                  />

                  <Text style={styles.fieldLabel}>Height (cm)</Text>
                  <TextInput
                    style={styles.fieldInput}
                    value={heightInput}
                    onChangeText={setHeightInput}
                    placeholder="e.g. 175"
                    placeholderTextColor={COLORS.lightText}
                    keyboardType="number-pad"
                  />

                  <Pressable
                    onPress={() => void handleSaveDetails()}
                    disabled={savingProfile}
                    style={({ pressed }) => [
                      styles.saveButton,
                      pressed && styles.pressed,
                      savingProfile && styles.buttonDisabled,
                    ]}
                  >
                    {savingProfile ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <MaterialIcons name="check" size={18} color="#FFFFFF" />
                        <Text style={styles.saveButtonText}>Save changes</Text>
                      </>
                    )}
                  </Pressable>
                </View>
              ) : (
                <Text style={styles.collapsedHint}>
                  Keep your bio, hobbies, and campus details fresh so your public profile feels complete.
                </Text>
              )}
            </View>

            <View style={styles.sectionBlock}>
              <MeSectionHeading eyebrow="Quick Actions" title="Jump back in" />
              <View style={styles.listGroup}>
                <MeListRow
                  icon="chat-bubble-outline"
                  title="My Chats"
                  subtitle="Pick up your conversations"
                  tone="purple"
                  onPress={() => router.push("/(tabs)/chat" as any)}
                />
                <MeListRow
                  icon="favorite-outline"
                  title="Feed & Matches"
                  subtitle="Catch up on likes and campus moments"
                  tone="pink"
                  showDivider
                  onPress={() => router.push("/(tabs)/home" as any)}
                />
                <MeListRow
                  icon="dynamic-feed"
                  title="My Posts"
                  subtitle="Manage your posts and activity"
                  tone="blue"
                  onPress={() => router.push("/my-posts" as any)}
                />
                <MeListRow
                  icon="bookmark"
                  title="Bookmarks"
                  subtitle="View and manage your saved posts"
                  tone="purple"
                  showDivider
                  onPress={() => router.push("/bookmarks" as any)}
                />
              </View>
            </View>

            <View style={styles.sectionBlock}>
              <MeSectionHeading eyebrow="Settings" title="Account and app" />
              <View style={styles.listGroup}>
                <MeListRow
                  icon="verified-user"
                  title="Campus Verified"
                  subtitle={
                    isCampusVerified
                      ? `Verified${campusName ? ` / ${campusName}` : ""}`
                      : "Not verified yet"
                  }
                  tone="purple"
                  onPress={() => handleSettingPress("campus")}
                />
                <MeListRow
                  icon="manage-accounts"
                  title="Account"
                  subtitle="Profile, sign-in, and security details"
                  tone="blue"
                  showDivider
                  onPress={() => handleSettingPress("account")}
                />
                <MeListRow
                  icon="workspace-premium"
                  title="Account Plan"
                  subtitle={isPremium ? "Premium plan" : "Free plan"}
                  tone="gold"
                  showDivider
                  onPress={() => handleSettingPress("subscription")}
                />
                <MeListRow
                  icon="privacy-tip"
                  title="Privacy"
                  subtitle="Visibility, blocks, and controls"
                  tone="green"
                  showDivider
                  onPress={() => handleSettingPress("privacy")}
                />
                <MeListRow
                  icon="language"
                  title="App Language"
                  subtitle="Language preferences"
                  tone="purple"
                  showDivider
                  onPress={() => handleSettingPress("language")}
                />
                <MeListRow
                  icon="help-outline"
                  title="Help and feedback"
                  subtitle="Support, ideas, and bug reports"
                  tone="blue"
                  showDivider
                  onPress={() => handleSettingPress("help")}
                />
                <MeListRow
                  icon="person-add-alt-1"
                  title="Invite Contact"
                  subtitle="Bring a friend into the vibe"
                  tone="pink"
                  showDivider
                  onPress={() => handleSettingPress("invite")}
                />
                <MeListRow
                  icon="system-update-alt"
                  title="App Updates"
                  subtitle="What is new in CampusMatch"
                  tone="green"
                  showDivider
                  onPress={() => handleSettingPress("updates")}
                />
              </View>

              <Pressable
                onPress={handleLogout}
                style={({ pressed }) => [
                  styles.logoutButton,
                  pressed && styles.pressed,
                ]}
              >
                <MaterialIcons name="logout" size={20} color={COLORS.primaryStrong} />
                <Text style={styles.logoutText}>Log out</Text>
              </Pressable>
            </View>
          </Animated.View>
          </Animated.ScrollView>
      </View>

      <Animated.View
        pointerEvents="none"
        style={[
          styles.collapsedHeader,
          {
            paddingTop: Math.max(insets.top + 6, 14),
            opacity: collapsedHeaderOpacity,
            transform: [{ translateY: collapsedHeaderTranslateY }],
          },
        ]}
      >
        <SolidSurface style={StyleSheet.absoluteFillObject} />
        <LinearGradient
          colors={["rgba(255,255,255,0.82)", "rgba(255,248,253,0.76)"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={styles.collapsedHeaderInner}>
          <Animated.Text
            numberOfLines={1}
            style={[
              styles.collapsedHeaderTitle,
              {
                opacity: collapsedTitleOpacity,
                transform: [{ translateY: collapsedTitleTranslateY }],
              },
            ]}
          >
            {profile.full_name}
          </Animated.Text>
        </View>
      </Animated.View>

        <ProfilePhotoEditorModal
          visible={showProfileEditor}
          imageUri={profileEditorUri}
          title="Refine your profile photo"
          onCancel={() => {
            if (uploading === "profile") return;
            setShowProfileEditor(false);
            setProfileEditorUri(null);
            setPendingProfileUri(null);
          }}
          onSave={handleSaveProfilePhoto}
        />

        <ProfilePhotoEditorModal
          visible={showCoverEditor}
          imageUri={coverEditorUri}
          title="Refine your cover photo"
          aspectRatio={16 / 9}
          saveLabel="Save Cover"
          onCancel={() => {
            if (uploading === "cover") return;
            setShowCoverEditor(false);
            setCoverEditorUri(null);
            setPendingCoverUri(null);
          }}
          onSave={handleSaveCoverPhoto}
        />
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: "transparent",
    position: "relative",
  },
  container: {
    flex: 1,
    backgroundColor: "transparent",
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  errorContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  errorText: {
    marginTop: 12,
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "700",
  },
  pressed: {
    transform: [{ scale: 0.985 }],
  },
  identitySection: {
    position: "relative",
    marginBottom: 2,
  },
    identityHeaderSurface: {
    position: "relative",
    overflow: "hidden",
    marginHorizontal: -16,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    minHeight: 292,
    backgroundColor: SCREEN_TINT_PROFILE,
    borderWidth: 1,
    borderColor: SCREEN_BORDER_PROFILE,
    zIndex: 2,
    elevation: 4,
  },
  identityBackgroundImage: {
    ...StyleSheet.absoluteFillObject,
    width: undefined,
    height: undefined,
    top: -10,
    left: -8,
    right: -8,
    bottom: -26,
    transform: [{ scale: 1.08 }],
  },
  identityBackgroundFallback: {
    ...StyleSheet.absoluteFillObject,
  },
  identityMediaOverlay: {
    ...StyleSheet.absoluteFillObject,
  },
  identityGlow: {
    ...StyleSheet.absoluteFillObject,
  },
  identityContent: {
    minHeight: 292,
    paddingHorizontal: 18,
    paddingBottom: 22,
  },
  identityHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    marginBottom: 8,
  },
  cardEyebrow: {
    color: "#FFD1E6",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.7,
    textTransform: "uppercase",
    textShadowColor: "rgba(10,5,18,0.28)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  meTitle: {
    color: "#FFFFFF",
    fontSize: 30,
    fontWeight: "800",
    letterSpacing: -0.4,
    textShadowColor: "rgba(10,5,18,0.32)",
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 10,
  },
  utilityButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: "rgba(255,255,255,0.74)",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#C384B0",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 14,
    elevation: 4,
  },
  coverCameraButton: {
    position: "absolute",
    right: 18,
    bottom: 28,
    zIndex: 4,
  },
  identityAvatarDock: {
    position: "absolute",
    top: 178,
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 25,
    elevation: 25,
  },
  identityInfoSection: {
    marginTop: -24,
    zIndex: 1,
  },
  identityInfoInner: {
    paddingTop: 46,
    paddingBottom: 12,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  identityHeroBlock: {
    alignItems: "center",
    marginTop: 8,
    paddingBottom: 8,
  },
  avatarColumn: {
    alignItems: "center",
  },
  avatarWrap: {
    position: "relative",
  },
  avatarRing: {
    width: 116,
    height: 116,
    borderRadius: 58,
    padding: 4,
    shadowColor: "#100717",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.26,
    shadowRadius: 22,
    elevation: 8,
  },
  profilePhoto: {
    width: "100%",
    height: "100%",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.86)",
    backgroundColor: "rgba(255,255,255,0.92)",
  },
  photoPlaceholder: {
    alignItems: "center",
    justifyContent: "center",
  },
  profileEditButton: {
    position: "absolute",
    right: 2,
    bottom: 6,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.primaryStrong,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  activePill: {
    marginTop: 0,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(188,232,214,0.9)",
    backgroundColor: "rgba(248,255,251,0.86)",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    shadowColor: "#7EC9A8",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 3,
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.success,
  },
  activeText: {
    color: "#107B58",
    fontSize: 12,
    fontWeight: "700",
  },
  identityTextBlock: {
    alignItems: "center",
    marginTop: 8,
    paddingHorizontal: 4,
    paddingVertical: 0,
    borderRadius: 0,
    backgroundColor: "transparent",
    borderWidth: 0,
    borderColor: "transparent",
    alignSelf: "stretch",
  },
  nameBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  fullName: {
    color: COLORS.text,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: "800",
    textAlign: "center",
    letterSpacing: -0.35,
    textShadowColor: "rgba(255,255,255,0.08)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  userHandle: {
    marginTop: 3,
    fontSize: 14,
    fontWeight: "800",
    opacity: 0.92,
    ...usernameGlowStyle,
  },
  metaLine: {
    marginTop: 7,
    color: "#5F4E6E",
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
    textAlign: "center",
    textShadowColor: "transparent",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 0,
  },
  bioText: {
    marginTop: 9,
    color: "#3A2A48",
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
    textShadowColor: "transparent",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 0,
  },
  identityStatsSection: {
    width: "100%",
    marginTop: 16,
  },
  identityStatsDivider: {
    height: 1,
    backgroundColor: "rgba(223,207,240,0.64)",
    marginHorizontal: 28,
    marginBottom: 16,
  },
  sectionBlock: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: "rgba(225,208,241,0.72)",
  },
  sectionBlockFirst: {
    marginTop: 10,
    paddingTop: 0,
    borderTopWidth: 0,
  },
  sectionHeadingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
    gap: 12,
  },
  sectionHeadingTextBlock: {
    flex: 1,
    minWidth: 0,
  },
  sectionEyebrow: {
    color: "#9B6CA9",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.7,
    textTransform: "uppercase",
  },
  sectionTitle: {
    marginTop: 4,
    color: COLORS.text,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: "800",
    letterSpacing: -0.25,
  },
  statsInlineRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  statsInlineDivider: {
    width: 1,
    height: 36,
    backgroundColor: "rgba(219,201,236,0.82)",
    marginHorizontal: 14,
  },
  inlineStat: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  inlineStatNumber: {
    color: COLORS.text,
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  inlineStatMeta: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  inlineStatLabel: {
    color: COLORS.lightText,
    fontSize: 12,
    fontWeight: "800",
  },
  sectionChipButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(223,204,237,0.82)",
    backgroundColor: "rgba(255,255,255,0.74)",
  },
  sectionChipButtonText: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: "800",
  },
  collapsedHint: {
    color: COLORS.lightText,
    fontSize: 13,
    lineHeight: 20,
    paddingRight: 8,
  },
  formCard: {
    borderRadius: LAYERED_CARD_RADIUS,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.06)",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    paddingVertical: 14,
    ...LAYERED_CARD_SHADOW,
  },
  fieldLabel: {
    marginTop: 10,
    marginBottom: 6,
    color: "#7C6988",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.15,
  },
  fieldInput: {
    borderWidth: 1,
    borderColor: "rgba(225,206,240,0.88)",
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.84)",
    color: COLORS.text,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
  },
  fieldInputMultiline: {
    minHeight: 88,
    textAlignVertical: "top",
  },
  saveButton: {
    marginTop: 16,
    minHeight: 48,
    borderRadius: 16,
    backgroundColor: COLORS.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  saveButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
  listGroup: {
    borderRadius: LAYERED_CARD_RADIUS,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.06)",
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
    ...LAYERED_CARD_SHADOW,
  },
  collapsedHeader: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    zIndex: 20,
    elevation: 20,
    overflow: "hidden",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(219,201,236,0.42)",
  },
  collapsedHeaderInner: {
    minHeight: 64,
    paddingRight: 16,
    paddingBottom: 12,
    paddingLeft: PROFILE_HEADER_COLLAPSED_LEFT + PROFILE_HEADER_COLLAPSED_AVATAR_SIZE + 12,
    justifyContent: "center",
  },
  collapsedHeaderTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  listRow: {
    minHeight: 66,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  listRowDivider: {
    borderTopWidth: 1,
    borderTopColor: "rgba(234,219,245,0.76)",
  },
  listRowLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  listRowIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  listRowTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  listRowTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  listRowSubtitle: {
    marginTop: 2,
    color: COLORS.lightText,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "600",
  },
  logoutButton: {
    marginTop: 12,
    minHeight: 46,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(249,194,214,0.7)",
    backgroundColor: "rgba(255,243,247,0.72)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  logoutText: {
    color: COLORS.primaryStrong,
    fontSize: 13,
    fontWeight: "800",
  },
  buttonDisabled: {
    opacity: 0.72,
  },
});
