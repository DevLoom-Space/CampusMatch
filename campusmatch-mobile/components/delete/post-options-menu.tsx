import React from "react";
import { DestructiveActionSheet } from "@/components/delete/destructive-action-sheet";

type PostOptionsMenuProps = {
  visible: boolean;
  onDelete: () => void;
  onClose: () => void;
};

export function PostOptionsMenu({ visible, onDelete, onClose }: PostOptionsMenuProps) {
  return (
    <DestructiveActionSheet
      visible={visible}
      title="Post options"
      onDismiss={onClose}
      options={[
        {
          label: "Delete post",
          icon: "delete-outline",
          role: "destructive",
          onPress: onDelete,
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
