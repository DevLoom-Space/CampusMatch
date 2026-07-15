import React from "react";
import { DestructiveActionSheet } from "@/components/delete/destructive-action-sheet";

type StoryOptionsMenuProps = {
  visible: boolean;
  deleting?: boolean;
  onDelete: () => void;
  onClose: () => void;
};

export function StoryOptionsMenu({
  visible,
  deleting = false,
  onDelete,
  onClose,
}: StoryOptionsMenuProps) {
  return (
    <DestructiveActionSheet
      visible={visible}
      title="Status actions"
      onDismiss={onClose}
      options={[
        {
          label: deleting ? "Deleting status..." : "Delete status",
          icon: "delete-outline",
          role: deleting ? "default" : "destructive",
          onPress: deleting ? onClose : onDelete,
        },
        {
          label: "Cancel",
          icon: "close",
          role: "cancel",
          onPress: onClose,
        },
      ]}
    />
  );
}
