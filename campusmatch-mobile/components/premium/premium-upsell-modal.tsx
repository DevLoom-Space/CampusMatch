import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { SolidSurface } from "@/components/ui/solid-surface";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import Svg, { Circle, Defs, Ellipse, LinearGradient as SvgLinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { getMe } from "@/src/api/auth";
import { getProfile } from "@/src/api/profile";
import { PremiumPlan } from "@/src/subscriptions/plans";

type IconName = keyof typeof MaterialIcons.glyphMap;

export type PremiumUpsellSource =
  | "general"
  | "likes"
  | "who_liked_you"
  | "discovery_limit"
  | "chat_restriction"
  | "chat_tools"
  | "premium_feature"
  | "profile_visitors";

export type PremiumUpsellBenefit = {
  icon?: IconName;
  title: string;
  description?: string;
};

type PremiumUpsellUser = {
  firstName?: string | null;
  fullName?: string | null;
  avatarUrl?: string | null;
  isVerified?: boolean;
  isPremium?: boolean;
};

type PremiumUpsellModalProps = {
  visible: boolean;
  title?: string;
  subtitle?: string;
  benefits?: (PremiumUpsellBenefit | string)[];
  ctaLabel?: string;
  secondaryLabel?: string;
  triggerSource?: PremiumUpsellSource;
  badgeText?: string;
  icon?: IconName;
  user?: PremiumUpsellUser;
  featuredPlan?: PremiumPlan | null;
  allowBackdropClose?: boolean;
  onClose: () => void;
  onSecondaryAction?: () => void;
  onUpgrade: () => void;
  children?: React.ReactNode;
};

const SOURCE_TITLES: Record<PremiumUpsellSource, string[]> = {
  general: [
    "{firstName}, unlock more with Premium ✨",
    "{firstName}, your next best match could be one upgrade away.",
    "Enjoying the vibe? Unlock more with Premium ✨",
  ],
  likes: [
    "{firstName}, see who is already into you.",
    "The right like is waiting. Premium shows you first.",
    "Go beyond the blur, {firstName}.",
  ],
  who_liked_you: [
    "{firstName}, your admirers should not stay hidden.",
    "See more. Match more. Chat smarter.",
    "Your next best match could already like you.",
  ],
  discovery_limit: [
    "Keep the campus energy going, {firstName}.",
    "Go beyond the free experience.",
    "More discovery power looks good on you.",
  ],
  chat_restriction: [
    "{firstName}, keep the conversation flowing.",
    "Premium gives you the full CampusMatch experience.",
    "The next reply should not have to wait.",
  ],
  chat_tools: [
    "Unlock the full chat vibe, {firstName}.",
    "Calls, voice notes, richer chats. Premium opens it all.",
    "Make every match feel easier to keep.",
  ],
  premium_feature: [
    "{firstName}, unlock more with Premium ✨",
    "Go beyond the free experience.",
    "Premium gives you the full CampusMatch experience.",
  ],
  profile_visitors: [
    "See who is checking you out, {firstName}.",
    "Turn profile attention into real conversations.",
    "More visibility starts with Premium.",
  ],
};

const SOURCE_SUBTITLES: Record<PremiumUpsellSource, string[]> = {
  general: [
    "Unlock more likes, more chats, and better visibility around campus.",
    "Premium gives you the smoothest way to discover, connect, and stay visible.",
    "A few premium perks can turn a good run into your best match streak yet.",
  ],
  likes: [
    "Reveal profile likes instantly and move straight into higher-intent matches.",
    "Stop guessing. See who liked you and respond while the spark is still fresh.",
    "Premium makes liking momentum easier to turn into real chats.",
  ],
  who_liked_you: [
    "Unlock who liked you, get better visibility, and convert warm interest faster.",
    "See your incoming interest clearly and respond with better timing.",
    "Premium gives you the clearest path from curiosity to conversation.",
  ],
  discovery_limit: [
    "Get unlimited swipes, stronger discovery reach, and more chances to meet the right person.",
    "When your 30 swipes per day are used up, Premium keeps discovery moving.",
    "Stay visible, keep swiping, and make every session count.",
  ],
  chat_restriction: [
    "Unlock more flexible chat access and tools that keep the connection alive.",
    "Premium opens richer conversation options when the basic experience slows down.",
    "Upgrade for smoother chats, better access, and more room to connect.",
  ],
  chat_tools: [
    "Voice notes, calls, and better chat perks make every match feel more natural.",
    "Premium chat tools help conversations feel faster, warmer, and easier to keep going.",
    "Turn a simple match into a stronger connection with the full chat toolkit.",
  ],
  premium_feature: [
    "Unlock more likes, more chats, and better visibility.",
    "See more. Match more. Chat smarter.",
    "A smoother CampusMatch experience starts with Premium.",
  ],
  profile_visitors: [
    "See who visited, get more visibility, and stay front-of-mind across campus.",
    "Premium helps you turn profile attention into faster conversations.",
    "Know who is noticing you and make the next move with confidence.",
  ],
};

const SOURCE_BADGES: Record<PremiumUpsellSource, string> = {
  general: "CampusMatch Premium",
  likes: "More Matches",
  who_liked_you: "See Who Liked You",
  discovery_limit: "Unlimited Discovery",
  chat_restriction: "Chat Upgrade",
  chat_tools: "Premium Chat Tools",
  premium_feature: "Premium Feature",
  profile_visitors: "Profile Insights",
};

const DEFAULT_BENEFITS: Record<PremiumUpsellSource, PremiumUpsellBenefit[]> = {
  general: [
    { icon: "favorite", title: "See who liked you", description: "Reveal warm interest instead of guessing who to focus on." },
    { icon: "explore", title: "More discovery power", description: "Keep swiping beyond free limits and surface more matches." },
    { icon: "forum", title: "Better chat access", description: "Open richer conversations with message and chat perks." },
    { icon: "trending-up", title: "Priority visibility", description: "Show up more strongly across discovery when timing matters." },
  ],
  likes: [
    { icon: "visibility", title: "See who liked you", description: "Reveal profile likes as they come in and move first." },
    { icon: "favorite-border", title: "Convert warm interest faster", description: "Respond while attention is fresh and more likely to match." },
    { icon: "trending-up", title: "Stand out in discovery", description: "Stay visible to more students around your campus." },
    { icon: "forum", title: "Unlock better chats", description: "Carry the momentum from a like straight into conversation." },
  ],
  who_liked_you: [
    { icon: "visibility", title: "See who liked you", description: "Unlock the full list instead of blurred previews." },
    { icon: "explore", title: "More discovery power", description: "Reach more people when you want faster matching momentum." },
    { icon: "forum", title: "Better chat access", description: "Open more conversations from stronger mutual interest." },
    { icon: "bolt", title: "Premium perks included", description: "Get the upgraded experience built for active matching." },
  ],
  discovery_limit: [
    { icon: "explore", title: "Unlimited swipes", description: "Keep discovering without stopping after your 30 swipes per day are used up." },
    { icon: "trending-up", title: "Priority visibility", description: "Improve your chances of being seen by the right people sooner." },
    { icon: "favorite", title: "See who liked you", description: "Pair more discovery with clearer signals on who is interested." },
    { icon: "bolt", title: "Boost-ready profile", description: "Premium plans include stronger momentum with discovery perks." },
  ],
  chat_restriction: [
    { icon: "forum", title: "Better chat access", description: "Open more conversations when the free path is limited." },
    { icon: "call", title: "Premium chat tools", description: "Unlock voice calls, video calls, and voice notes where supported." },
    { icon: "trending-up", title: "Priority visibility", description: "Keep new conversations coming with stronger discovery presence." },
    { icon: "favorite", title: "See who liked you", description: "Focus on people already showing interest in you." },
  ],
  chat_tools: [
    { icon: "keyboard-voice", title: "Voice notes", description: "Make chats feel more personal without typing everything out." },
    { icon: "call", title: "Voice and video calls", description: "Use the full chat toolkit when a match gets real." },
    { icon: "forum", title: "Richer chat access", description: "Keep the conversation flowing with upgraded permissions." },
    { icon: "trending-up", title: "Stay visible", description: "Support your chats with stronger profile exposure." },
  ],
  premium_feature: [
    { icon: "workspace-premium", title: "Full CampusMatch experience", description: "Unlock the premium layer across likes, discovery, and chat." },
    { icon: "favorite", title: "See who liked you", description: "Move faster when you already know where the interest is." },
    { icon: "explore", title: "More discovery power", description: "Swipe more and find better-fit matches sooner." },
    { icon: "forum", title: "Better chat perks", description: "Upgrade conversations with stronger access and tools." },
  ],
  profile_visitors: [
    { icon: "visibility", title: "Profile insights", description: "See who has been checking you out and act while interest is fresh." },
    { icon: "favorite", title: "See who liked you", description: "Pair views with likes for a clearer read on momentum." },
    { icon: "trending-up", title: "Priority visibility", description: "Get seen by more students while your profile is active." },
    { icon: "forum", title: "Chat with intent", description: "Unlock better tools when attention turns into conversation." },
  ],
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(54,29,78,0.24)",
  },
  backdropBlur: {
    ...StyleSheet.absoluteFillObject,
  },
  backdropAndroidBase: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(246,241,250,0.96)",
  },
  backdropTint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(53,29,78,0.2)",
  },
  absoluteFill: {
    ...StyleSheet.absoluteFillObject,
  },
  contentWrap: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  surface: {
    borderRadius: 34,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.7)",
    backgroundColor: "rgba(255,255,255,0.12)",
    shadowColor: "#B56EFF",
    shadowOffset: { width: 0, height: 22 },
    shadowOpacity: 0.2,
    shadowRadius: 40,
    elevation: 18,
  },
  surfaceGlow: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  surfaceInner: {
    borderRadius: 34,
    overflow: "hidden",
    paddingHorizontal: 18,
    paddingVertical: 18,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  badgePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.68)",
    backgroundColor: "rgba(255,255,255,0.42)",
  },
  badgeText: {
    color: "#7C4B98",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.7)",
    backgroundColor: "rgba(255,255,255,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroCard: {
    marginTop: 16,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    backgroundColor: "rgba(255,255,255,0.38)",
    overflow: "hidden",
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 18,
    alignItems: "center",
  },
  avatarGlow: {
    position: "absolute",
    width: 128,
    height: 128,
    borderRadius: 64,
    backgroundColor: "rgba(219,138,255,0.22)",
  },
  avatarOuter: {
    width: 120,
    height: 120,
    borderRadius: 60,
    padding: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarRing: {
    width: 112,
    height: 112,
    borderRadius: 56,
    padding: 5,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.7)",
    backgroundColor: "rgba(255,255,255,0.26)",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
    borderRadius: 999,
  },
  avatarFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  avatarFallbackText: {
    color: "#FFFFFF",
    fontSize: 34,
    fontWeight: "800",
  },
  verificationRow: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  premiumMiniPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.48)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.7)",
  },
  premiumMiniPillText: {
    color: "#8B4F9B",
    fontSize: 11,
    fontWeight: "800",
  },
  title: {
    marginTop: 16,
    color: "#29162D",
    textAlign: "center",
    fontSize: 28,
    lineHeight: 35,
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  subtitle: {
    marginTop: 10,
    color: "#6E5379",
    textAlign: "center",
    fontSize: 14,
    lineHeight: 21,
    maxWidth: 320,
    fontWeight: "600",
  },
  ruleHint: {
    marginTop: 7,
    color: "#7D6788",
    textAlign: "center",
    fontSize: 11,
    lineHeight: 15,
    maxWidth: 330,
    fontWeight: "700",
  },
  benefitsWrap: {
    marginTop: 16,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  benefitCard: {
    width: "48.4%",
    minHeight: 118,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.68)",
    backgroundColor: "rgba(255,255,255,0.34)",
    padding: 12,
    overflow: "hidden",
  },
  benefitGlow: {
    position: "absolute",
    top: -18,
    right: -16,
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: "rgba(248,161,224,0.16)",
  },
  benefitIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.65)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.75)",
  },
  benefitTitle: {
    marginTop: 10,
    color: "#2C1831",
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "800",
  },
  benefitDescription: {
    marginTop: 5,
    color: "#6D5976",
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  featuredPlanCard: {
    marginTop: 14,
    borderRadius: 24,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
    backgroundColor: "rgba(255,255,255,0.34)",
  },
  featuredPlanInner: {
    padding: 14,
  },
  featuredPlanTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  featuredPlanEyebrow: {
    color: "#9257A3",
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  featuredPlanPrice: {
    color: "#241028",
    fontSize: 18,
    fontWeight: "900",
  },
  featuredPerk: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  featuredPerkText: {
    flex: 1,
    color: "#634F6B",
    fontSize: 12,
    fontWeight: "700",
  },
  childrenSlot: {
    marginTop: 14,
  },
  ctaWrap: {
    marginTop: 16,
    borderRadius: 999,
    overflow: "hidden",
    shadowColor: "#E66AB3",
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.24,
    shadowRadius: 24,
    elevation: 10,
  },
  ctaButton: {
    minHeight: 58,
    borderRadius: 999,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  ctaGradient: {
    ...StyleSheet.absoluteFillObject,
  },
  ctaSheen: {
    position: "absolute",
    top: -16,
    bottom: -16,
    width: 88,
    backgroundColor: "rgba(255,255,255,0.22)",
    transform: [{ rotate: "16deg" }],
  },
  ctaLabel: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "900",
    letterSpacing: 0.2,
  },
  secondaryButton: {
    marginTop: 10,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 40,
  },
  secondaryLabel: {
    color: "#785C84",
    fontSize: 14,
    fontWeight: "800",
  },
  sparkle: {
    position: "absolute",
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.46)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.65)",
    alignItems: "center",
    justifyContent: "center",
  },
  blob: {
    position: "absolute",
    borderRadius: 999,
  },
});

function personalizeCopy(input: string, firstName: string) {
  return input.replaceAll("{firstName}", firstName);
}

function personalizeTitle(input: string, firstName: string) {
  const withPlaceholder = personalizeCopy(input, firstName);
  if (withPlaceholder.toLowerCase().includes(firstName.toLowerCase())) {
    return withPlaceholder;
  }

  const trimmed = withPlaceholder.trim();
  if (!trimmed) return `${firstName}, unlock more with Premium ✨`;

  return `${firstName}, ${trimmed}`;
}

function getInitial(firstName: string) {
  return firstName.trim().charAt(0).toUpperCase() || "C";
}

function normalizeBenefit(benefit: PremiumUpsellBenefit | string): PremiumUpsellBenefit {
  if (typeof benefit !== "string") return benefit;

  const lower = benefit.toLowerCase();
  if (lower.includes("liked")) {
    return {
      icon: "favorite",
      title: "See who liked you",
      description: "Reveal your incoming likes instead of working from blurred hints.",
    };
  }
  if (lower.includes("swipe") || lower.includes("discovery")) {
    return {
      icon: "explore",
      title: "More discovery power",
      description: "Keep exploring beyond the free limit and find better-fit matches.",
    };
  }
  if (lower.includes("priority") || lower.includes("visibility")) {
    return {
      icon: "trending-up",
      title: "Priority visibility",
      description: "Get more eyes on your profile while your momentum is high.",
    };
  }
  if (lower.includes("message") || lower.includes("chat") || lower.includes("call") || lower.includes("voice")) {
    return {
      icon: "forum",
      title: "Better chat access",
      description: "Unlock richer chat tools and smoother conversation flow.",
    };
  }
  if (lower.includes("boost")) {
    return {
      icon: "bolt",
      title: "Boosts included",
      description: "Give your profile an extra push when you want stronger visibility.",
    };
  }

  return {
    icon: "workspace-premium",
    title: benefit,
    description: "A premium perk designed to improve your CampusMatch experience.",
  };
}

export function PremiumUpsellModal({
  visible,
  title,
  subtitle,
  benefits,
  ctaLabel = "Unlock Premium",
  secondaryLabel = "Maybe later",
  triggerSource = "general",
  badgeText,
  icon = "workspace-premium",
  user,
  featuredPlan,
  allowBackdropClose = true,
  onClose,
  onSecondaryAction,
  onUpgrade,
  children,
}: PremiumUpsellModalProps) {
  const insets = useSafeAreaInsets();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const [copyIndex, setCopyIndex] = useState(0);
  const [loadedUser, setLoadedUser] = useState<PremiumUpsellUser>({});
  const closeFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const progress = useSharedValue(0);
  const pulse = useSharedValue(1);
  const sheen = useSharedValue(-180);
  const bubbleOne = useSharedValue(0);
  const bubbleTwo = useSharedValue(0);
  const bubbleThree = useSharedValue(0);

  useEffect(() => {
    pulse.value = withRepeat(withSequence(withTiming(1.06, { duration: 1800, easing: Easing.inOut(Easing.ease) }), withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.ease) })), -1, false);
    sheen.value = withRepeat(withSequence(withTiming(260, { duration: 1800, easing: Easing.out(Easing.quad) }), withDelay(1200, withTiming(-180, { duration: 0 }))), -1, false);
    bubbleOne.value = withRepeat(withSequence(withTiming(-18, { duration: 3200, easing: Easing.inOut(Easing.ease) }), withTiming(0, { duration: 3200, easing: Easing.inOut(Easing.ease) })), -1, true);
    bubbleTwo.value = withRepeat(withSequence(withTiming(15, { duration: 3600, easing: Easing.inOut(Easing.ease) }), withTiming(-8, { duration: 3600, easing: Easing.inOut(Easing.ease) })), -1, true);
    bubbleThree.value = withRepeat(withSequence(withTiming(-12, { duration: 3000, easing: Easing.inOut(Easing.ease) }), withTiming(10, { duration: 3000, easing: Easing.inOut(Easing.ease) })), -1, true);
  }, [bubbleOne, bubbleTwo, bubbleThree, pulse, sheen]);

  useEffect(() => {
    if (closeFallbackTimerRef.current) {
      clearTimeout(closeFallbackTimerRef.current);
      closeFallbackTimerRef.current = null;
    }

    if (visible) {
      setMounted(true);
      setCopyIndex((current) => current + 1);
      progress.value = withSpring(1, { damping: 16, stiffness: 160, mass: 0.9 });
      return;
    }

    if (!mounted) return;
    closeFallbackTimerRef.current = setTimeout(() => {
      setMounted(false);
      closeFallbackTimerRef.current = null;
    }, 280);
    progress.value = withTiming(0, { duration: 240, easing: Easing.out(Easing.cubic) }, (finished) => {
      if (finished) {
        runOnJS(setMounted)(false);
      }
    });
  }, [mounted, progress, visible]);

  useEffect(() => {
    return () => {
      if (closeFallbackTimerRef.current) {
        clearTimeout(closeFallbackTimerRef.current);
        closeFallbackTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    if (user?.firstName && user?.avatarUrl && typeof user.isVerified === "boolean") {
      return;
    }

    let cancelled = false;
    const hydrateUser = async () => {
      const [meResult, profileResult] = await Promise.allSettled([getMe(), getProfile()]);
      if (cancelled) return;

      const me = meResult.status === "fulfilled" ? meResult.value : null;
      const profile = profileResult.status === "fulfilled" ? profileResult.value : null;
      const nextFullName = profile?.full_name || user?.fullName || "";
      const nextFirstName = nextFullName.split(" ").filter(Boolean)[0] || user?.firstName || "CampusMatch";

      setLoadedUser({
        firstName: nextFirstName,
        fullName: nextFullName || nextFirstName,
        avatarUrl: profile?.avatar_image_url || profile?.photos?.[0]?.image_url || user?.avatarUrl || null,
        isVerified: typeof user?.isVerified === "boolean" ? user.isVerified : !!me?.is_verified,
        isPremium: typeof user?.isPremium === "boolean" ? user.isPremium : !!me?.is_premium,
      });
    };

    void hydrateUser();
    return () => {
      cancelled = true;
    };
  }, [user?.avatarUrl, user?.firstName, user?.fullName, user?.isPremium, user?.isVerified, visible]);

  const mergedUser = useMemo<PremiumUpsellUser>(() => {
    const fullName = user?.fullName || loadedUser.fullName || "CampusMatch Member";
    const firstNameFromFull = fullName.split(" ").filter(Boolean)[0] || "CampusMatch";
    return {
      fullName,
      firstName: user?.firstName || loadedUser.firstName || firstNameFromFull,
      avatarUrl: user?.avatarUrl || loadedUser.avatarUrl || null,
      isVerified: typeof user?.isVerified === "boolean" ? user.isVerified : !!loadedUser.isVerified,
      isPremium: typeof user?.isPremium === "boolean" ? user.isPremium : !!loadedUser.isPremium,
    };
  }, [loadedUser.avatarUrl, loadedUser.firstName, loadedUser.fullName, loadedUser.isPremium, loadedUser.isVerified, user?.avatarUrl, user?.firstName, user?.fullName, user?.isPremium, user?.isVerified]);

  const firstName = mergedUser.firstName || "CampusMatch";
  const chosenTitle = useMemo(() => {
    if (title) return personalizeTitle(title, firstName);
    const pool = SOURCE_TITLES[triggerSource] || SOURCE_TITLES.general;
    return personalizeCopy(pool[copyIndex % pool.length], firstName);
  }, [copyIndex, firstName, title, triggerSource]);

  const chosenSubtitle = useMemo(() => {
    if (subtitle) return personalizeCopy(subtitle, firstName);
    const pool = SOURCE_SUBTITLES[triggerSource] || SOURCE_SUBTITLES.general;
    return personalizeCopy(pool[copyIndex % pool.length], firstName);
  }, [copyIndex, firstName, subtitle, triggerSource]);

  const chatRuleHint = triggerSource === "chat_restriction"
    ? "Basic chat still works for free users: verified users can chat with verified users (up to 3 messages per match), and non-verified users can chat when both users follow each other."
    : null;

  const renderedBenefits = useMemo(() => {
    const sourceBenefits = benefits?.length ? benefits : DEFAULT_BENEFITS[triggerSource] || DEFAULT_BENEFITS.general;
    return sourceBenefits.slice(0, 4).map(normalizeBenefit);
  }, [benefits, triggerSource]);

  const containerStyle = useMemo(
    () => [
      styles.contentWrap,
      {
        paddingTop: Math.max(insets.top, 18),
        paddingBottom: Math.max(insets.bottom + 14, 22),
        minHeight: viewportHeight,
      },
    ],
    [insets.bottom, insets.top, viewportHeight]
  );

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0, 1], Extrapolation.CLAMP),
  }));

  const surfaceAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(progress.value, [0, 1], [28, 0], Extrapolation.CLAMP) },
      { scale: interpolate(progress.value, [0, 1], [0.94, 1], Extrapolation.CLAMP) },
    ],
  }));

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
    opacity: interpolate(pulse.value, [1, 1.06], [0.42, 0.18], Extrapolation.CLAMP),
  }));

  const sheenStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: sheen.value }],
  }));

  const blobOneStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: bubbleOne.value }, { translateX: bubbleOne.value * 0.3 }],
  }));

  const blobTwoStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: bubbleTwo.value }, { translateX: bubbleTwo.value * -0.35 }],
  }));

  const blobThreeStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: bubbleThree.value }, { translateX: bubbleThree.value * 0.24 }],
  }));

  const handleClose = () => {
    Haptics.selectionAsync().catch(() => {});
    onClose();
  };

  const handleUpgrade = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onUpgrade();
  };

  const handleSecondary = () => {
    Haptics.selectionAsync().catch(() => {});
    (onSecondaryAction || onClose)();
  };

  if (!mounted) return null;

  return (
    <Modal transparent statusBarTranslucent animationType="none" visible={mounted} onRequestClose={handleClose}>
      <View style={styles.absoluteFill} pointerEvents={visible ? "auto" : "none"}>
        <Pressable
          style={styles.absoluteFill}
          disabled={!allowBackdropClose}
          onPress={allowBackdropClose ? handleClose : undefined}
        >
          <Animated.View style={[styles.absoluteFill, backdropAnimatedStyle]}>
            {Platform.OS === "ios" ? (
              <SolidSurface intensity={32} tint="light" style={styles.backdropBlur}>
                <View style={styles.backdropTint} />
                <Svg width={viewportWidth} height={viewportHeight} style={styles.absoluteFill}>
                  <Defs>
                    <RadialGradient id="heroGlowA" cx="50%" cy="50%" r="50%">
                      <Stop offset="0%" stopColor="rgba(230,147,255,0.55)" />
                      <Stop offset="100%" stopColor="rgba(230,147,255,0)" />
                    </RadialGradient>
                    <RadialGradient id="heroGlowB" cx="50%" cy="50%" r="50%">
                      <Stop offset="0%" stopColor="rgba(255,176,222,0.48)" />
                      <Stop offset="100%" stopColor="rgba(255,176,222,0)" />
                    </RadialGradient>
                    <SvgLinearGradient id="meshLine" x1="0%" y1="0%" x2="100%" y2="100%">
                      <Stop offset="0%" stopColor="rgba(255,255,255,0.2)" />
                      <Stop offset="100%" stopColor="rgba(255,255,255,0.02)" />
                    </SvgLinearGradient>
                  </Defs>
                  <Rect width="100%" height="100%" fill="rgba(255,255,255,0.02)" />
                  <Circle cx={viewportWidth * 0.82} cy={viewportHeight * 0.16} r="140" fill="url(#heroGlowA)" />
                  <Circle cx={viewportWidth * 0.18} cy={viewportHeight * 0.8} r="150" fill="url(#heroGlowB)" />
                  <Ellipse cx={viewportWidth * 0.42} cy={viewportHeight * 0.42} rx="160" ry="110" fill="url(#heroGlowA)" opacity="0.35" />
                  <Ellipse cx={viewportWidth * 0.68} cy={viewportHeight * 0.66} rx="150" ry="96" fill="url(#heroGlowB)" opacity="0.32" />
                  <Rect x={-30} y={viewportHeight * 0.28} width={viewportWidth + 60} height="1" fill="url(#meshLine)" opacity="0.4" />
                </Svg>
              </SolidSurface>
            ) : (
              <View style={styles.backdropBlur}>
                <View style={styles.backdropAndroidBase} />
                <View style={styles.backdropTint} />
                <Svg width={viewportWidth} height={viewportHeight} style={styles.absoluteFill}>
                  <Defs>
                    <RadialGradient id="heroGlowA" cx="50%" cy="50%" r="50%">
                      <Stop offset="0%" stopColor="rgba(230,147,255,0.42)" />
                      <Stop offset="100%" stopColor="rgba(230,147,255,0)" />
                    </RadialGradient>
                    <RadialGradient id="heroGlowB" cx="50%" cy="50%" r="50%">
                      <Stop offset="0%" stopColor="rgba(255,176,222,0.36)" />
                      <Stop offset="100%" stopColor="rgba(255,176,222,0)" />
                    </RadialGradient>
                    <SvgLinearGradient id="meshLine" x1="0%" y1="0%" x2="100%" y2="100%">
                      <Stop offset="0%" stopColor="rgba(255,255,255,0.14)" />
                      <Stop offset="100%" stopColor="rgba(255,255,255,0.02)" />
                    </SvgLinearGradient>
                  </Defs>
                  <Rect width="100%" height="100%" fill="rgba(255,255,255,0.03)" />
                  <Circle cx={viewportWidth * 0.82} cy={viewportHeight * 0.16} r="140" fill="url(#heroGlowA)" />
                  <Circle cx={viewportWidth * 0.18} cy={viewportHeight * 0.8} r="150" fill="url(#heroGlowB)" />
                  <Ellipse cx={viewportWidth * 0.42} cy={viewportHeight * 0.42} rx="160" ry="110" fill="url(#heroGlowA)" opacity="0.28" />
                  <Ellipse cx={viewportWidth * 0.68} cy={viewportHeight * 0.66} rx="150" ry="96" fill="url(#heroGlowB)" opacity="0.24" />
                  <Rect x={-30} y={viewportHeight * 0.28} width={viewportWidth + 60} height="1" fill="url(#meshLine)" opacity="0.32" />
                </Svg>
              </View>
            )}
          </Animated.View>
        </Pressable>

        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={containerStyle}
          keyboardShouldPersistTaps="handled"
        >
          <Animated.View style={surfaceAnimatedStyle}>
            <View style={styles.surface}>
              <LinearGradient
                colors={["rgba(255,255,255,0.82)", "rgba(250,245,255,0.75)", "rgba(255,236,247,0.7)"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.surfaceGlow}
              />
              <Animated.View style={[styles.blob, { top: -34, left: -30, width: 150, height: 150, backgroundColor: "rgba(222,170,255,0.18)" }, blobOneStyle]} />
              <Animated.View style={[styles.blob, { right: -32, top: 120, width: 128, height: 128, backgroundColor: "rgba(255,183,211,0.18)" }, blobTwoStyle]} />
              <Animated.View style={[styles.blob, { left: 50, bottom: 64, width: 112, height: 112, backgroundColor: "rgba(211,197,255,0.16)" }, blobThreeStyle]} />

              <View style={styles.surfaceInner}>
                <View style={styles.headerRow}>
                  <View style={styles.badgePill}>
                    <MaterialIcons name={icon} size={15} color="#8B56A8" />
                    <Text style={styles.badgeText}>{badgeText || SOURCE_BADGES[triggerSource]}</Text>
                  </View>

                  <Pressable style={styles.closeButton} onPress={handleClose}>
                    <MaterialIcons name="close" size={20} color="#6C5478" />
                  </Pressable>
                </View>

                <Animated.View entering={FadeIn.delay(40).duration(260)} style={styles.heroCard}>
                  <Animated.View style={[styles.avatarGlow, pulseStyle]} />
                  <LinearGradient
                    colors={["#B88DFF", "#F7A6D0", "#FFFFFF"]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.avatarOuter}
                  >
                    <View style={styles.avatarRing}>
                      {mergedUser.avatarUrl ? (
                        <Image source={{ uri: mergedUser.avatarUrl }} style={styles.avatarImage} />
                      ) : (
                        <LinearGradient
                          colors={["#9E6CFF", "#E56AAE"]}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={[styles.avatarImage, styles.avatarFallback]}
                        >
                          <Text style={styles.avatarFallbackText}>{getInitial(firstName)}</Text>
                        </LinearGradient>
                      )}
                    </View>
                  </LinearGradient>

                  <Animated.View style={[styles.sparkle, { top: 18, right: 54 }, blobOneStyle]}>
                    <MaterialIcons name="auto-awesome" size={11} color="#FFFFFF" />
                  </Animated.View>
                  <Animated.View style={[styles.sparkle, { top: 70, left: 48 }, blobTwoStyle]}>
                    <MaterialIcons name="stars" size={11} color="#FFFFFF" />
                  </Animated.View>

                  <View style={styles.verificationRow}>
                    {mergedUser.isVerified ? <VerifiedBadge variant="campus" size={16} /> : null}
                    <View style={styles.premiumMiniPill}>
                      <MaterialIcons name="workspace-premium" size={14} color="#A85EB6" />
                      <Text style={styles.premiumMiniPillText}>Premium</Text>
                    </View>
                  </View>

                  <Text style={styles.title}>{chosenTitle}</Text>
                  <Text style={styles.subtitle}>{chosenSubtitle}</Text>
                  {chatRuleHint ? <Text style={styles.ruleHint}>{chatRuleHint}</Text> : null}
                </Animated.View>

                <View style={styles.benefitsWrap}>
                  {renderedBenefits.map((benefit, index) => (
                    <Animated.View key={`${benefit.title}-${index}`} entering={FadeIn.delay(90 + index * 45).duration(240)} style={styles.benefitCard}>
                      <View style={styles.benefitGlow} />
                      <View style={styles.benefitIconWrap}>
                        <MaterialIcons name={benefit.icon || "workspace-premium"} size={18} color="#8C57A6" />
                      </View>
                      <Text style={styles.benefitTitle}>{benefit.title}</Text>
                      {benefit.description ? <Text style={styles.benefitDescription}>{benefit.description}</Text> : null}
                    </Animated.View>
                  ))}
                </View>

                {featuredPlan ? (
                  <View style={styles.featuredPlanCard}>
                    <LinearGradient
                      colors={["rgba(255,255,255,0.64)", "rgba(255,243,251,0.6)", "rgba(247,237,255,0.5)"]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.featuredPlanInner}
                    >
                      <View style={styles.featuredPlanTop}>
                        <Text style={styles.featuredPlanEyebrow}>{featuredPlan.label} plan</Text>
                        <Text style={styles.featuredPlanPrice}>{featuredPlan.price}</Text>
                      </View>
                      {featuredPlan.perks.slice(0, 3).map((perk) => (
                        <View key={`${featuredPlan.label}-${perk}`} style={styles.featuredPerk}>
                          <MaterialIcons name="check-circle" size={15} color="#4CA67F" />
                          <Text style={styles.featuredPerkText}>{perk}</Text>
                        </View>
                      ))}
                    </LinearGradient>
                  </View>
                ) : null}

                {children ? <View style={styles.childrenSlot}>{children}</View> : null}

                <View style={styles.ctaWrap}>
                  <Pressable style={styles.ctaButton} onPress={handleUpgrade}>
                    <LinearGradient
                      colors={["#F98BB8", "#D767D4", "#9E76FF"]}
                      start={{ x: 0, y: 0.2 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.ctaGradient}
                    />
                    <Animated.View style={[styles.ctaSheen, sheenStyle]} />
                    <Text style={styles.ctaLabel}>{ctaLabel}</Text>
                  </Pressable>
                </View>

                <Pressable style={styles.secondaryButton} onPress={handleSecondary}>
                  <Text style={styles.secondaryLabel}>{secondaryLabel}</Text>
                </Pressable>
              </View>
            </View>
          </Animated.View>
        </ScrollView>
      </View>
    </Modal>
  );
}
