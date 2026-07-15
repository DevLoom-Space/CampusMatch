import React, { RefObject } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { AppAvatar } from "@/components/ui/app-avatar";

type PostCommentComposerProps = {
  value: string;
  onChangeText: (value: string) => void;
  onSubmit: () => void;
  submitting?: boolean;
  currentUserName?: string | null;
  currentUserAvatar?: string | null;
  inputRef?: RefObject<TextInput | null>;
};

export function PostCommentComposer({
  value,
  onChangeText,
  onSubmit,
  submitting = false,
  currentUserName,
  currentUserAvatar,
  inputRef,
}: PostCommentComposerProps) {
  const canSend = value.trim().length > 0 && !submitting;
  const initial = (currentUserName || "Y").charAt(0).toUpperCase();

  return (
    <View style={styles.wrap}>
      <AppAvatar
        uri={currentUserAvatar || null}
        name={currentUserName || initial}
        size={36}
        imageStyle={styles.avatar}
        fallbackStyle={[styles.avatar, styles.avatarFallback]}
        initialsStyle={styles.avatarInitial}
        logKey="post-comment-composer"
      />

      <Pressable
        style={styles.inputShell}
        onPress={() => {
          if (submitting) return;
          inputRef?.current?.focus();
        }}
        disabled={submitting}
      >
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          placeholder="Add a comment..."
          placeholderTextColor="#8F7D9C"
          disableFullscreenUI
          autoCorrect={false}
          showSoftInputOnFocus
          selectionColor="#8B5CF6"
          style={styles.input}
          multiline
          maxLength={280}
          textAlignVertical="top"
        />
      </Pressable>

      <Pressable
        style={({ pressed }) => [
          styles.sendButtonWrap,
          pressed && styles.sendButtonPressed,
          !canSend && styles.sendButtonDisabled,
        ]}
        onPress={onSubmit}
        disabled={!canSend}
      >
        <LinearGradient
          colors={["#A78BFA", "#8B5CF6", "#7C3AED"]}
          start={{ x: 0, y: 0.2 }}
          end={{ x: 1, y: 1 }}
          style={styles.sendButton}
        >
          {submitting ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.sendButtonText}>Send</Text>
          )}
        </LinearGradient>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    marginBottom: 4,
  },
  avatarFallback: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(229,207,242,0.96)",
  },
  avatarInitial: {
    color: "#684885",
    fontSize: 15,
    fontWeight: "800",
  },
  inputShell: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(220,201,237,0.96)",
    backgroundColor: "rgba(255,255,255,0.9)",
    paddingHorizontal: 14,
    paddingVertical: 3,
    minHeight: 48,
    justifyContent: "center",
    shadowColor: "#D8B4FE",
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  input: {
    color: "#422F52",
    fontSize: 14,
    lineHeight: 20,
    minHeight: 42,
    maxHeight: 104,
    paddingVertical: Platform.OS === "android" ? 8 : 10,
    includeFontPadding: false,
    backgroundColor: "transparent",
  },
  sendButtonWrap: {
    borderRadius: 18,
    overflow: "hidden",
    marginBottom: 2,
    shadowColor: "#8B5CF6",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 6,
  },
  sendButtonPressed: {
    transform: [{ scale: 0.98 }],
  },
  sendButtonDisabled: {
    opacity: 0.55,
  },
  sendButton: {
    minWidth: 74,
    minHeight: 46,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
  },
  sendButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
});
