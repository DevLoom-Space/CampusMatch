/**
 * Notification configuration.
 * Central place for notification timing and behavior.
 */

export const PUSH_CONFIG = {
  RETRY_DELAY_MS: 1200,

  CHAT_NAVIGATION_DEDUPE_MS: 1500,

  CALL_NAVIGATION_DEDUPE_MS: 3000,
} as const;