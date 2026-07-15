export type PremiumPlan = {
  label: string;
  price: string;
  perks: string[];
  plan_code: "3d" | "7d" | "30d";
};

export const BASIC_VERIFIED_BENEFITS = [
  "3 messages per match",
  "Chat only when both users are matched and verified",
  "30 swipes per day in discovery",
];

export const BASIC_NON_VERIFIED_BENEFITS = [
  "30 swipes per day in discovery",
  "Chat only when both users are matched and follow each other",
  "Can post freely",
];

export const VERIFIED_PREMIUM_PLANS: PremiumPlan[] = [
  {
    plan_code: "3d",
    label: "3 days",
    price: "KES 79",
    perks: [
      "Unlimited swipes",
      "See who liked you",
      "Priority in discovery",
      "Message anyone",
      "Full access to all chat tools (video calls, voice calls, voice notes)",
    ],
  },
  {
    plan_code: "7d",
    label: "7 days",
    price: "KES 149",
    perks: [
      "Free 1 boost",
      "Unlimited swipes",
      "See who liked you",
      "Priority in discovery",
      "Message anyone",
      "Full access to all chat tools (video calls, voice calls, voice notes)",
    ],
  },
  {
    plan_code: "30d",
    label: "30 days",
    price: "KES 499",
    perks: [
      "Free 3 boosts",
      "Unlimited swipes",
      "See who liked you",
      "Priority in discovery",
      "Message anyone",
      "Full access to all chat tools (video calls, voice calls, voice notes)",
    ],
  },
];

export const NON_VERIFIED_PREMIUM_PLANS: PremiumPlan[] = [
  {
    plan_code: "3d",
    label: "3 days",
    price: "KES 119",
    perks: [
      "Unlimited swipes",
      "See who liked you",
      "Priority in discovery",
      "Message anyone",
      "Full access to all chat tools (video calls, voice calls, voice notes)",
    ],
  },
  {
    plan_code: "7d",
    label: "7 days",
    price: "KES 219",
    perks: [
      "Free 1 boost",
      "Unlimited swipes",
      "See who liked you",
      "Priority in discovery",
      "Message anyone",
      "Full access to all chat tools (video calls, voice calls, voice notes)",
    ],
  },
  {
    plan_code: "30d",
    label: "30 days",
    price: "KES 799",
    perks: [
      "Free 3 boosts",
      "Unlimited swipes",
      "See who liked you",
      "Priority in discovery",
      "Message anyone",
      "Full access to all chat tools (video calls, voice calls, voice notes)",
    ],
  },
];

export function getPremiumPlansForUser(isVerified: boolean): PremiumPlan[] {
  return isVerified ? VERIFIED_PREMIUM_PLANS : NON_VERIFIED_PREMIUM_PLANS;
}
