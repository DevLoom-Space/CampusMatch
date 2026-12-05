import { api } from "./client";

export type LoginPayload = {
  email: string;
  password: string;
};

export type RegisterPayload = {
  email?: string;
  phone?: string;
  password: string;
  referral_code?: string;
};

export type GoogleAuthPayload = {
  id_token: string;
  referral_code?: string;
};

export type SubscriptionPlan = {
  plan_name: string;
  plan_code: string;
  status: "active" | "expired";
  ends_at: string | null;
  duration_days?: number | null;
};

export type MeResponse = {
  id: string;
  email: string | null;
  phone: string | null;
  username?: string | null;
  display_handle?: string | null;
  campus: string | null;
  is_email_verified: boolean;
  is_verified: boolean;
  is_campus_user?: boolean;
  is_premium: boolean;
  subscription_ends_at?: string | null;
  who_liked_unlock_until?: string | null;
  subscription_plan?: SubscriptionPlan;
  is_incognito: boolean;
  last_seen_visibility?: "everyone" | "matches" | "nobody";
};

export type PasswordResetRequestResponse = {
  message: string;
  email: string;
  expires_in_seconds: number;
  resend_after_seconds: number;
  delivery_mode?: "email" | "console";
  debug_code?: string | null;
};

export type PasswordResetVerifyResponse = {
  message: string;
  email: string;
  reset_token: string;
};

export type PasswordResetConfirmPayload = {
  email: string;
  reset_token: string;
  password: string;
  confirm_password: string;
};

export type ChangePasswordPayload = {
  current_password: string;
  new_password: string;
  confirm_password: string;
};

export async function loginUser(payload: LoginPayload) {
  const response = await api.post("/auth/login/", payload);
  return response.data;
}

export async function registerUser(payload: RegisterPayload) {
  const response = await api.post("/auth/register/", payload);
  return response.data as {
    id?: string;
    email?: string | null;
    username?: string | null;
    verification_sent?: boolean;
    verification_email?: string | null;
    expires_in_seconds?: number;
    resend_after_seconds?: number;
    delivery_mode?: "email" | "console";
    debug_code?: string | null;
  };
}

export async function googleAuth(payload: GoogleAuthPayload) {
  const response = await api.post("/auth/google/", payload);
  return response.data as {
    access: string;
    refresh: string;
    created: boolean;
  };
}

export async function getMe() {
  const response = await api.get("/auth/me/");
  return response.data as MeResponse;
}

export async function verifySchoolEmail(schoolEmail: string) {
  const response = await api.post("/auth/verify-email/", {
    school_email: schoolEmail,
  });
  return response.data as {
    message: string;
    school_email: string;
    expires_in_seconds: number;
    resend_after_seconds?: number;
    delivery_mode?: "email" | "console";
    debug_code?: string | null;
  };
}

export async function confirmSchoolEmailCode(schoolEmail: string, code: string) {
  const response = await api.post("/auth/verify-email/confirm/", {
    school_email: schoolEmail,
    code,
  });
  return response.data as {
    message: string;
    campus: string | null;
    is_email_verified: boolean;
    is_verified: boolean;
  };
}

export async function requestPasswordReset(email: string) {
  const response = await api.post("/auth/password-reset/request/", {
    email,
  });
  return response.data as PasswordResetRequestResponse;
}

export async function verifyPasswordResetCode(email: string, code: string) {
  const response = await api.post("/auth/password-reset/verify/", {
    email,
    code,
  });
  return response.data as PasswordResetVerifyResponse;
}

export async function confirmPasswordReset(
  payload: PasswordResetConfirmPayload
) {
  const response = await api.post("/auth/password-reset/confirm/", payload);
  return response.data as { message: string };
}

export async function changePassword(payload: ChangePasswordPayload) {
  const response = await api.post("/auth/password/change/", payload);
  return response.data as { message: string };
}

export async function saveExpoPushToken(
  expoPushToken: string,
  deviceId?: string
) {
  const response = await api.post("/auth/push-token/", {
    expo_push_token: expoPushToken,
    device_id: deviceId,
    platform: "android",
  });
  return response.data as { saved: boolean };
}

export async function removeExpoPushToken(expoPushToken: string) {
  const response = await api.delete("/auth/push-token/remove/", {
    data: { expo_push_token: expoPushToken },
  });
  return response.data as { removed: boolean };
}
