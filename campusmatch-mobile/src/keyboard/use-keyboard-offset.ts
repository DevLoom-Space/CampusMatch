import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Keyboard,
  KeyboardEvent,
  Platform,
} from "react-native";

type UseKeyboardOffsetOptions = {
  enabled?: boolean;
  bottomInset?: number;
  extraOffset?: number;
  subtractBottomInset?: boolean;
};

type UseKeyboardOffsetResult = {
  keyboardVisible: boolean;
  keyboardHeight: number;
  keyboardOffset: number;
  animatedKeyboardOffset: Animated.Value;
  dismissKeyboard: () => void;
};

const IOS_KEYBOARD_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const ANDROID_KEYBOARD_EASING = Easing.out(Easing.cubic);

export function useKeyboardOffset({
  enabled = true,
  bottomInset = 0,
  extraOffset = 0,
  subtractBottomInset = true,
}: UseKeyboardOffsetOptions = {}): UseKeyboardOffsetResult {
  const animatedKeyboardOffset = useRef(new Animated.Value(0)).current;
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [keyboardOffset, setKeyboardOffset] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setKeyboardVisible(false);
      setKeyboardHeight(0);
      setKeyboardOffset(0);
      animatedKeyboardOffset.stopAnimation();
      animatedKeyboardOffset.setValue(0);
      return undefined;
    }

    const animateToOffset = (
      visible: boolean,
      rawKeyboardHeight: number,
      duration?: number
    ) => {
      const sanitizedHeight = Math.max(0, rawKeyboardHeight || 0);
      const insetAdjustment = subtractBottomInset ? bottomInset : 0;
      const nextOffset = visible
        ? Math.max(0, sanitizedHeight - insetAdjustment + extraOffset)
        : 0;

      setKeyboardVisible(visible && sanitizedHeight > 0);
      setKeyboardHeight(sanitizedHeight);
      setKeyboardOffset(nextOffset);

      Animated.timing(animatedKeyboardOffset, {
        toValue: nextOffset,
        duration:
          typeof duration === "number" && Number.isFinite(duration)
            ? Math.max(140, duration)
            : Platform.OS === "ios"
              ? 240
              : 220,
        easing: Platform.OS === "ios" ? IOS_KEYBOARD_EASING : ANDROID_KEYBOARD_EASING,
        useNativeDriver: false,
      }).start();
    };

    const handleShow = (event: KeyboardEvent) => {
      animateToOffset(true, event.endCoordinates?.height || 0, event.duration);
    };

    const handleHide = (event?: KeyboardEvent) => {
      animateToOffset(false, 0, event?.duration);
    };

    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const changeFrameEvent =
      Platform.OS === "ios" ? "keyboardWillChangeFrame" : "keyboardDidShow";

    const subscriptions = [
      Keyboard.addListener(showEvent, handleShow),
      Keyboard.addListener(hideEvent, handleHide),
      Keyboard.addListener(changeFrameEvent, handleShow),
    ];

    return () => {
      subscriptions.forEach((subscription) => subscription.remove());
    };
  }, [
    animatedKeyboardOffset,
    bottomInset,
    enabled,
    extraOffset,
    subtractBottomInset,
  ]);

  return {
    keyboardVisible,
    keyboardHeight,
    keyboardOffset,
    animatedKeyboardOffset,
    dismissKeyboard: Keyboard.dismiss,
  };
}
