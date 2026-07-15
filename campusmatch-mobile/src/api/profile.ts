import { api } from "./client";

export type ProfilePayload = {
  username?: string;
  full_name?: string;
  bio?: string;
  gender?: "male" | "female" | "other" | "";
  date_of_birth?: string | null;
  looking_for_gender?: "male" | "female" | "other" | "";
  major?: string;
  year_of_study?: string;
  interests?: string;
  hobbies?: string;
  height_cm?: number | null;
  avatar_image_url?: string;
  cover_image_url?: string;
};

export type MyProfile = {
  id: string;
  user_id?: string;
  username?: string;
  display_handle?: string | null;
  full_name: string;
  bio: string;
  gender: string;
  date_of_birth: string | null;
  looking_for_gender: string;
  major: string;
  year_of_study: string;
  interests?: string;
  hobbies?: string;
  height_cm?: number | null;
  avatar_image_url?: string;
  cover_image_url?: string;
  photos?: { id: string; image_url: string }[];
  last_active_at: string | null;
  created_at: string;
  updated_at: string;
};

export type UsernameAvailabilityResponse = {
  username: string;
  display_handle: string;
  available: boolean;
  is_current_user: boolean;
  suggestions: string[];
};

export async function getProfile() {
  const response = await api.get("/profile/me/");
  return response.data as MyProfile;
}

export async function updateProfile(payload: ProfilePayload) {
  const response = await api.patch("/profile/me/", payload);
  return response.data as MyProfile;
}

export async function checkUsernameAvailability(username: string) {
  const response = await api.get("/profile/username/availability/", {
    params: { username },
  });
  return response.data as UsernameAvailabilityResponse;
}

export async function uploadProfileMedia(params: {
  uri: string;
  name: string;
  type?: string;
}) {
  const formData = new FormData();
  formData.append("file", {
    uri: params.uri,
    name: params.name,
    type: params.type || "image/jpeg",
  } as any);

  const response = await api.post("/profile/photos/upload/", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

  return response.data as {
    url: string;
    name: string;
    size: number | null;
    content_type: string | null;
  };
}

export async function scheduleProfileNudge() {
  const response = await api.post("/profile/skip_nudge/");
  return response.data;
}

export async function createProfilePhoto(payload: {
  image_url: string;
  is_primary?: boolean;
}) {
  const response = await api.post("/profile/photos/", payload);
  return response.data as { id: string; image_url: string; is_primary: boolean };
}

export async function getPublicProfile(userId: string) {
  const response = await api.get(`/discovery/profile/${userId}/`);
  return response.data;
}

export function isProfileSetupComplete(profile: Partial<MyProfile> | null | undefined) {
  if (!profile) return false;

  const hasProfilePhoto = Boolean(
    profile.photos?.length || profile.avatar_image_url?.trim()
  );

  return Boolean(
    profile.full_name?.trim() &&
      profile.gender?.trim() &&
      profile.date_of_birth &&
      profile.year_of_study?.trim() &&
      profile.major?.trim() &&
      profile.interests?.trim() &&
      profile.hobbies?.trim() &&
      profile.height_cm &&
      hasProfilePhoto
  );
}
