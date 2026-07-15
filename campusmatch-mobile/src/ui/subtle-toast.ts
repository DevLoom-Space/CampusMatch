import { Platform, ToastAndroid } from "react-native";

export function showSubtleErrorToast(message: string) {
  if (!message) {
    return;
  }

  if (Platform.OS === "android") {
    ToastAndroid.show(message, ToastAndroid.SHORT);
    return;
  }

  // Keep iOS feedback lightweight and non-blocking.
  if (__DEV__) {
    console.log("[toast]", message);
  }
}
