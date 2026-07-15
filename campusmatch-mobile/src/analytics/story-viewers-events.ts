import { init, track } from "@amplitude/analytics-react-native";
import { api } from "@/src/api/client";

export type StoryViewersPerfEventName =
  | "story_viewers_sheet_opened"
  | "story_viewers_page_loaded"
  | "story_viewers_page_prefetched"
  | "story_viewers_sheet_error";

export type StoryViewersPerfEventPayload = {
  story_id?: string;
  phase?: "initial" | "load_more" | "prefetch";
  duration_ms?: number;
  results_count?: number;
  audience_count?: number;
  has_next_cursor?: boolean;
  source?: "network" | "prefetch_cache";
  error_code?: string;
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
        "STORY VIEWERS PERF: analytics disabled (missing EXPO_PUBLIC_AMPLITUDE_API_KEY)"
      );
    }
    return false;
  }

  init(AMPLITUDE_API_KEY);
  hasInitialized = true;
  return true;
}

export function trackStoryViewersPerfEvent(
  eventName: StoryViewersPerfEventName,
  payload: StoryViewersPerfEventPayload
) {
  if (ensureAnalyticsReady()) {
    track(eventName, payload);
  }

  if (!__DEV__) {
    return;
  }

  void api
    .post("/stories/debug-telemetry/", {
      event_name: eventName,
      payload,
    })
    .catch(() => {
      // Best-effort debug telemetry fanout.
    });
}
