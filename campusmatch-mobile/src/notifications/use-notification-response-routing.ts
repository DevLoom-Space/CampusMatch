import { sendCallSignal } from "@/src/api/chat";
import { getChatPushMatchId } from "@/src/navigation/chat-route-helpers";

type RouterLike = {
  push: (target: any) => void;
};

type PushNotificationData = Record<string, unknown>;

type Params = {
  router: RouterLike;
  pathnameRef: { current: string };
  refreshNotifications: (reason?: string) => Promise<void>;
  openIncomingCallScreen: (data: PushNotificationData, autoAnswer?: boolean) => void;
  openChatThreadFromPush: (matchId: string) => boolean;
  openUserProfileScreen: (data: PushNotificationData) => boolean;
};

export function handleNotificationResponseRouting({
  router,
  pathnameRef,
  refreshNotifications,
  openIncomingCallScreen,
  openChatThreadFromPush,
  openUserProfileScreen,
}: Params) {
  return (response: {
    notification: { request: { content: { data?: PushNotificationData } } };
    actionIdentifier?: string;
  }) => {
    const data = response.notification.request.content.data || {};
    const type = String(data.type || "").toLowerCase();
    const storyId = String(data.status_id || data.story_id || "");
    const statusOwnerId = String(data.status_owner_id || data.actor_user_id || "");
    const actionIdentifier = String(response.actionIdentifier || "").toLowerCase();

    if (type !== "call") {
      void refreshNotifications(`tap:${type || "unknown"}`);
    }

    if (type === "call") {
      const matchId = String(data.match_id || "");
      const callId = String(data.call_id || "");
      const callType =
        String(data.call_type || "voice").toLowerCase() === "video"
          ? "video"
          : "voice";

      if (actionIdentifier === "decline" && matchId && callId) {
        void sendCallSignal(matchId, {
          action: "reject",
          call_type: callType,
          call_id: callId,
        });
        return;
      }

      openIncomingCallScreen(
        data as PushNotificationData,
        actionIdentifier === "answer"
      );
      return;
    }

    if ((type === "status_like" || type === "story_liked") && storyId) {
      router.push({
        pathname: "/stories/[storyId]",
        params: { storyId, statusOwnerId },
      } as any);
      return;
    }

    if (type === "message_request") {
      router.push("/chat/requests" as any);
      return;
    }

    if (type === "message_request_approved") {
      const approvedMatchId = getChatPushMatchId(data as PushNotificationData);
      if (approvedMatchId) {
        openChatThreadFromPush(approvedMatchId);
        return;
      }

      router.push("/(tabs)/chat" as any);
      return;
    }

    if (type === "follow" || type === "profile_visit") {
      if (openUserProfileScreen(data as PushNotificationData)) {
        return;
      }
    }

    if (type === "profile_like" || type === "liked_you") {
      router.push("/notifications" as any);
      return;
    }

    if (
      type === "message" ||
      type === "new_message" ||
      type === "match" ||
      type === "new_match"
    ) {
      const matchId = getChatPushMatchId(data as PushNotificationData);
      if (matchId) {
        openChatThreadFromPush(matchId);
        return;
      }

      router.push("/(tabs)/chat" as any);
      return;
    }

    router.push("/notifications" as any);
  };
}
