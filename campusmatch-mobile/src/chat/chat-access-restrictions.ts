export type ChatRestrictionType =
  | "both_users_not_verified"
  | "match_required"
  | "mutual_follow_required"
  | "basic_chat_limit_reached";

export type ChatRestrictionModalContent = {
  type: ChatRestrictionType;
  title: string;
  body: string;
  primaryCta: string;
  secondaryCta: string;
};

export type ChatRestrictionContext = {
  isPremium: boolean;
  isVerified: boolean;
  isMatched: boolean;
  otherUserVerified: boolean;
};

export type ChatRestrictionErrorPayload = {
  detail: string;
  error: string;
  code: string | null;
  action: string | null;
  primaryCta: string | null;
  upgradeRequired: boolean;
};

const VERIFIED_TITLE = "Chat unavailable";
const VERIFIED_BODY =
  "Basic chat is only available when both users are verified campus users. Ask them to verify, wait until both of you are verified, or unlock Premium for more flexibility.";
const VERIFIED_PRIMARY = "Upgrade to Premium";
const VERIFIED_SECONDARY = "Got it";

const MATCH_TITLE = "Match required";
const MATCH_BODY =
  "You can only start chatting after both of you match each other. Keep exploring or upgrade to Premium for more advanced access features.";
const MATCH_PRIMARY = "See Premium";
const MATCH_SECONDARY = "Okay";

const FOLLOW_TITLE = "Follow each other to chat";
const FOLLOW_BODY =
  "Basic non-verified chat only works when both users follow each other. Follow back or unlock Premium for more flexibility.";
const FOLLOW_PRIMARY = "Upgrade to Premium";
const FOLLOW_SECONDARY = "Got it";

const LIMIT_TITLE = "Basic chat limit reached";
const LIMIT_BODY =
  "Your current plan allows limited messages per match. Upgrade to Premium to keep the conversation flowing.";
const LIMIT_PRIMARY = "Upgrade";
const LIMIT_SECONDARY = "Later";

export const CHAT_RESTRICTION_MODAL_COPY: Record<
  ChatRestrictionType,
  ChatRestrictionModalContent
> = {
  both_users_not_verified: {
    type: "both_users_not_verified",
    title: VERIFIED_TITLE,
    body: VERIFIED_BODY,
    primaryCta: VERIFIED_PRIMARY,
    secondaryCta: VERIFIED_SECONDARY,
  },
  match_required: {
    type: "match_required",
    title: MATCH_TITLE,
    body: MATCH_BODY,
    primaryCta: MATCH_PRIMARY,
    secondaryCta: MATCH_SECONDARY,
  },
  mutual_follow_required: {
    type: "mutual_follow_required",
    title: FOLLOW_TITLE,
    body: FOLLOW_BODY,
    primaryCta: FOLLOW_PRIMARY,
    secondaryCta: FOLLOW_SECONDARY,
  },
  basic_chat_limit_reached: {
    type: "basic_chat_limit_reached",
    title: LIMIT_TITLE,
    body: LIMIT_BODY,
    primaryCta: LIMIT_PRIMARY,
    secondaryCta: LIMIT_SECONDARY,
  },
};

function readString(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value.filter((item) => typeof item === "string").join(" ").trim();
  }
  return "";
}

export function getChatRestrictionErrorPayload(
  err: any
): ChatRestrictionErrorPayload {
  const responseData = err?.response?.data;
  const detail =
    readString(responseData?.detail) ||
    readString(responseData?.error) ||
    readString(err?.message);

  const rawCode = responseData?.code;
  const rawAction = responseData?.action;
  const rawPrimaryCta = responseData?.primary_cta;

  return {
    detail,
    error: readString(responseData?.error) || detail,
    code: typeof rawCode === "string" && rawCode.trim() ? rawCode.trim() : null,
    action:
      typeof rawAction === "string" && rawAction.trim()
        ? rawAction.trim()
        : null,
    primaryCta:
      typeof rawPrimaryCta === "string" && rawPrimaryCta.trim()
        ? rawPrimaryCta.trim()
        : null,
    upgradeRequired: Boolean(responseData?.upgrade_required),
  };
}

function detectRestrictionTypeFromCode(
  code: string | null
): ChatRestrictionType | null {
  switch ((code || "").toLowerCase()) {
    case "both_users_not_verified":
      return "both_users_not_verified";
    case "match_required":
      return "match_required";
    case "mutual_follow_required":
      return "mutual_follow_required";
    case "basic_chat_limit_reached":
      return "basic_chat_limit_reached";
    default:
      return null;
  }
}

function detectRestrictionTypeFromDetail(detail: string): ChatRestrictionType | null {
  const text = detail.toLowerCase();

  if (
    text.includes("both users are verified") ||
    text.includes("verified chat") ||
    text.includes("both users must be verified")
  ) {
    return "both_users_not_verified";
  }

  if (
    text.includes("only start chatting after both of you match") ||
    text.includes("match required") ||
    (text.includes("match") && text.includes("start chatting")) ||
    (text.includes("mutual") && text.includes("match"))
  ) {
    return "match_required";
  }

  if (
    text.includes("follow each other") ||
    text.includes("mutual follow") ||
    text.includes("follow back")
  ) {
    return "mutual_follow_required";
  }

  if (
    text.includes("limited to 3 messages per match") ||
    text.includes("free message limit") ||
    text.includes("message limit in this chat") ||
    text.includes("chat limit") ||
    text.includes("free chats are over") ||
    text.includes("continue messaging") ||
    text.includes("upgrade to premium") ||
    text.includes("premium subscription required")
  ) {
    return "basic_chat_limit_reached";
  }

  return null;
}

export function getChatRestrictionType(err: any): ChatRestrictionType | null {
  const payload = getChatRestrictionErrorPayload(err);
  const fromCode = detectRestrictionTypeFromCode(payload.code);
  if (fromCode) return fromCode;

  const detail = payload.detail;
  if (!detail) return null;
  return detectRestrictionTypeFromDetail(detail);
}

export function mapChatRestrictionErrorToModalContent(
  err: any,
  context: ChatRestrictionContext
): ChatRestrictionModalContent | null {
  const payload = getChatRestrictionErrorPayload(err);
  const fromError = getChatRestrictionType(err);
  if (fromError) {
    const base = CHAT_RESTRICTION_MODAL_COPY[fromError];
    return {
      ...base,
      body: payload.detail || base.body,
      primaryCta: payload.primaryCta || base.primaryCta,
    };
  }

  if (!context.isMatched) {
    return CHAT_RESTRICTION_MODAL_COPY.match_required;
  }

  if (!context.isPremium && context.isVerified && !context.otherUserVerified) {
    return CHAT_RESTRICTION_MODAL_COPY.both_users_not_verified;
  }

  return null;
}

export function mapChatRestrictionContextToModalContent(
  context: ChatRestrictionContext
): ChatRestrictionModalContent | null {
  if (!context.isMatched) {
    return CHAT_RESTRICTION_MODAL_COPY.match_required;
  }

  // Only pre-block when the verified-only restriction is certain from local context.
  // Mutual-follow eligibility for non-verified users remains backend-driven.
  if (!context.isPremium && context.isVerified && !context.otherUserVerified) {
    return CHAT_RESTRICTION_MODAL_COPY.both_users_not_verified;
  }

  return null;
}

export function getComposerRestrictionHint(
  content: ChatRestrictionModalContent | null
): string {
  if (!content) return "";

  if (content.type === "both_users_not_verified") {
    return "Chat unlocks when both users are verified or with Premium.";
  }
  if (content.type === "match_required") {
    return "Chat unlocks after a mutual match or with Premium features.";
  }
  if (content.type === "mutual_follow_required") {
    return "For basic non-verified chat, both users need to follow each other.";
  }
  return "Basic chat limit reached. Upgrade to keep the conversation flowing.";
}

export function isUpgradeRequiredChatError(err: any): boolean {
  const payload = getChatRestrictionErrorPayload(err);
  if (payload.upgradeRequired) return true;

  const code = (payload.code || "").toLowerCase();
  if (
    code.includes("premium") ||
    code.includes("upgrade") ||
    code === "basic_chat_limit_reached"
  ) {
    return true;
  }

  const message = payload.detail.toLowerCase();
  return (
    message.includes("premium subscription required") ||
    message.includes("only premium users") ||
    message.includes("limited to 3 messages per match") ||
    message.includes("free message limit") ||
    message.includes("upgrade to premium") ||
    message.includes("upgrade to continue messaging")
  );
}
