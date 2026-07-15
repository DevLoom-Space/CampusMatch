import React from "react";
import { Image, StyleSheet, View } from "react-native";
import { OverlayLayer } from "./OverlayLayer";
import { DrawLayer } from "./DrawLayer";
import type { StoryEditorState, StoryMusicElement, StoryStickerElement, StoryTextElement } from "../types";

interface StoryEditorCanvasProps {
  mediaUri: string;
  state: StoryEditorState;
  selectedTextId: string | null;
  selectedStickerId: string | null;
  selectedMusicId: string | null;
  drawingMode: boolean;
  drawColor: string;
  drawWidth: number;
  onSelectText: (id: string | null) => void;
  onSelectSticker: (id: string | null) => void;
  onSelectMusic: (id: string | null) => void;
  onAddStroke: (stroke: StoryEditorState["drawStrokes"][number]) => void;
  onUpdateText: (id: string, patch: Partial<StoryTextElement>) => void;
  onUpdateSticker: (id: string, patch: Partial<StoryStickerElement>) => void;
  onUpdateMusic: (id: string, patch: Partial<StoryMusicElement>) => void;
}

export function StoryEditorCanvas({
  mediaUri,
  state,
  selectedTextId,
  selectedStickerId,
  selectedMusicId,
  drawingMode,
  drawColor,
  drawWidth,
  onSelectText,
  onSelectSticker,
  onSelectMusic,
  onAddStroke,
  onUpdateText,
  onUpdateSticker,
  onUpdateMusic,
}: StoryEditorCanvasProps) {
  return (
    <View style={styles.container}>
      <Image
        source={{ uri: mediaUri }}
        style={[
          styles.image,
          {
            opacity: state.adjustments.contrast >= 0 ? 1 : 1 - Math.min(Math.abs(state.adjustments.contrast) * 0.15, 0.15),
          },
        ]}
        blurRadius={state.adjustments.blur}
      />

      <OverlayLayer
        filter={state.filter}
        adjustments={state.adjustments}
        storyElements={state.storyElements}
        selectedTextId={selectedTextId}
        selectedStickerId={selectedStickerId}
        selectedMusicId={selectedMusicId}
        onSelectText={onSelectText}
        onSelectSticker={onSelectSticker}
        onSelectMusic={onSelectMusic}
        onUpdateText={onUpdateText}
        onUpdateSticker={onUpdateSticker}
        onUpdateMusic={onUpdateMusic}
      />

      <DrawLayer
        enabled={drawingMode}
        strokes={state.drawStrokes}
        activeColor={drawColor}
        activeWidth={drawWidth}
        onAddStroke={onAddStroke}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    aspectRatio: 9 / 16,
    borderRadius: 22,
    overflow: "hidden",
    backgroundColor: "#0E0A12",
  },
  image: {
    width: "100%",
    height: "100%",
  },
});
