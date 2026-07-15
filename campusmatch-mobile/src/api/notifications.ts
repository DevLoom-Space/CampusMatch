import { api } from "./client";

export type AppNotification = {
  id: string;
  notification_type:
    | "new_match"
    | "message"
    | "message_reaction"
    | "message_request"
    | "missed_call"
    | "profile_like"
    | "liked_you"
    | "post_like"
    | "post_comment"
    | "comment_like"
    | "profile_visit"
    | "story_liked"
    | "started_following";
  is_read: boolean;
  created_at: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_avatar: string | null;
  actor_campus?: string | null;
  metadata?: Record<string, unknown> | null;
  status_id?: string | null;
  status_owner_id?: string | null;
  liker_user_id?: string | null;
  notification_payload?: {
    type?: string;
    targetUserId?: string | null;
    likerCampus?: string | null;
    likerAvatar?: string | null;
    viewerUserId?: string | null;
    viewerFirstName?: string | null;
    viewerCampus?: string | null;
    teaserLine?: string | null;
    isPremiumViewable?: boolean;
    isAggregated?: boolean;
    aggregatedLikeCount?: number | null;
    gatedAction?: "upgrade_profile_viewers" | string | null;
    matchId?: string | null;
    messageId?: string | null;
    emoji?: string | null;
    requestId?: string | null;
    callId?: string | null;
    callType?: string | null;
    postId?: string | null;
    commentId?: string | null;
    preview?: string | null;
    statusId?: string | null;
    statusOwnerId?: string | null;
    likerUserId?: string | null;
    storyIndex?: number | null;
  } | null;
};

export type NotificationsResponse = {
  results: AppNotification[];
  unread_count: number;
};

export async function getNotifications(): Promise<NotificationsResponse> {
  const response = await api.get("/auth/notifications/");
  return response.data as NotificationsResponse;
}

export async function markNotificationsRead(): Promise<void> {
  await api.post("/auth/notifications/mark-read/");
}

export async function deleteNotification(notificationId: string): Promise<void> {
  await api.delete(`/auth/notifications/${notificationId}/`);
}

export async function clearAllNotifications(): Promise<{ deleted_count: number }> {
  const response = await api.delete("/auth/notifications/clear-all/");
  return response.data as { deleted_count: number };
}
