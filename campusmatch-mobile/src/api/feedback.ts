import { api } from "./client";

export type FeedbackCategory = "bug" | "feature_request" | "ui_issue" | "other";

export async function submitFeedback(payload: {
  category: FeedbackCategory;
  message: string;
  source?: string;
}) {
  const response = await api.post("/auth/feedback/", payload);
  return response.data as {
    message: string;
    id: string;
    status: string;
  };
}
