import React, { useRef } from "react";
import {
  Animated,
  PanResponder,
  View,
  Text,
  StyleSheet,
  Pressable,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

const THRESHOLD = 80; // px drag to reveal delete button
const REVEAL_WIDTH = 80;

type SwipeToDeleteRowProps = {
  children: React.ReactNode;
  onDelete: () => void;
  /** Disable swiping (e.g. aggregate/locked rows). Default false. */
  disabled?: boolean;
};

export function SwipeToDeleteRow({
  children,
  onDelete,
  disabled = false,
}: SwipeToDeleteRowProps) {
  const translateX = useRef(new Animated.Value(0)).current;
  const hasFired = useRef(false);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) =>
        !disabled && Math.abs(gs.dx) > 6 && Math.abs(gs.dx) > Math.abs(gs.dy),
      onPanResponderGrant: () => {
        hasFired.current = false;
        // @ts-ignore: _value is internal but reliable for offset
        translateX.setOffset(translateX._value);
        translateX.setValue(0);
      },
      onPanResponderMove: (_, gs) => {
        // Only allow left-swipe (negative dx).
        const clamped = Math.min(0, Math.max(-REVEAL_WIDTH - 10, gs.dx));
        translateX.setValue(clamped);
      },
      onPanResponderRelease: (_, gs) => {
        translateX.flattenOffset();
        if (gs.dx < -THRESHOLD) {
          // Snap open
          Animated.spring(translateX, {
            toValue: -REVEAL_WIDTH,
            useNativeDriver: true,
            damping: 20,
            stiffness: 220,
          }).start();
          if (!hasFired.current) {
            hasFired.current = true;
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          }
        } else {
          // Snap closed
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
            damping: 20,
            stiffness: 220,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        translateX.flattenOffset();
        Animated.spring(translateX, {
          toValue: 0,
          useNativeDriver: true,
          damping: 20,
          stiffness: 220,
        }).start();
      },
    })
  ).current;

  function handleDelete() {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    // Slide fully out before calling onDelete for a smooth exit.
    Animated.timing(translateX, {
      toValue: -400,
      duration: 220,
      useNativeDriver: true,
    }).start(() => onDelete());
  }

  function snapClosed() {
    Animated.spring(translateX, {
      toValue: 0,
      useNativeDriver: true,
      damping: 20,
      stiffness: 220,
    }).start();
  }

  return (
    <View style={styles.container}>
      {/* Delete button revealed underneath */}
      <View style={styles.deleteUnderlay}>
        <Pressable
          style={styles.deleteButton}
          onPress={handleDelete}
          accessibilityRole="button"
          accessibilityLabel="Delete"
        >
          <MaterialIcons name="delete-outline" size={22} color="#FFFFFF" />
          <Text style={styles.deleteText}>Delete</Text>
        </Pressable>
      </View>

      {/* Draggable content */}
      <Animated.View
        style={[styles.content, { transform: [{ translateX }] }]}
        {...panResponder.panHandlers}
      >
        <Pressable onPress={snapClosed}>{children}</Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: "hidden",
  },
  deleteUnderlay: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
    width: REVEAL_WIDTH,
    backgroundColor: "#E11D48",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  deleteButton: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    flex: 1,
    gap: 2,
  },
  deleteText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
  },
  content: {
    backgroundColor: "transparent",
  },
});
