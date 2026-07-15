import React, { useMemo, useRef, useState } from "react";
import { PanResponder, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { DrawStroke, OverlayPoint } from "../types";

interface DrawLayerProps {
  enabled: boolean;
  strokes: DrawStroke[];
  activeColor: string;
  activeWidth: number;
  onAddStroke: (stroke: DrawStroke) => void;
}

function pointsToPath(points: OverlayPoint[]): string {
  if (points.length < 2) {
    return "";
  }

  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i += 1) {
    const point = points[i];
    path += ` L ${point.x} ${point.y}`;
  }

  return path;
}

export function DrawLayer({ enabled, strokes, activeColor, activeWidth, onAddStroke }: DrawLayerProps) {
  const [activePoints, setActivePoints] = useState<OverlayPoint[]>([]);
  const drawingId = useRef(0);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => enabled,
        onMoveShouldSetPanResponder: () => enabled,
        onPanResponderGrant: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          setActivePoints([{ x: locationX, y: locationY }]);
        },
        onPanResponderMove: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          setActivePoints((previous) => [...previous, { x: locationX, y: locationY }]);
        },
        onPanResponderRelease: () => {
          if (activePoints.length > 1) {
            drawingId.current += 1;
            onAddStroke({
              id: `draw-${Date.now()}-${drawingId.current}`,
              color: activeColor,
              width: activeWidth,
              points: activePoints,
            });
          }
          setActivePoints([]);
        },
        onPanResponderTerminate: () => {
          setActivePoints([]);
        },
      }),
    [activeColor, activePoints, activeWidth, enabled, onAddStroke]
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={enabled ? "auto" : "none"} {...panResponder.panHandlers}>
      <Svg width="100%" height="100%">
        {strokes.map((stroke) => (
          <Path
            key={stroke.id}
            d={pointsToPath(stroke.points)}
            stroke={stroke.color}
            strokeWidth={stroke.width}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        ))}
        {activePoints.length > 1 ? (
          <Path
            d={pointsToPath(activePoints)}
            stroke={activeColor}
            strokeWidth={activeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        ) : null}
      </Svg>
    </View>
  );
}
