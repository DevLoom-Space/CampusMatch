import { api } from "./client";

export type MyReferralResponse = {
  code: string;
  referrals_count: number;
  who_liked_unlocked: boolean;
  who_liked_unlock_until: string | null;
  target_referrals: number;
  needed_for_reward: number;
  reward_hours: number;
  share_message: string;
  share_url: string;
};

export async function getMyReferral() {
  const response = await api.get("/referrals/me/");
  return response.data as MyReferralResponse;
}
