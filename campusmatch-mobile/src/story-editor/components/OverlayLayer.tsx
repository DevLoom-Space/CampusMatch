import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, PanResponder, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import type {
  AdjustmentState,
  EditorFilter,
  StoryElement,
  StoryMusicElement,
  StoryStickerElement,
  StoryTextElement,
} from "../types";
import { getFilterOverlay } from "../filter-presets";

interface OverlayLayerProps {
  filter: EditorFilter;
  adjustments: AdjustmentState;
  storyElements: StoryElement[];
  selectedTextId: string | null;
  selectedStickerId: string | null;
  selectedMusicId: string | null;
  onSelectText: (id: string | null) => void;
  onSelectSticker: (id: string | null) => void;
  onSelectMusic: (id: string | null) => void;
  onUpdateText: (id: string, patch: Partial<StoryTextElement>) => void;
  onUpdateSticker: (id: string, patch: Partial<StoryStickerElement>) => void;
  onUpdateMusic: (id: string, patch: Partial<StoryMusicElement>) => void;
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(value, maximum));
}

function DraggableTextOverlay({
  overlay,
  selected,
  canvasWidth,
  canvasHeight,
  onSelect,
  onUpdate,
}: {
  overlay: StoryTextElement;
  selected: boolean;
  canvasWidth: number;
  canvasHeight: number;
  onSelect: () => void;
  onUpdate: (patch: Partial<StoryTextElement>) => void;
}) {
  const position = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const sizeRef = useRef(overlay.size);
  const rotationRef = useRef(overlay.rotation ?? 0);

  useEffect(() => {
    if (canvasWidth <= 1 || canvasHeight <= 1) {
      return;
    }
    position.setValue({
      x: overlay.x * canvasWidth,
      y: overlay.y * canvasHeight,
    });
  }, [canvasHeight, canvasWidth, overlay.x, overlay.y, position]);

  useEffect(() => {
    sizeRef.current = overlay.size;
  }, [overlay.size]);

  useEffect(() => {
    rotationRef.current = overlay.rotation ?? 0;
  }, [overlay.rotation]);

  const dragResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          onSelect();
          position.stopAnimation((value) => {
            position.setOffset(value);
            position.setValue({ x: 0, y: 0 });
          });
        },
        onPanResponderMove: Animated.event([null, { dx: position.x, dy: position.y }], {
          useNativeDriver: false,
        }),
        onPanResponderRelease: () => {
          position.flattenOffset();
          position.stopAnimation((value) => {
            const clampedX = clamp(value.x, 12, canvasWidth - 12);
            const clampedY = clamp(value.y, 12, canvasHeight - 12);
            position.setValue({ x: clampedX, y: clampedY });
            onUpdate({ x: clampedX / canvasWidth, y: clampedY / canvasHeight });
          });
        },
      }),
    [canvasHeight, canvasWidth, onSelect, onUpdate, position]
  );

  const resizeResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          onSelect();
        },
        onPanResponderMove: (_event, gesture) => {
          const nextSize = clamp(sizeRef.current + (gesture.dx + gesture.dy) * 0.18, 16, 76);
          onUpdate({ size: nextSize });
        },
      }),
    [onSelect, onUpdate]
  );

  const rotateResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          onSelect();
        },
        onPanResponderMove: (_event, gesture) => {
          const nextRotation = clamp(rotationRef.current + gesture.dx * 0.6, -180, 180);
          onUpdate({ rotation: nextRotation });
        },
      }),
    [onSelect, onUpdate]
  );

  return (
    <Animated.View
      {...dragResponder.panHandlers}
      style={[
        styles.absolute,
        {
          transform: [
            { translateX: position.x },
            { translateY: position.y },
            { rotate: `${overlay.rotation}deg` },
          ],
        },
      ]}
    >
      <Text
        style={[
          styles.textOverlay,
          {
            fontSize: overlay.size,
            color: overlay.color,
            fontWeight: overlay.bold ? "700" : "500",
            fontStyle: overlay.italic ? "italic" : "normal",
            textAlign: overlay.align ?? "center",
            fontFamily:
              overlay.fontPreset === "mono"
                ? "Courier"
                : overlay.fontPreset === "classic"
                  ? "Georgia"
                  : undefined,
          },
          // Only apply the dark background when it is explicitly enabled.
          // The base textOverlay style intentionally carries no backgroundColor so
          // that an element without highlighting renders as pure text + shadow.
          overlay.backgroundEnabled ? styles.textHighlighted : styles.textShadowOnly,
          selected && styles.selected,
        ]}
      >
        {overlay.text}
      </Text>

      {selected ? <View {...resizeResponder.panHandlers} style={styles.resizeHandle} /> : null}
      {selected ? <View {...rotateResponder.panHandlers} style={styles.rotateHandle} /> : null}
    </Animated.View>
  );
}

function DraggableStickerOverlay({
  overlay,
  selected,
  canvasWidth,
  canvasHeight,
  onSelect,
  onUpdate,
}: {
  overlay: StoryStickerElement;
  selected: boolean;
  canvasWidth: number;
  canvasHeight: number;
  onSelect: () => void;
  onUpdate: (patch: Partial<StoryStickerElement>) => void;
}) {
  const position = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const sizeRef = useRef(overlay.size);

  useEffect(() => {
    if (canvasWidth <= 1 || canvasHeight <= 1) {
      return;
    }
    position.setValue({
      x: overlay.x * canvasWidth,
      y: overlay.y * canvasHeight,
    });
  }, [canvasHeight, canvasWidth, overlay.x, overlay.y, position]);

  useEffect(() => {
    sizeRef.current = overlay.size;
  }, [overlay.size]);

  const dragResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          onSelect();
          position.stopAnimation((value) => {
            position.setOffset(value);
            position.setValue({ x: 0, y: 0 });
          });
        },
        onPanResponderMove: Animated.event([null, { dx: position.x, dy: position.y }], {
          useNativeDriver: false,
        }),
        onPanResponderRelease: () => {
          position.flattenOffset();
          position.stopAnimation((value) => {
            const clampedX = clamp(value.x, 12, canvasWidth - 12);
            const clampedY = clamp(value.y, 12, canvasHeight - 12);
            position.setValue({ x: clampedX, y: clampedY });
            onUpdate({ x: clampedX / canvasWidth, y: clampedY / canvasHeight });
          });
        },
      }),
    [canvasHeight, canvasWidth, onSelect, onUpdate, position]
  );

  const resizeResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          onSelect();
        },
        onPanResponderMove: (_event, gesture) => {
          const nextSize = clamp(sizeRef.current + (gesture.dx + gesture.dy) * 0.18, 20, 120);
          onUpdate({ size: nextSize });
        },
      }),
    [onSelect, onUpdate]
  );

  return (
    <Animated.View
      {...dragResponder.panHandlers}
      style={[
        styles.absolute,
        {
          transform: [
            { translateX: position.x },
            { translateY: position.y },
            { rotate: `${overlay.rotation}deg` },
          ],
        },
      ]}
    >
      <Text style={[styles.sticker, { fontSize: overlay.size }, selected && styles.selected]}>{overlay.emoji}</Text>
      {selected ? <View {...resizeResponder.panHandlers} style={styles.resizeHandle} /> : null}
    </Animated.View>
  );
}

function DraggableMusicOverlay({
  overlay,
  selected,
  canvasWidth,
  canvasHeight,
  onSelect,
  onUpdate,
}: {
  overlay: StoryMusicElement;
  selected: boolean;
  canvasWidth: number;
  canvasHeight: number;
  onSelect: () => void;
  onUpdate: (patch: Partial<StoryMusicElement>) => void;
}) {
  const position = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;

  useEffect(() => {
    if (canvasWidth <= 1 || canvasHeight <= 1) {
      return;
    }
    position.setValue({
      x: overlay.x * canvasWidth,
      y: overlay.y * canvasHeight,
    });
  }, [canvasHeight, canvasWidth, overlay.x, overlay.y, position]);

  const dragResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          onSelect();
          position.stopAnimation((value) => {
            position.setOffset(value);
            position.setValue({ x: 0, y: 0 });
          });
        },
        onPanResponderMove: Animated.event([null, { dx: position.x, dy: position.y }], {
          useNativeDriver: false,
        }),
        onPanResponderRelease: () => {
          position.flattenOffset();
          position.stopAnimation((value) => {
            const clampedX = clamp(value.x, 20, canvasWidth - 20);
            const clampedY = clamp(value.y, 20, canvasHeight - 20);
            position.setValue({ x: clampedX, y: clampedY });
            onUpdate({ x: clampedX / canvasWidth, y: clampedY / canvasHeight });
          });
        },
      }),
    [canvasHeight, canvasWidth, onSelect, onUpdate, position],
  );

  return (
    <Animated.View
      {...dragResponder.panHandlers}
      style={[
        styles.absolute,
        {
          transform: [
            { translateX: position.x },
            { translateY: position.y },
            { rotate: `${overlay.rotation}deg` },
          ],
        },
      ]}
    >
      <View style={[styles.musicCard, selected && styles.selected]}>
        <MaterialIcons name="graphic-eq" size={18} color={overlay.isMuted ? "#C9BACC" : "#FFD7E8"} />
        <View style={styles.musicMeta}>
          <Text style={styles.musicTitle} numberOfLines={1}>
            {overlay.title}
          </Text>
          <Text style={styles.musicArtist} numberOfLines={1}>
            {overlay.artist}
          </Text>
        </View>
      </View>
    </Animated.View>
  );
}

export function OverlayLayer({
  filter,
  adjustments,
  storyElements,
  selectedTextId,
  selectedStickerId,
  selectedMusicId,
  onSelectText,
  onSelectSticker,
  onSelectMusic,
  onUpdateText,
  onUpdateSticker,
  onUpdateMusic,
}: OverlayLayerProps) {
  const filterOverlay = getFilterOverlay(filter);
  const [canvasSize, setCanvasSize] = useState({ width: 1, height: 1 });

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setCanvasSize({ width, height });
      }}
    >
      {filterOverlay ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: filterOverlay.color, opacity: filterOverlay.opacity },
          ]}
        />
      ) : null}

      {adjustments.brightness !== 0 ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: adjustments.brightness > 0 ? "#FFFFFF" : "#000000",
              opacity: Math.min(Math.abs(adjustments.brightness) * 0.38, 0.38),
            },
          ]}
        />
      ) : null}

      {adjustments.saturation < 0 ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: "#8C8C8C",
              opacity: Math.min(Math.abs(adjustments.saturation) * 0.45, 0.45),
            },
          ]}
        />
      ) : null}

      {adjustments.vignette > 0 ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderColor: "rgba(0,0,0,0.75)",
              borderWidth: adjustments.vignette * 46,
            },
          ]}
        />
      ) : null}

      {storyElements.map((item) => {
        if (item.type === "sticker") {
          const selected = selectedStickerId === item.id;
          return (
            <DraggableStickerOverlay
              key={item.id}
              overlay={item}
              selected={selected}
              canvasWidth={canvasSize.width}
              canvasHeight={canvasSize.height}
              onSelect={() => onSelectSticker(item.id)}
              onUpdate={(patch) => onUpdateSticker(item.id, patch)}
            />
          );
        }

        if (item.type === "music") {
          const selected = selectedMusicId === item.id;
          return (
            <DraggableMusicOverlay
              key={item.id}
              overlay={item}
              selected={selected}
              canvasWidth={canvasSize.width}
              canvasHeight={canvasSize.height}
              onSelect={() => onSelectMusic(item.id)}
              onUpdate={(patch) => onUpdateMusic(item.id, patch)}
            />
          );
        }

        // Render text overlays from storyElements directly, including legacy entries
        // that may be missing full shape fields from older drafts.
        const textItem = item as StoryTextElement;
        if (typeof textItem.text !== "string") {
          return null;
        }

        const normalizedText: StoryTextElement = {
          ...textItem,
          type: "text",
          x: typeof textItem.x === "number" ? textItem.x : 0.5,
          y: typeof textItem.y === "number" ? textItem.y : 0.35,
          size: typeof textItem.size === "number" ? textItem.size : 30,
          rotation: typeof textItem.rotation === "number" ? textItem.rotation : 0,
          color: textItem.color || "#FFFFFF",
        };

        // Skip elements with empty text: they would render only the background
        // box (a ghost) with no visible content.
        if (!normalizedText.text.trim()) {
          return null;
        }

        const selected = selectedTextId === normalizedText.id;
        return (
          <DraggableTextOverlay
            key={normalizedText.id}
            overlay={normalizedText}
            selected={selected}
            canvasWidth={canvasSize.width}
            canvasHeight={canvasSize.height}
            onSelect={() => onSelectText(normalizedText.id)}
            onUpdate={(patch) => onUpdateText(normalizedText.id, patch)}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  absolute: {
    position: "absolute",
    left: 0,
    top: 0,
  },
  textOverlay: {
    // Base text style: shadow + spacing only. No background colour here so that
    // an element with backgroundEnabled:false renders as clean text with shadow
    // and does NOT leave a ghost dark box on the canvas.
    textShadowColor: "rgba(0,0,0,0.55)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    overflow: "hidden",
  },
  // Applied when backgroundEnabled === true (the default for new text elements).
  textHighlighted: {
    backgroundColor: "rgba(0,0,0,0.42)",
  },
  // Applied when backgroundEnabled === false: visible shadow but no box.
  textShadowOnly: {},
  sticker: {
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 9,
    overflow: "hidden",
  },
  selected: {
    backgroundColor: "rgba(255,255,255,0.24)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.72)",
  },
  musicCard: {
    minWidth: 140,
    maxWidth: 220,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: "rgba(19,12,27,0.82)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.26)",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  musicMeta: {
    flex: 1,
  },
  musicTitle: {
    color: "#FFEAF3",
    fontWeight: "800",
    fontSize: 12,
  },
  musicArtist: {
    color: "#C5B4D1",
    fontSize: 11,
  },
  resizeHandle: {
    position: "absolute",
    right: -8,
    bottom: -8,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#1B1321",
  },
  rotateHandle: {
    position: "absolute",
    right: -8,
    top: -8,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#FFE6F1",
    borderWidth: 1,
    borderColor: "#1B1321",
  },
});
