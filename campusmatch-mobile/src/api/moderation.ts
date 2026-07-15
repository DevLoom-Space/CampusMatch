import { api } from "./client";

export type ReportReason =
  | "spam"
  | "harassment"
  | "nudity"
  | "hate"
  | "violence"
  | "impersonation"
  | "underage"
  | "other";

export const REPORT_REASON_OPTIONS: readonly {
  value: ReportReason;
  label: string;
  icon: string;
}[] = [
  { value: "spam", label: "Spam / Scam", icon: "report-gmailerrorred" },
  { value: "harassment", label: "Harassment / Bullying", icon: "sms-failed" },
  { value: "nudity", label: "Nudity / Sexual content", icon: "visibility-off" },
  { value: "hate", label: "Hate speech", icon: "gpp-bad" },
  { value: "violence", label: "Violence / Threats", icon: "warning-amber" },
  { value: "impersonation", label: "Impersonation", icon: "content-copy" },
  { value: "underage", label: "Underage", icon: "child-care" },
  { value: "other", label: "Other", icon: "more-horiz" },
];

export type ReportUserPayload = {
  reason: ReportReason;
  details?: string;
};

export type ReportUserResponse = {
  reported: boolean;
  message?: string;
};

export type ReportPostPayload = ReportUserPayload;

export type ReportPostResponse = ReportUserResponse;

export async function reportUser(
  userId: string,
  payload: ReportUserPayload
): Promise<ReportUserResponse> {
  const response = await api.post(`/moderation/report/${userId}/`, payload);
  return response.data as ReportUserResponse;
}

export async function reportPost(
  postId: string,
  payload: ReportPostPayload
): Promise<ReportPostResponse> {
  const response = await api.post(`/moderation/report-post/${postId}/`, payload);
  return response.data as ReportPostResponse;
}
