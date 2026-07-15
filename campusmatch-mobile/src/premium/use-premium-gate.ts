import { useCallback, useEffect, useState } from "react";
import { getMe } from "@/src/api/auth";

export function usePremiumGate() {
  const [isPremium, setIsPremium] = useState(false);
  const [isVerified, setIsVerified] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showUpsell, setShowUpsell] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const me = await getMe();
        setIsPremium(!!me.is_premium);
        setIsVerified(!!me.is_verified);
      } catch {
        setIsPremium(false);
        setIsVerified(false);
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, []);

  const requirePremium = useCallback(() => {
    if (isPremium) return true;
    setShowUpsell(true);
    return false;
  }, [isPremium]);

  return {
    isPremium,
    isVerified,
    loading,
    showUpsell,
    requirePremium,
    closeUpsell: () => setShowUpsell(false),
  };
}
