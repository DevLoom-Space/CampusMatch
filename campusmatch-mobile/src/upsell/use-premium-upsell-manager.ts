import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { trackPremiumUpsellEvent } from "@/src/analytics/premium-upsell-events";
import { getPremiumPlansForUser, PremiumPlan } from "@/src/subscriptions/plans";
import {
  PREMIUM_PRIMARY_CTA_LABELS,
  PREMIUM_SECONDARY_CTA_LABELS,
  PREMIUM_UPSELL_HEADLINES,
  PREMIUM_UPSELL_SUPPORTING_LINES,
} from "@/src/upsell/premium-upsell-copy";

const UPSELL_STORAGE_NAMESPACE = "cm.premium_upsell";

const UPSSELL_CONFIG = {
  minSessionMs: 45_000,
  minInteractionCount: 4,
  minScrollDistance: 650,
  interactionCheckEvery: 3,
  scrollCheckpointStep: 450,
  chanceByTrigger: {
    interaction: 0.38,
    scroll_depth: 0.28,
    idle_pause: 0.24,
  },
  shownCooldownMs: 12 * 60_000,
  dismissedCooldownBaseMs: 30 * 60_000,
  dismissedCooldownIncrementMs: 15 * 60_000,
  dismissedCooldownMaxMs: 2 * 60 * 60_000,
  ctaCooldownMs: 36 * 60 * 60_000,
  maxShowsPerSession: 1,
  maxShowsPerDay: 3,
  fatigueWindowMs: 5 * 24 * 60 * 60_000,
  fatigueMaxScore: 5,
  blockedEventThrottleMs: 45_000,
};

type UpsellTrigger = "interaction" | "scroll_depth" | "idle_pause";

type BlockedReason =
  | "paid_user"
  | "not_hydrated"
  | "already_visible"
  | "loading"
  | "busy"
  | "modal_open"
  | "keyboard_open"
  | "transitioning"
  | "critical_flow"
  | "session_too_short"
  | "insufficient_activity"
  | "shown_cooldown"
  | "dismissed_cooldown"
  | "cta_cooldown"
  | "session_cap"
  | "daily_cap"
  | "fatigue_suppressed"
  | "random_hold";

type UpsellContextState = {
  isLoading: boolean;
  isBusy: boolean;
  isModalOpen: boolean;
  isKeyboardOpen: boolean;
  isTransitioning: boolean;
  isCriticalFlow: boolean;
};

const DEFAULT_CONTEXT: UpsellContextState = {
  isLoading: false,
  isBusy: false,
  isModalOpen: false,
  isKeyboardOpen: false,
  isTransitioning: false,
  isCriticalFlow: false,
};

export type PremiumUpsellVariant = {
  id: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  secondaryLabel: string;
  badgeText?: string;
};

const PREMIUM_UPSELL_VARIANTS: PremiumUpsellVariant[] = [
  {
    id: "headline-1",
    title: PREMIUM_UPSELL_HEADLINES[0],
    subtitle: PREMIUM_UPSELL_SUPPORTING_LINES[0],
    ctaLabel: PREMIUM_PRIMARY_CTA_LABELS[0],
    secondaryLabel: PREMIUM_SECONDARY_CTA_LABELS[0],
    badgeText: "Recommended",
  },
  {
    id: "headline-2",
    title: PREMIUM_UPSELL_HEADLINES[1],
    subtitle: PREMIUM_UPSELL_SUPPORTING_LINES[1],
    ctaLabel: PREMIUM_PRIMARY_CTA_LABELS[1],
    secondaryLabel: PREMIUM_SECONDARY_CTA_LABELS[1],
  },
  {
    id: "headline-3",
    title: PREMIUM_UPSELL_HEADLINES[2],
    subtitle: PREMIUM_UPSELL_SUPPORTING_LINES[2],
    ctaLabel: PREMIUM_PRIMARY_CTA_LABELS[2],
    secondaryLabel: PREMIUM_SECONDARY_CTA_LABELS[2],
    badgeText: "Popular",
  },
  {
    id: "headline-4",
    title: PREMIUM_UPSELL_HEADLINES[3],
    subtitle: PREMIUM_UPSELL_SUPPORTING_LINES[3],
    ctaLabel: PREMIUM_PRIMARY_CTA_LABELS[0],
    secondaryLabel: PREMIUM_SECONDARY_CTA_LABELS[2],
  },
];

type UsePremiumUpsellManagerInput = {
  screenName: string;
  isPremium: boolean;
  isVerified: boolean;
  userId?: string | null;
};

function buildUpsellStorageKey(userKey: string, suffix: string) {
  return `${UPSELL_STORAGE_NAMESPACE}.${userKey}.${suffix}`;
}

function getDayKey(timestampMs: number) {
  return new Date(timestampMs).toISOString().slice(0, 10);
}

function toDismissHistory(raw: string | null) {
  if (!raw) return [] as number[];

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [] as number[];
    return parsed.map((value) => Number(value)).filter((value) => Number.isFinite(value));
  } catch {
    return [] as number[];
  }
}

function computeFatigueScore(history: number[], now: number) {
  const dayMs = 24 * 60 * 60_000;
  let score = 0;

  for (const ts of history) {
    const age = now - ts;
    if (age <= dayMs) {
      score += 1.5;
    } else if (age <= 3 * dayMs) {
      score += 1;
    } else if (age <= 7 * dayMs) {
      score += 0.5;
    }
  }

  return score;
}

export function usePremiumUpsellManager({
  screenName,
  isPremium,
  isVerified,
  userId = null,
}: UsePremiumUpsellManagerInput) {
  const [isVisible, setIsVisible] = useState(false);
  const [activeVariant, setActiveVariant] = useState<PremiumUpsellVariant | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);

  const lastShownAtRef = useRef(0);
  const lastDismissedAtRef = useRef(0);
  const lastCtaAtRef = useRef(0);
  const lastVariantIdRef = useRef("");
  const dismissHistoryRef = useRef<number[]>([]);
  const dailyCountDateRef = useRef("");
  const dailyCountRef = useRef(0);
  const sessionShownCountRef = useRef(0);
  const sessionStartedAtRef = useRef(Date.now());
  const interactionCountRef = useRef(0);
  const scrollDistanceRef = useRef(0);
  const lastScrollYRef = useRef(0);
  const nextScrollCheckpointRef = useRef(UPSSELL_CONFIG.minScrollDistance);
  const blockedReasonLogAtRef = useRef<Record<string, number>>({});
  const contextRef = useRef<UpsellContextState>(DEFAULT_CONTEXT);
  const storageUserKey = useMemo(() => userId || "anonymous", [userId]);
  const storageKeys = useMemo(
    () => ({
      lastShownAt: buildUpsellStorageKey(storageUserKey, "last_shown_at"),
      lastDismissedAt: buildUpsellStorageKey(storageUserKey, "last_dismissed_at"),
      lastCtaAt: buildUpsellStorageKey(storageUserKey, "last_cta_at"),
      lastVariantId: buildUpsellStorageKey(storageUserKey, "last_variant_id"),
      dismissHistory: buildUpsellStorageKey(storageUserKey, "dismiss_history"),
      dailyCountDate: buildUpsellStorageKey(storageUserKey, "daily_count_date"),
      dailyCount: buildUpsellStorageKey(storageUserKey, "daily_count"),
    }),
    [storageUserKey]
  );

  const plans = useMemo(() => getPremiumPlansForUser(isVerified), [isVerified]);
  const featuredPlan = useMemo(() => {
    return plans.find((plan) => plan.label === "7 days") || plans[0] || null;
  }, [plans]);

  const hydrateState = useCallback(async () => {
    setIsHydrated(false);
    setIsVisible(false);
    setActiveVariant(null);
    lastShownAtRef.current = 0;
    lastDismissedAtRef.current = 0;
    lastCtaAtRef.current = 0;
    lastVariantIdRef.current = "";
    dismissHistoryRef.current = [];
    dailyCountDateRef.current = "";
    dailyCountRef.current = 0;
    sessionShownCountRef.current = 0;
    sessionStartedAtRef.current = Date.now();
    interactionCountRef.current = 0;
    scrollDistanceRef.current = 0;
    lastScrollYRef.current = 0;
    nextScrollCheckpointRef.current = UPSSELL_CONFIG.minScrollDistance;
    blockedReasonLogAtRef.current = {};
    contextRef.current = DEFAULT_CONTEXT;

    try {
      const [
        lastShownAtRaw,
        lastDismissedAtRaw,
        lastCtaAtRaw,
        lastVariantRaw,
        dismissHistoryRaw,
        dailyCountDateRaw,
        dailyCountRaw,
      ] = await AsyncStorage.multiGet([
        storageKeys.lastShownAt,
        storageKeys.lastDismissedAt,
        storageKeys.lastCtaAt,
        storageKeys.lastVariantId,
        storageKeys.dismissHistory,
        storageKeys.dailyCountDate,
        storageKeys.dailyCount,
      ]);

      lastShownAtRef.current = Number(lastShownAtRaw?.[1] || 0) || 0;
      lastDismissedAtRef.current = Number(lastDismissedAtRaw?.[1] || 0) || 0;
      lastCtaAtRef.current = Number(lastCtaAtRaw?.[1] || 0) || 0;
      lastVariantIdRef.current = String(lastVariantRaw?.[1] || "");

      const now = Date.now();
      dismissHistoryRef.current = toDismissHistory(dismissHistoryRaw?.[1] || null).filter(
        (timestamp) => now - timestamp <= UPSSELL_CONFIG.fatigueWindowMs
      );

      const storedDate = String(dailyCountDateRaw?.[1] || "");
      const today = getDayKey(now);
      if (storedDate === today) {
        dailyCountDateRef.current = storedDate;
        dailyCountRef.current = Number(dailyCountRaw?.[1] || 0) || 0;
      } else {
        dailyCountDateRef.current = today;
        dailyCountRef.current = 0;
        void AsyncStorage.multiSet([
          [storageKeys.dailyCountDate, today],
          [storageKeys.dailyCount, "0"],
        ]);
      }
    } catch (error) {
      console.log("UPSELL HYDRATE ERROR:", error);
    } finally {
      setIsHydrated(true);
    }
  }, [storageKeys]);

  useEffect(() => {
    hydrateState();
  }, [hydrateState]);

  const pickVariant = useCallback((): PremiumUpsellVariant => {
    const pool = PREMIUM_UPSELL_VARIANTS.filter((item) => item.id !== lastVariantIdRef.current);
    const options = pool.length ? pool : PREMIUM_UPSELL_VARIANTS;
    const next = options[Math.floor(Math.random() * options.length)];
    return next;
  }, []);

  const trackBlockedReason = useCallback(
    (reason: BlockedReason, trigger: UpsellTrigger) => {
      const now = Date.now();
      const key = `${reason}:${trigger}`;
      const lastLogged = blockedReasonLogAtRef.current[key] || 0;
      if (now - lastLogged < UPSSELL_CONFIG.blockedEventThrottleMs) return;

      blockedReasonLogAtRef.current[key] = now;
      trackPremiumUpsellEvent("popup_blocked", {
        screen_where_shown: screenName,
        interaction_count: interactionCountRef.current,
        session_ms: now - sessionStartedAtRef.current,
        trigger_type: trigger,
        blocked_reason: reason,
      });
    },
    [screenName]
  );

  const evaluateBlockReason = useCallback(
    (trigger: UpsellTrigger): BlockedReason | null => {
      const now = Date.now();
      const sessionMs = now - sessionStartedAtRef.current;
      const context = contextRef.current;
      const sessionActivityPassed =
        interactionCountRef.current >= UPSSELL_CONFIG.minInteractionCount ||
        scrollDistanceRef.current >= UPSSELL_CONFIG.minScrollDistance;

      if (isPremium) return "paid_user";
      if (!isHydrated) return "not_hydrated";
      if (isVisible) return "already_visible";
      if (context.isLoading) return "loading";
      if (context.isBusy) return "busy";
      if (context.isModalOpen) return "modal_open";
      if (context.isKeyboardOpen) return "keyboard_open";
      if (context.isTransitioning) return "transitioning";
      if (context.isCriticalFlow) return "critical_flow";
      if (sessionMs < UPSSELL_CONFIG.minSessionMs) return "session_too_short";
      if (!sessionActivityPassed) return "insufficient_activity";
      if (sessionShownCountRef.current >= UPSSELL_CONFIG.maxShowsPerSession) return "session_cap";

      const today = getDayKey(now);
      if (dailyCountDateRef.current !== today) {
        dailyCountDateRef.current = today;
        dailyCountRef.current = 0;
        void AsyncStorage.multiSet([
          [storageKeys.dailyCountDate, today],
          [storageKeys.dailyCount, "0"],
        ]);
      }
      if (dailyCountRef.current >= UPSSELL_CONFIG.maxShowsPerDay) return "daily_cap";

      if (now - lastShownAtRef.current < UPSSELL_CONFIG.shownCooldownMs) return "shown_cooldown";

      const dynamicDismissCooldownMs =
        UPSSELL_CONFIG.dismissedCooldownBaseMs +
        Math.min(
          UPSSELL_CONFIG.dismissedCooldownMaxMs,
          dismissHistoryRef.current.length * UPSSELL_CONFIG.dismissedCooldownIncrementMs
        );
      if (now - lastDismissedAtRef.current < dynamicDismissCooldownMs) return "dismissed_cooldown";

      if (now - lastCtaAtRef.current < UPSSELL_CONFIG.ctaCooldownMs) return "cta_cooldown";

      dismissHistoryRef.current = dismissHistoryRef.current.filter(
        (timestamp) => now - timestamp <= UPSSELL_CONFIG.fatigueWindowMs
      );
      const fatigueScore = computeFatigueScore(dismissHistoryRef.current, now);
      if (fatigueScore >= UPSSELL_CONFIG.fatigueMaxScore) return "fatigue_suppressed";

      const chance = UPSSELL_CONFIG.chanceByTrigger[trigger];
      if (Math.random() > chance) return "random_hold";

      return null;
    },
    [isHydrated, isPremium, isVisible, storageKeys.dailyCount, storageKeys.dailyCountDate]
  );

  const evaluateAndShow = useCallback(
    (trigger: UpsellTrigger, reason: string) => {
      const blockedReason = evaluateBlockReason(trigger);
      if (blockedReason) {
        trackBlockedReason(blockedReason, trigger);
        return;
      }

      const chosenVariant = pickVariant();
      const now = Date.now();
      const today = getDayKey(now);
      lastShownAtRef.current = now;
      lastVariantIdRef.current = chosenVariant.id;
      sessionShownCountRef.current += 1;
      if (dailyCountDateRef.current !== today) {
        dailyCountDateRef.current = today;
        dailyCountRef.current = 0;
      }
      dailyCountRef.current += 1;

      setActiveVariant(chosenVariant);
      setIsVisible(true);

      void AsyncStorage.multiSet([
        [storageKeys.lastShownAt, String(now)],
        [storageKeys.lastVariantId, chosenVariant.id],
        [storageKeys.dailyCountDate, dailyCountDateRef.current],
        [storageKeys.dailyCount, String(dailyCountRef.current)],
      ]);

      const payload = {
        screen_where_shown: screenName,
        variant_id: chosenVariant.id,
        interaction_count: interactionCountRef.current,
        session_ms: now - sessionStartedAtRef.current,
        reason,
        trigger_type: trigger,
      };
      trackPremiumUpsellEvent("popup_shown", payload);
      trackPremiumUpsellEvent("popup_variant_used", payload);
    },
    [evaluateBlockReason, pickVariant, screenName, storageKeys, trackBlockedReason]
  );

  const setContext = useCallback((nextContext: Partial<UpsellContextState>) => {
    contextRef.current = {
      ...contextRef.current,
      ...nextContext,
    };
  }, []);

  const dismissUpsell = useCallback(
    (reason: string = "dismissed") => {
      if (!isVisible) return;

      const now = Date.now();
      lastDismissedAtRef.current = now;
      setIsVisible(false);

      const shouldAddToFatigue = reason !== "cta_clicked";
      if (shouldAddToFatigue) {
        dismissHistoryRef.current = [...dismissHistoryRef.current, now].filter(
          (timestamp) => now - timestamp <= UPSSELL_CONFIG.fatigueWindowMs
        );
      }

      void AsyncStorage.multiSet([
        [storageKeys.lastDismissedAt, String(now)],
        [storageKeys.dismissHistory, JSON.stringify(dismissHistoryRef.current)],
      ]);

      trackPremiumUpsellEvent("popup_dismissed", {
        screen_where_shown: screenName,
        variant_id: activeVariant?.id,
        reason,
      });
    },
    [activeVariant?.id, isVisible, screenName, storageKeys]
  );

  const onPrimaryCta = useCallback(() => {
    const now = Date.now();
    lastCtaAtRef.current = now;
    void AsyncStorage.setItem(storageKeys.lastCtaAt, String(now));

    trackPremiumUpsellEvent("popup_cta_clicked", {
      screen_where_shown: screenName,
      variant_id: activeVariant?.id,
      interaction_count: interactionCountRef.current,
      session_ms: now - sessionStartedAtRef.current,
    });
    dismissUpsell("cta_clicked");
  }, [activeVariant?.id, dismissUpsell, screenName, storageKeys]);

  const registerInteraction = useCallback(
    (reason: string) => {
      if (isPremium) return;
      interactionCountRef.current += 1;

      if (interactionCountRef.current % UPSSELL_CONFIG.interactionCheckEvery === 0) {
        evaluateAndShow("interaction", reason);
      }
    },
    [evaluateAndShow, isPremium]
  );

  const registerScroll = useCallback(
    (nextY: number) => {
      if (isPremium) return;

      const delta = Math.max(0, nextY - lastScrollYRef.current);
      lastScrollYRef.current = nextY;
      scrollDistanceRef.current += delta;

      if (scrollDistanceRef.current >= nextScrollCheckpointRef.current) {
        nextScrollCheckpointRef.current += UPSSELL_CONFIG.scrollCheckpointStep;
        evaluateAndShow("scroll_depth", "scroll_depth");
      }
    },
    [evaluateAndShow, isPremium]
  );

  return {
    isVisible,
    activeVariant,
    plans,
    featuredPlan: featuredPlan as PremiumPlan | null,
    setContext,
    registerInteraction,
    registerScroll,
    dismissUpsell,
    onPrimaryCta,
  };
}
