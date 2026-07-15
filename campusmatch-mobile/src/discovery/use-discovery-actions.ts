import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import {
  getEligibleChatConnections,
  startMessageRequest,
  startOrOpenConversation,
} from "@/src/api/chat";
import { useChatUnreadStore } from "@/src/chat/chat-unread-store";
import { likeUser, passUser } from "@/src/api/discovery";
import { usePremiumGate } from "@/src/premium/use-premium-gate";
import { showSubtleErrorToast } from "@/src/ui/subtle-toast";

export type DiscoveryActionType = "like" | "pass";

export type DiscoveryProfileLite = {
  user_id: string;
  full_name: string;
  campus?: string | null;
  photos?: ({ image_url?: string | null } | string)[];
};

type UseDiscoveryActionsInput = {
  onDecisionRecorded: (userId: string, decision: DiscoveryActionType) => void;
  canAct: () => boolean;
  onSwipesLeftUpdate: (remaining: number | null) => void;
};

type BusyState = {
  like: boolean;
  pass: boolean;
  message: boolean;
};

type MessageNotice = {
  title: string;
  description: string;
  primaryCtaText: string;
  secondaryCtaText: string;
  onPrimaryAction: () => void;
};

type MatchNotice = {
  title: string;
  description: string;
  primaryCtaText: string;
  secondaryCtaText: string;
  onPrimaryAction: () => void;
};

type LikeResult = Awaited<ReturnType<typeof likeUser>>;
type PassResult = Awaited<ReturnType<typeof passUser>>;

export function useDiscoveryActions({
  onDecisionRecorded,
  canAct,
  onSwipesLeftUpdate,
}: UseDiscoveryActionsInput) {
  const swipeLimitAlertMessage =
    "Your 30 swipes per day are used up. Upgrade to Premium for unlimited discovery.";
  const premiumGate = usePremiumGate();
  const refreshUnread = useChatUnreadStore((state) => state.refreshUnread);
  const [busyByUser, setBusyByUser] = useState<Record<string, BusyState>>({});
  const [feedbackByUser, setFeedbackByUser] = useState<Record<string, DiscoveryActionType>>({});
  const [messageNotice, setMessageNotice] = useState<MessageNotice | null>(null);
  const [matchNotice, setMatchNotice] = useState<MatchNotice | null>(null);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setBusy = useCallback((userId: string, patch: Partial<BusyState>) => {
    setBusyByUser((current) => ({
      ...current,
      [userId]: {
        ...(current[userId] || { like: false, pass: false, message: false }),
        ...patch,
      },
    }));
  }, []);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
        redirectTimerRef.current = null;
      }
    };
  }, []);

  const showFeedback = useCallback((userId: string, decision: DiscoveryActionType) => {
    setFeedbackByUser((current) => ({ ...current, [userId]: decision }));
    setTimeout(() => {
      setFeedbackByUser((current) => {
        if (!current[userId]) return current;
        const next = { ...current };
        delete next[userId];
        return next;
      });
    }, 760);
  }, []);

  const like = useCallback(
    async (profile: DiscoveryProfileLite) => {
      if (!profile.user_id || !canAct()) return null;

      try {
        setBusy(profile.user_id, { like: true });
        const result = await likeUser(profile.user_id);
        onSwipesLeftUpdate(typeof result.swipes_left === "number" ? result.swipes_left : null);
        onDecisionRecorded(profile.user_id, "like");
        showFeedback(profile.user_id, "like");

        if (result?.match) {
          setMatchNotice({
            title: "It's a match!",
            description: `You and ${profile.full_name.split(" ")[0]} liked each other. Start the convo now ✨`,
            primaryCtaText: "Open Chat",
            secondaryCtaText: "Keep swiping",
            onPrimaryAction: () => {
              setMatchNotice(null);
              router.push("/(tabs)/chat" as any);
            },
          });
        }

        return result as LikeResult;
      } catch (error: any) {
        const detailRaw = String(
          error?.response?.data?.detail || error?.response?.data?.error || ""
        );
        const detail = detailRaw.toLowerCase();
        if (
          detail.includes("daily swipe limit")
          || detail.includes("30 swipes per day")
          || detail.includes("upgrade to premium")
        ) {
          Alert.alert("Swipe limit reached", swipeLimitAlertMessage);
        } else {
          showSubtleErrorToast("Couldn't like right now.");
        }
        return null;
      } finally {
        setBusy(profile.user_id, { like: false });
      }
    },
    [canAct, onDecisionRecorded, onSwipesLeftUpdate, setBusy, showFeedback]
  );

  const pass = useCallback(
    async (profile: DiscoveryProfileLite) => {
      if (!profile.user_id || !canAct()) return null;

      try {
        setBusy(profile.user_id, { pass: true });
        const result = await passUser(profile.user_id);
        onSwipesLeftUpdate(typeof result.swipes_left === "number" ? result.swipes_left : null);
        onDecisionRecorded(profile.user_id, "pass");
        showFeedback(profile.user_id, "pass");
        return result as PassResult;
      } catch (error: any) {
        const detailRaw = String(
          error?.response?.data?.detail || error?.response?.data?.error || ""
        );
        const detail = detailRaw.toLowerCase();
        if (
          detail.includes("daily swipe limit")
          || detail.includes("30 swipes per day")
          || detail.includes("upgrade to premium")
        ) {
          Alert.alert("Swipe limit reached", swipeLimitAlertMessage);
        } else {
          showSubtleErrorToast("Couldn't pass right now.");
        }
        return null;
      } finally {
        setBusy(profile.user_id, { pass: false });
      }
    },
    [canAct, onDecisionRecorded, onSwipesLeftUpdate, setBusy, showFeedback]
  );

  const message = useCallback(
    async (profile: DiscoveryProfileLite) => {
      if (!profile.user_id) return;
      if (!premiumGate.requirePremium()) return;

      try {
        setBusy(profile.user_id, { message: true });
        const eligible = await getEligibleChatConnections();
        const connection = (eligible.results || []).find(
          (item) => String(item.user_id) === String(profile.user_id)
        );

        const openChatThread = (matchId: string) => {
          const photo = profile.photos?.length
            ? typeof profile.photos[0] === "string"
              ? profile.photos[0]
              : profile.photos[0]?.image_url || ""
            : "";

          router.push("/(tabs)/chat" as any);
          requestAnimationFrame(() => {
            router.push({
              pathname: `/chat/${matchId}` as any,
              params: {
                name: profile.full_name,
                campus: profile.campus || "",
                photo,
              },
            });
          });
        };

        if (connection?.existing_match_id) {
          openChatThread(connection.existing_match_id);
          return;
        }

        if (connection) {
          const directChat = await startOrOpenConversation(profile.user_id);
          openChatThread(directChat.match_id);
          return;
        }

        const request = await startMessageRequest({
          userId: profile.user_id,
          content: `Hey ${profile.full_name.split(" ")[0]}, I'd like to connect with you.`,
        });

        if (request.flow === "direct_chat") {
          openChatThread(request.match_id);
          return;
        }

        if ("match" in request && request.match) {
          openChatThread(request.match);
          return;
        }

        void refreshUnread(null, "message_request_sent");
        setMessageNotice({
          title: "Request sent 💌",
          description: "Your message request is in Message Requests ✨",
          primaryCtaText: "Open Requests",
          secondaryCtaText: "Keep browsing",
          onPrimaryAction: () => {
            if (redirectTimerRef.current) {
              clearTimeout(redirectTimerRef.current);
              redirectTimerRef.current = null;
            }
            setMessageNotice(null);
            router.push("/chat/requests" as any);
          },
        });

        if (redirectTimerRef.current) {
          clearTimeout(redirectTimerRef.current);
        }
        redirectTimerRef.current = setTimeout(() => {
          redirectTimerRef.current = null;
          setMessageNotice(null);
          router.push("/(tabs)/chat" as any);
        }, 650);
      } catch (error: any) {
        const responseData = error?.response?.data || {};
        const detailRaw = String(
          responseData?.detail || responseData?.error || error?.message || ""
        );
        const detail = detailRaw.toLowerCase();
        const action = String(responseData?.action || "").toLowerCase();

        if (action === "review_incoming_request") {
          setMessageNotice({
            title: "Review their request",
            description:
              "They already sent you a message request. Open Requests to approve it and move the chat forward cleanly.",
            primaryCtaText: "Open Requests",
            secondaryCtaText: "Close",
            onPrimaryAction: () => {
              setMessageNotice(null);
              router.push("/chat/requests" as any);
            },
          });
        } else if (detail.includes("pending request")) {
          setMessageNotice({
            title: "Request already pending",
            description:
              "You already sent a message request to this person. Open Chat to view requests and continue from there.",
            primaryCtaText: "Open Chat",
            secondaryCtaText: "Close",
            onPrimaryAction: () => {
              setMessageNotice(null);
              router.push("/(tabs)/chat" as any);
            },
          });
        } else {
          setMessageNotice({
            title: "Message unavailable",
            description: detailRaw || "Could not open messaging right now. Please try again.",
            primaryCtaText: "Open Chat",
            secondaryCtaText: "Close",
            onPrimaryAction: () => {
              setMessageNotice(null);
              router.push("/(tabs)/chat" as any);
            },
          });
        }
      } finally {
        setBusy(profile.user_id, { message: false });
      }
    },
    [premiumGate, refreshUnread, setBusy]
  );

  const closeMessageNotice = useCallback(() => {
    if (redirectTimerRef.current) {
      clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = null;
    }
    setMessageNotice(null);
  }, []);

  const closeMatchNotice = useCallback(() => {
    setMatchNotice(null);
  }, []);

  const getBusy = useCallback(
    (userId: string) => busyByUser[userId] || { like: false, pass: false, message: false },
    [busyByUser]
  );

  const getFeedback = useCallback((userId: string) => feedbackByUser[userId], [feedbackByUser]);

  return useMemo(
    () => ({
      premiumGate,
      like,
      pass,
      message,
      matchNotice,
      messageNotice,
      closeMatchNotice,
      closeMessageNotice,
      getBusy,
      getFeedback,
    }),
    [
      closeMatchNotice,
      closeMessageNotice,
      getBusy,
      getFeedback,
      like,
      matchNotice,
      message,
      messageNotice,
      pass,
      premiumGate,
    ]
  );
}
