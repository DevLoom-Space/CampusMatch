import React from "react";
import { ChatRestrictionModalContent } from "@/src/chat/chat-access-restrictions";
import { PremiumUpsellModal } from "@/components/premium/premium-upsell-modal";

type ChatAccessRestrictionModalProps = {
  visible: boolean;
  content: ChatRestrictionModalContent | null;
  onPrimaryAction: () => void;
  onSecondaryAction: () => void;
  onRequestClose: () => void;
};

export function ChatAccessRestrictionModal({
  visible,
  content,
  onPrimaryAction,
  onSecondaryAction,
  onRequestClose,
}: ChatAccessRestrictionModalProps) {
  if (!visible || !content) return null;

  return (
    <PremiumUpsellModal
      visible={visible}
      title={content.title}
      subtitle={content.body}
      icon="lock"
      badgeText="Chat Access"
      ctaLabel={content.primaryCta}
      secondaryLabel={content.secondaryCta}
      triggerSource="chat_restriction"
      onUpgrade={onPrimaryAction}
      onSecondaryAction={onSecondaryAction}
      onClose={onRequestClose}
    />
  );
}
