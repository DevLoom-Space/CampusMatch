import React, { useCallback, useEffect, useRef } from "react";
import { AccessibilityInfo, AppState, Pressable, StyleSheet } from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient,
  Path,
  Stop,
} from "react-native-svg";

const GOLD = "#C6A15B";
const GOLD_LIGHT = "#F1D995";
const GOLD_MUTED = "#AFA07A";

export function WinkoraTabIcon({
  size,
  focused,
}: {
  size: number;
  focused: boolean;
}) {
  const orbitRotation = useSharedValue(0);
  const glowOpacity = useSharedValue(0);
  const heartScale = useSharedValue(1);
  const heartGlowOpacity = useSharedValue(0);
  const sparkleOpacity = useSharedValue(0.78);
  const orbitPauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const orbitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const twinkleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchRestartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const appActiveRef = useRef(AppState.currentState === "active");
  const touchAnimatingRef = useRef(false);
  const orbitAnimationRunningRef = useRef(false);
  const heartAnimationRunningRef = useRef(false);
  const [reduceMotion, setReduceMotion] = React.useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => undefined);

    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion
    );
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  const orbitStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${orbitRotation.value}deg` }],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    opacity: glowOpacity.value,
  }));

  const heartStyle = useAnimatedStyle(() => ({
    transform: [{ scale: heartScale.value }],
  }));

  const heartGlowStyle = useAnimatedStyle(() => ({
    opacity: heartGlowOpacity.value,
  }));

  const sparkleStyle = useAnimatedStyle(() => ({
    opacity: sparkleOpacity.value,
  }));

  const clearTimers = useCallback(() => {
    if (orbitPauseTimerRef.current) clearTimeout(orbitPauseTimerRef.current);
    if (orbitTimerRef.current) clearTimeout(orbitTimerRef.current);
    if (heartbeatTimerRef.current) clearTimeout(heartbeatTimerRef.current);
    if (twinkleTimerRef.current) clearTimeout(twinkleTimerRef.current);
    if (touchRestartTimerRef.current) clearTimeout(touchRestartTimerRef.current);
    orbitTimerRef.current = null;
    orbitPauseTimerRef.current = null;
    heartbeatTimerRef.current = null;
    twinkleTimerRef.current = null;
    touchRestartTimerRef.current = null;
  }, []);

  const animateHeartbeat = useCallback((strong = false) => {
    if (reduceMotion) return;
    if (heartAnimationRunningRef.current && !strong) return;
    heartAnimationRunningRef.current = true;
    heartScale.value = withSequence(
      withTiming(strong ? 1.075 : 1.055, { duration: strong ? 120 : 150 }),
      withTiming(strong ? 0.985 : 0.992, { duration: strong ? 105 : 130 }),
      withTiming(strong ? 1.035 : 1.025, { duration: strong ? 110 : 130 }),
      withTiming(1, { duration: strong ? 220 : 260 }),
    );
    heartGlowOpacity.value = withSequence(
      withTiming(strong ? 0.72 : 0.48, { duration: 150 }),
      withTiming(0.18, { duration: 180 }),
      withTiming(0, { duration: 260 }),
    );
    heartbeatTimerRef.current = setTimeout(() => {
      heartAnimationRunningRef.current = false;
    }, strong ? 780 : 720);
  }, [heartGlowOpacity, heartScale, reduceMotion]);

  const animateOrbit = useCallback((strong = false) => {
    if (reduceMotion) return;
    if (!strong && orbitAnimationRunningRef.current) return;
    orbitAnimationRunningRef.current = true;
    touchAnimatingRef.current = strong;

    if (strong) {
      cancelAnimation(orbitRotation);
      cancelAnimation(glowOpacity);
    }

    const direction = Math.random() > 0.5 ? 1 : -1;
    const distance = strong
      ? 520
      : (Math.random() > 0.45 ? 360 : 270);
    const duration = strong
      ? 620
      : (Math.random() > 0.55 ? 760 : 980);

    orbitRotation.value = withSequence(
      withTiming(direction * distance, { duration }),
      withTiming(direction * (distance - (strong ? 40 : 20)), { duration: 180 }),
      withTiming(0, { duration: strong ? 240 : 380 }),
    );
    glowOpacity.value = withSequence(
      withTiming(strong ? 0.9 : 0.58, { duration: 150 }),
      withTiming(strong ? 0.48 : 0.28, { duration: duration + 180 }),
      withTiming(0, { duration: 260 }),
    );

    if (strong) {
      sparkleOpacity.value = withSequence(
        withTiming(1, { duration: 100 }),
        withTiming(0.45, { duration: 180 }),
        withTiming(0.78, { duration: 320 }),
      );
    }

    if (!strong) {
      orbitTimerRef.current = setTimeout(() => {
        orbitAnimationRunningRef.current = false;
        touchAnimatingRef.current = false;
      }, duration + 820);
    } else {
      orbitTimerRef.current = setTimeout(() => {
        orbitAnimationRunningRef.current = false;
        touchAnimatingRef.current = false;
      }, 1040);
    }
  }, [glowOpacity, orbitRotation, reduceMotion, sparkleOpacity]);

  const animateTwinkle = useCallback(() => {
    if (reduceMotion) return;
    sparkleOpacity.value = withSequence(
      withTiming(1, { duration: 180 }),
      withTiming(0.42, { duration: 260 }),
      withTiming(0.78, { duration: 420 }),
    );
  }, [reduceMotion, sparkleOpacity]);

  const scheduleAutonomousMotion = useCallback(() => {
    if (reduceMotion || !appActiveRef.current) return;
    if (orbitTimerRef.current) clearTimeout(orbitTimerRef.current);

    const orbitPause = 1400 + Math.floor(Math.random() * 2600);
    orbitTimerRef.current = setTimeout(() => {
      animateOrbit(false);
      if (Math.random() > 0.52) animateHeartbeat(false);
      scheduleAutonomousMotion();
    }, orbitPause);

    if (!heartbeatTimerRef.current) {
      heartbeatTimerRef.current = setTimeout(() => {
        animateHeartbeat(false);
        heartbeatTimerRef.current = setTimeout(() => {
          heartbeatTimerRef.current = null;
        }, 800);
      }, 1600 + Math.floor(Math.random() * 2400));
    }

    if (!twinkleTimerRef.current) {
      twinkleTimerRef.current = setTimeout(() => {
        animateTwinkle();
        twinkleTimerRef.current = setTimeout(() => {
          twinkleTimerRef.current = null;
        }, 900);
      }, 1800 + Math.floor(Math.random() * 3200));
    }
  }, [animateHeartbeat, animateOrbit, animateTwinkle, reduceMotion]);

  useEffect(() => {
    clearTimers();
    if (!reduceMotion && appActiveRef.current) {
      animateOrbit(false);
      animateHeartbeat(false);
      animateTwinkle();
      orbitPauseTimerRef.current = setTimeout(() => {
        scheduleAutonomousMotion();
      }, 1600);
    }
    return clearTimers;
  }, [animateHeartbeat, animateOrbit, animateTwinkle, clearTimers, reduceMotion, scheduleAutonomousMotion]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      appActiveRef.current = nextState === "active";
      if (!appActiveRef.current) {
        clearTimers();
        cancelAnimation(orbitRotation);
        cancelAnimation(heartScale);
        cancelAnimation(heartGlowOpacity);
        cancelAnimation(glowOpacity);
        cancelAnimation(sparkleOpacity);
        orbitRotation.value = 0;
        heartScale.value = 1;
        heartGlowOpacity.value = 0;
        glowOpacity.value = 0;
        sparkleOpacity.value = 0.78;
      } else if (!reduceMotion) {
        scheduleAutonomousMotion();
      }
    });
    return () => subscription.remove();
  }, [
    clearTimers,
    focused,
    glowOpacity,
    heartGlowOpacity,
    heartScale,
    orbitRotation,
    reduceMotion,
    scheduleAutonomousMotion,
    sparkleOpacity,
  ]);

  const handleTouch = useCallback(() => {
    if (orbitTimerRef.current) clearTimeout(orbitTimerRef.current);
    if (touchRestartTimerRef.current) clearTimeout(touchRestartTimerRef.current);
    animateOrbit(true);
    animateHeartbeat(true);
    animateTwinkle();
    if (!reduceMotion && appActiveRef.current) {
      const restartDelay = 1800 + Math.floor(Math.random() * 2200);
      touchRestartTimerRef.current = setTimeout(() => {
        scheduleAutonomousMotion();
      }, restartDelay);
    }
  }, [
    animateHeartbeat,
    animateOrbit,
    animateTwinkle,
    reduceMotion,
    scheduleAutonomousMotion,
  ]);

  const color = focused ? GOLD : GOLD_MUTED;
  const iconSize = Math.max(size, 30);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Winkora"
      accessibilityState={{ selected: focused }}
      onPressIn={handleTouch}
      style={styles.shell}
      hitSlop={8}
    >
      <Animated.View style={[styles.glow, glowStyle]} />
      <Animated.View
        pointerEvents="none"
        style={[styles.heartGlow, heartGlowStyle]}
      />
      <Animated.View
        pointerEvents="none"
        style={[styles.iconOverlay, orbitStyle]}
      >
        <Svg width={iconSize} height={iconSize} viewBox="0 0 32 32">
          <Ellipse
            cx="16"
            cy="17"
            rx="12"
            ry="6.2"
            fill="none"
            stroke={color}
            strokeWidth="0.75"
            transform="rotate(-18 16 17)"
            opacity="0.95"
          />
          <Circle cx="27.2" cy="12.2" r="0.85" fill={GOLD_LIGHT} />
          <Circle cx="5.4" cy="21.1" r="0.55" fill={GOLD} />
        </Svg>
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[styles.iconOverlay, heartStyle]}
      >
        <Svg width={iconSize} height={iconSize} viewBox="0 0 32 32">
          <Defs>
            <LinearGradient id="winkoraHeartGold" x1="5" y1="5" x2="27" y2="27">
              <Stop offset="0" stopColor={GOLD_LIGHT} />
              <Stop offset="0.48" stopColor={GOLD} />
              <Stop offset="1" stopColor="#9F7B3C" />
            </LinearGradient>
          </Defs>
          <Path
            d="M16 25.2 C14.2 23.8 8.2 19.9 8.2 14.9 C8.2 12.2 10 10.5 12.3 10.5 C14 10.5 15.3 11.5 16 12.8 C16.7 11.5 18 10.5 19.7 10.5 C22 10.5 23.8 12.2 23.8 14.9 C23.8 19.9 17.8 23.8 16 25.2 Z"
            fill="url(#winkoraHeartGold)"
            stroke={GOLD_LIGHT}
            strokeWidth="0.35"
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[styles.iconOverlay, sparkleStyle]}
      >
        <Svg width={iconSize} height={iconSize} viewBox="0 0 32 32">
          <Defs>
            <LinearGradient id="winkoraSparkGold" x1="17" y1="3" x2="27" y2="14">
              <Stop offset="0" stopColor={GOLD_LIGHT} />
              <Stop offset="1" stopColor={GOLD} />
            </LinearGradient>
          </Defs>
          <Path
            d="M22.2 3.9 C22.8 7.1 23.7 8.1 26.9 8.7 C23.7 9.3 22.8 10.3 22.2 13.5 C21.6 10.3 20.7 9.3 17.5 8.7 C20.7 8.1 21.6 7.1 22.2 3.9 Z"
            fill="url(#winkoraSparkGold)"
          />
          <Circle cx="22.2" cy="8.7" r="0.8" fill={GOLD_LIGHT} />
          <Circle cx="11.2" cy="7.2" r="0.62" fill={GOLD_LIGHT} opacity="0.9" />
          <Path
            d="M7.2 8.1 C7.45 9.15 7.85 9.55 8.9 9.8 C7.85 10.05 7.45 10.45 7.2 11.5 C6.95 10.45 6.55 10.05 5.5 9.8 C6.55 9.55 6.95 9.15 7.2 8.1 Z"
            fill={GOLD}
            opacity="0.9"
          />
        </Svg>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shell: {
    minWidth: 30,
    minHeight: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  glow: {
    position: "absolute",
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(198,161,91,0.24)",
  },
  heartGlow: {
    position: "absolute",
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "rgba(241,217,149,0.28)",
  },
  iconOverlay: {
    position: "absolute",
  },
});
