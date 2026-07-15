import React from "react";
import { useLocalSearchParams } from "expo-router";
import { ProfileViewScreen } from "@/components/profile-view/profile-view-screen";

export default function PublicProfileRoute() {
  const { userId, source } = useLocalSearchParams<{
    userId: string;
    source?: "discovery" | "home" | "feed" | "who-liked" | "other" | "preview";
  }>();

  if (__DEV__) {
    // Log route params for debugging navigation issues
    // eslint-disable-next-line no-console
    console.log('[PublicProfileRoute] route params', { userId, source });
  }

  return <ProfileViewScreen userId={String(userId || "")} source={source || "other"} />;
}
