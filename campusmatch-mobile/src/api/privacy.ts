import { api } from "./client";

export type BlockedUser = {
  id: string;
  user_id: string;
  username: string;
  full_name: string;
  avatar_image_url: string;
  created_at: string;
};

export type LastSeenVisibility = "everyone" | "matches" | "nobody";

export type PrivacySettings = {
  last_seen_visibility: LastSeenVisibility;
};

export async function getBlockedUsers() {
  const response = await api.get("/auth/privacy/blocks/");
  return response.data as { results: BlockedUser[] };
}

export async function blockUser(username: string) {
  const response = await api.post("/auth/privacy/blocks/", { username });
  return response.data as BlockedUser;
}

export async function unblockUser(blockId: string) {
  const response = await api.delete(`/auth/privacy/blocks/${blockId}/`);
  return response.data as { unblocked: boolean };
}

export async function getPrivacySettings() {
  const response = await api.get("/auth/privacy/settings/");
  return response.data as PrivacySettings;
}

export async function updatePrivacySettings(payload: Partial<PrivacySettings>) {
  const response = await api.patch("/auth/privacy/settings/", payload);
  return response.data as PrivacySettings;
}
