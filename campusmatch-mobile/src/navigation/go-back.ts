import { Href, router } from "expo-router";
import { useAuthStore } from "@/src/api/store/authStore";

type GoBackOrFallbackOptions = {
  signedInFallback: Href;
  signedOutFallback?: Href;
  replace?: boolean;
};

export function goBackOrFallback({
  signedInFallback,
  signedOutFallback,
  replace = true,
}: GoBackOrFallbackOptions) {
  if (router.canGoBack()) {
    router.back();
    return;
  }

  const accessToken = useAuthStore.getState().accessToken;
  const fallback = (accessToken
    ? signedInFallback
    : signedOutFallback ?? signedInFallback) as Href;

  if (replace) {
    router.replace(fallback);
    return;
  }

  router.push(fallback);
}
