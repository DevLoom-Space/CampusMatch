import React, { useMemo } from "react";
import { PremiumPlan } from "@/src/subscriptions/plans";
import { PremiumUpsellVariant } from "@/src/upsell/use-premium-upsell-manager";
import { PremiumUpsellBenefit, PremiumUpsellModal } from "@/components/premium/premium-upsell-modal";

type PremiumUpsellPopupProps = {
  visible: boolean;
  variant: PremiumUpsellVariant | null;
  featuredPlan: PremiumPlan | null;
  onPrimaryAction: () => void;
  onSecondaryAction: () => void;
  onRequestClose: () => void;
};

export function PremiumUpsellPopup({
  visible,
  variant,
  featuredPlan,
  onPrimaryAction,
  onSecondaryAction,
  onRequestClose,
}: PremiumUpsellPopupProps) {
  const benefits = useMemo<PremiumUpsellBenefit[]>(() => {
    if (!featuredPlan) return [];
    return featuredPlan.perks.slice(0, 4).map((perk) => ({ title: perk }));
  }, [featuredPlan]);

  if (!visible || !variant) return null;

  return (
    <PremiumUpsellModal
      visible={visible}
      title={variant.title}
      subtitle={variant.subtitle}
      benefits={benefits}
      ctaLabel={variant.ctaLabel}
      secondaryLabel={variant.secondaryLabel}
      badgeText={variant.badgeText || "CampusMatch Premium"}
      triggerSource="premium_feature"
      featuredPlan={featuredPlan}
      onClose={onRequestClose}
      onSecondaryAction={onSecondaryAction}
      onUpgrade={onPrimaryAction}
    />
  );
}