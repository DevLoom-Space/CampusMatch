import { init, track } from "@amplitude/analytics-react-native";

export type PremiumUpsellEventName =
  | "popup_shown"
  | "popup_dismissed"
  | "popup_cta_clicked"
  | "popup_variant_used"
  | "popup_blocked";

export type PremiumUpsellEventPayload = {
  screen_where_shown: string;
  variant_id?: string;
  interaction_count?: number;
  session_ms?: number;
  reason?: string;
  trigger_type?: string;
  blocked_reason?: string;
};

const AMPLITUDE_API_KEY = process.env.EXPO_PUBLIC_AMPLITUDE_API_KEY;

let hasInitialized = false;
let hasWarnedMissingKey = false;

function ensureAnalyticsReady() {
  if (hasInitialized) return true;

  if (!AMPLITUDE_API_KEY) {
    if (__DEV__ && !hasWarnedMissingKey) {
      hasWarnedMissingKey = true;
      console.log(
        "PREMIUM UPSELL EVENT: analytics disabled (missing EXPO_PUBLIC_AMPLITUDE_API_KEY)"
      );
    }
    return false;
  }

  init(AMPLITUDE_API_KEY);
  hasInitialized = true;
  return true;
}

export function trackPremiumUpsellEvent(
  eventName: PremiumUpsellEventName,
  payload: PremiumUpsellEventPayload
) {
  if (!ensureAnalyticsReady()) {
    void eventName;
    void payload;
    return;
  }

  track(eventName, payload);
}
