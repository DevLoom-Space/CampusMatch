import React from "react";
import { DestructiveActionSheet } from "@/components/delete/destructive-action-sheet";

type MessageLongPressMenuProps = {
  visible: boolean;
  canDeleteForEveryone: boolean;
  onDeleteForMe: () => void;
  onDeleteForEveryone: () => void;
  onClose: () => void;
};

export function MessageLongPressMenu({
  visible,
  canDeleteForEveryone,
  onDeleteForMe,
  onDeleteForEveryone,
  onClose,
}: MessageLongPressMenuProps) {
  return (
    <DestructiveActionSheet
      visible={visible}
      title="Message actions"
      onDismiss={onClose}
      options={[
        {
          label: "Delete for me",
          icon: "delete-outline",
          role: "destructive",
          onPress: onDeleteForMe,
        },
        ...(canDeleteForEveryone
          ? [
              {
                label: "Delete for everyone",
                icon: "delete-sweep",
                role: "destructive" as const,
                onPress: onDeleteForEveryone,
              },
            ]
          : []),
        {
          label: "Cancel",
          icon: "close",
          role: "cancel" as const,
          onPress: onClose,
        },
      ]}
    />
  );
}
