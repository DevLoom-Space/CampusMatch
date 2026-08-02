import { useCallback, useEffect, useRef, useState } from "react";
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
  /**
   * "timing" (default) matches the previous behavior.
   * "spring" feels closer to the native iOS keyboard curve.
   */
  animationType?: "timing" | "spring";
};

type UseKeyboardOffsetResult = {
  keyboardVisible: boolean;
  keyboardHeight: number;
  keyboardOffset: number;
  /**
   * JS-driven Animated.Value. Safe to use with layout props
   * (paddingBottom, height, etc). Cannot use useNativeDriver.
   */
  animatedKeyboardOffset: Animated.Value;
  dismissKeyboard: () => void;
};

const IOS_KEYBOARD_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const ANDROID_KEYBOARD_EASING = Easing.out(Easing.cubic);

const DEFAULT_DURATION_IOS = 240;
const DEFAULT_DURATION_ANDROID = 220;
const MIN_DURATION = 140;

export function useKeyboardOffset({
  enabled = true,
  bottomInset = 0,
  extraOffset = 0,
  subtractBottomInset = true,
  animationType = "timing",
}: UseKeyboardOffsetOptions = {}): UseKeyboardOffsetResult {
  const animatedKeyboardOffset = useRef(new Animated.Value(0)).current;
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [keyboardOffset, setKeyboardOffset] = useState(0);

  // Keep frequently-changing config in a ref so the listener-setup
  // effect below doesn't need to depend on them directly. This avoids
  // tearing down/re-adding Keyboard listeners every time a parent
  // passes a new inline bottomInset/extraOffset value.
  const configRef = useRef({
    bottomInset,
    extraOffset,
    subtractBottomInset,
    animationType,
  });

  useEffect(() => {
    configRef.current = {
      bottomInset,
      extraOffset,
      subtractBottomInset,
      animationType,
    };
  }, [bottomInset, extraOffset, subtractBottomInset, animationType]);

  const resolveDuration = useCallback((rawDuration?: number) => {
    // Android's keyboardDidShow/Hide often report duration: 0 or omit it
    // entirely, since the OS doesn't reliably expose keyboard animation
    // timing there. Only trust the event's duration on iOS.
    if (
      Platform.OS === "ios" &&
      typeof rawDuration === "number" &&
      Number.isFinite(rawDuration) &&
      rawDuration > 0
    ) {
      return Math.max(MIN_DURATION, rawDuration);
    }
    return Platform.OS === "ios"
      ? DEFAULT_DURATION_IOS
      : DEFAULT_DURATION_ANDROID;
  }, []);

  const animateToOffset = useCallback(
    (visible: boolean, rawKeyboardHeight: number, rawDuration?: number) => {
      const { bottomInset, extraOffset, subtractBottomInset, animationType } =
        configRef.current;

      const sanitizedHeight = Math.max(0, rawKeyboardHeight || 0);
      const insetAdjustment = subtractBottomInset ? bottomInset : 0;
      const nextOffset = visible
        ? Math.max(0, sanitizedHeight - insetAdjustment + extraOffset)
        : 0;

      setKeyboardVisible(visible && sanitizedHeight > 0);
      setKeyboardHeight(sanitizedHeight);
      setKeyboardOffset(nextOffset);

      const duration = resolveDuration(rawDuration);
      const easing =
        Platform.OS === "ios" ? IOS_KEYBOARD_EASING : ANDROID_KEYBOARD_EASING;

      // Stop any in-flight animation first to avoid a one-frame flicker
      // if show/hide fires again before the previous animation settled.
      animatedKeyboardOffset.stopAnimation(() => {
        if (animationType === "spring") {
          Animated.spring(animatedKeyboardOffset, {
            toValue: nextOffset,
            useNativeDriver: false,
            bounciness: 0,
            speed: Platform.OS === "ios" ? 14 : 12,
          }).start();
        } else {
          Animated.timing(animatedKeyboardOffset, {
            toValue: nextOffset,
            duration,
            easing,
            useNativeDriver: false,
          }).start();
        }
      });
    },
    [animatedKeyboardOffset, resolveDuration]
  );

  const handleShow = useCallback(
    (event: KeyboardEvent) => {
      animateToOffset(true, event.endCoordinates?.height || 0, event.duration);
    },
    [animateToOffset]
  );

  const handleHide = useCallback(
    (event?: KeyboardEvent) => {
      animateToOffset(false, 0, event?.duration);
    },
    [animateToOffset]
  );

  useEffect(() => {
    if (!enabled) {
      setKeyboardVisible(false);
      setKeyboardHeight(0);
      setKeyboardOffset(0);
      animatedKeyboardOffset.stopAnimation();
      animatedKeyboardOffset.setValue(0);
      return undefined;
    }

    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

    const subscriptions = [
      Keyboard.addListener(showEvent, handleShow),
      Keyboard.addListener(hideEvent, handleHide),
    ];

    // keyboardWillChangeFrame is iOS-only and useful for tracking frame
    // changes mid-animation (e.g. switching between keyboard/autofill bar
    // heights). On Android this would just be a duplicate of showEvent,
    // so we don't register it there at all.
    if (Platform.OS === "ios") {
      subscriptions.push(
        Keyboard.addListener("keyboardWillChangeFrame", handleShow)
      );
    }

    return () => {
      subscriptions.forEach((subscription) => subscription.remove());
    };
    // Only re-subscribe when `enabled` changes or the handlers themselves
    // change identity (which only happens if animateToOffset's own deps
    // change, i.e. animatedKeyboardOffset/resolveDuration - both stable).
  }, [enabled, handleShow, handleHide, animatedKeyboardOffset]);

  return {
    keyboardVisible,
    keyboardHeight,
    keyboardOffset,
    animatedKeyboardOffset,
    dismissKeyboard: Keyboard.dismiss,
  };
}