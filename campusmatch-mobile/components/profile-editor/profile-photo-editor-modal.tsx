import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Image,
  Modal,
  PanResponder,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Slider from "@react-native-community/slider";
import { MaterialIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { SaveFormat, manipulateAsync } from "expo-image-manipulator";

import { AuroraBackground } from "@/components/ui/aurora-background";
import { GlassCard } from "@/components/ui/glass-card";
import { AppPalette } from "@/constants/palette";

const COLORS = {
  primary: "#F45F7A",
  secondary: "#B567D9",
  textStrong: "#281B31",
  textMuted: "#6B5F77",
};

type ImageDimensions = {
  width: number;
  height: number;
};

type ProfilePhotoEditorModalProps = {
  visible: boolean;
  imageUri: string | null;
  title?: string;
  aspectRatio?: number;
  saveLabel?: string;
  onCancel: () => void;
  onSave: (croppedUri: string) => Promise<void> | void;
};

function getBaseScale(
  imageSize: ImageDimensions,
  frameWidth: number,
  frameHeight: number
) {
  return Math.max(frameWidth / imageSize.width, frameHeight / imageSize.height);
}

function clampOffset(value: number, maxOffset: number) {
  return Math.max(-maxOffset, Math.min(maxOffset, value));
}

function getBounds(
  imageSize: ImageDimensions,
  frameWidth: number,
  frameHeight: number,
  zoom: number
) {
  const baseScale = getBaseScale(imageSize, frameWidth, frameHeight);
  const scale = baseScale * zoom;
  const scaledWidth = imageSize.width * scale;
  const scaledHeight = imageSize.height * scale;

  return {
    scale,
    scaledWidth,
    scaledHeight,
    maxOffsetX: Math.max(0, (scaledWidth - frameWidth) / 2),
    maxOffsetY: Math.max(0, (scaledHeight - frameHeight) / 2),
  };
}

async function loadImageDimensions(uri: string): Promise<ImageDimensions> {
  return new Promise((resolve, reject) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      reject
    );
  });
}

function CornerHandle({
  style,
  horizontalEdge,
  verticalEdge,
}: {
  style: StyleProp<ViewStyle>;
  horizontalEdge: "top" | "bottom";
  verticalEdge: "left" | "right";
}) {
  return (
    <View style={[styles.cornerHandle, style]}>
      <View
        style={[
          styles.cornerHorizontal,
          horizontalEdge === "top" ? styles.cornerTop : styles.cornerBottom,
        ]}
      />
      <View
        style={[
          styles.cornerVertical,
          verticalEdge === "left" ? styles.cornerLeft : styles.cornerRight,
        ]}
      />
    </View>
  );
}

function EditorTool({
  icon,
  label,
  onPress,
  disabled = false,
  loading = false,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.toolButton,
        pressed && !disabled && !loading ? styles.toolButtonPressed : null,
        disabled || loading ? styles.toolButtonDisabled : null,
      ]}
    >
      <View style={styles.toolIconWrap}>
        {loading ? (
          <ActivityIndicator size="small" color={COLORS.primary} />
        ) : (
          <MaterialIcons name={icon} size={20} color={COLORS.textStrong} />
        )}
      </View>
      <Text style={styles.toolLabel}>{label}</Text>
    </Pressable>
  );
}

export function ProfilePhotoEditorModal({
  visible,
  imageUri,
  title = "Edit profile photo",
  aspectRatio = 1,
  saveLabel = "Save Photo",
  onCancel,
  onSave,
}: ProfilePhotoEditorModalProps) {
  const { width } = useWindowDimensions();
  const safeAspectRatio = Math.max(0.5, aspectRatio || 1);
  const maxFrameWidth = Math.min(width - 56, 324);
  const maxFrameHeight = Math.min(width - 112, 360);

  let frameWidth = maxFrameWidth;
  let frameHeight = frameWidth / safeAspectRatio;

  if (frameHeight > maxFrameHeight) {
    frameHeight = maxFrameHeight;
    frameWidth = frameHeight * safeAspectRatio;
  }

  const stageWidth = Math.min(width - 24, frameWidth + 88);
  const stageHeight = Math.min(frameHeight + 88, 420);
  const cropInsetX = Math.max(18, (stageWidth - frameWidth) / 2);
  const cropInsetY = Math.max(18, (stageHeight - frameHeight) / 2);
  const isCoverEditor = safeAspectRatio > 1.05;

  const [sourceUri, setSourceUri] = useState<string | null>(null);
  const [workingUri, setWorkingUri] = useState<string | null>(null);
  const [sourceSize, setSourceSize] = useState<ImageDimensions | null>(null);
  const [imageSize, setImageSize] = useState<ImageDimensions | null>(null);
  const [zoom, setZoom] = useState(1);
  const [translate, setTranslate] = useState({ x: 0, y: 0 });
  const [processingAction, setProcessingAction] = useState<"rotate" | "save" | null>(null);
  const [feedback, setFeedback] = useState(
    isCoverEditor
      ? "Drag to frame your cover. Use the slider to zoom."
      : "Drag to reposition. Use the slider to zoom."
  );

  const entrance = useRef(new Animated.Value(0)).current;
  const translateRef = useRef(translate);
  const dragStartRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    Animated.timing(entrance, {
      toValue: visible ? 1 : 0,
      duration: visible ? 240 : 160,
      useNativeDriver: true,
    }).start();
  }, [entrance, visible]);

  useEffect(() => {
    translateRef.current = translate;
  }, [translate]);

  const updateFeedback = useCallback((nextFeedback: string) => {
    setFeedback(nextFeedback);
  }, []);

  useEffect(() => {
    let active = true;

    if (!visible || !imageUri) {
      return;
    }

    void (async () => {
      const preparedImage = await manipulateAsync(
        imageUri,
        [],
        { compress: 1, format: SaveFormat.JPEG }
      );
      const dimensions =
        preparedImage.width && preparedImage.height
          ? { width: preparedImage.width, height: preparedImage.height }
          : await loadImageDimensions(preparedImage.uri);
      if (!active) return;

      setSourceUri(preparedImage.uri);
      setWorkingUri(preparedImage.uri);
      setSourceSize(dimensions);
      setImageSize(dimensions);
      setZoom(1);
      setTranslate({ x: 0, y: 0 });
      setFeedback(
        isCoverEditor
          ? "Drag to frame your cover. Use the slider to zoom."
          : "Drag to reposition. Use the slider to zoom."
      );
    })().catch(() => {
      if (!active) return;
      setFeedback("We couldn't load that image. Try another photo.");
    });

    return () => {
      active = false;
    };
  }, [imageUri, isCoverEditor, visible]);

  const bounds = useMemo(() => {
    if (!imageSize) return null;
    return getBounds(imageSize, frameWidth, frameHeight, zoom);
  }, [frameHeight, frameWidth, imageSize, zoom]);

  useEffect(() => {
    if (!bounds) return;
    setTranslate((current) => ({
      x: clampOffset(current.x, bounds.maxOffsetX),
      y: clampOffset(current.y, bounds.maxOffsetY),
    }));
  }, [bounds]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gestureState) =>
          Math.abs(gestureState.dx) > 2 || Math.abs(gestureState.dy) > 2,
        onPanResponderGrant: () => {
          dragStartRef.current = translateRef.current;
        },
        onPanResponderMove: (_, gestureState) => {
          if (!bounds) return;
          setTranslate({
            x: clampOffset(
              dragStartRef.current.x + gestureState.dx,
              bounds.maxOffsetX
            ),
            y: clampOffset(
              dragStartRef.current.y + gestureState.dy,
              bounds.maxOffsetY
            ),
          });
        },
        onPanResponderRelease: () => {
          updateFeedback(
            isCoverEditor ? "Cover crop updated." : "Profile crop updated."
          );
        },
      }),
    [bounds, isCoverEditor, updateFeedback]
  );

  const handleFitCrop = useCallback(() => {
    setZoom(1);
    setTranslate({ x: 0, y: 0 });
    updateFeedback(
      isCoverEditor ? "Cover aligned to fit the frame." : "Crop aligned to fit the frame."
    );
  }, [isCoverEditor, updateFeedback]);

  const handleReset = useCallback(async () => {
    if (!sourceUri || !sourceSize) return;

    setWorkingUri(sourceUri);
    setImageSize(sourceSize);
    setZoom(1);
    setTranslate({ x: 0, y: 0 });
    updateFeedback("Edits reset.");
  }, [sourceSize, sourceUri, updateFeedback]);

  const handleRotate = useCallback(async () => {
    if (!workingUri) return;

    try {
      setProcessingAction("rotate");
      const result = await manipulateAsync(
        workingUri,
        [{ rotate: 90 }],
        { compress: 1, format: SaveFormat.JPEG }
      );
      setWorkingUri(result.uri);
      setImageSize({ width: result.width, height: result.height });
      setZoom(1);
      setTranslate({ x: 0, y: 0 });
      updateFeedback("Rotated 90 degrees.");
    } catch {
      updateFeedback("Rotate failed. Try again.");
    } finally {
      setProcessingAction(null);
    }
  }, [updateFeedback, workingUri]);

  const handleSave = useCallback(async () => {
    if (!workingUri || !imageSize || !bounds) return;

    try {
      setProcessingAction("save");

      const cropWidth = frameWidth / bounds.scale;
      const cropHeight = frameHeight / bounds.scale;
      const originX = Math.max(
        0,
        Math.min(
          imageSize.width - cropWidth,
          imageSize.width / 2 - cropWidth / 2 - translate.x / bounds.scale
        )
      );
      const originY = Math.max(
        0,
        Math.min(
          imageSize.height - cropHeight,
          imageSize.height / 2 - cropHeight / 2 - translate.y / bounds.scale
        )
      );

      const result = await manipulateAsync(
        workingUri,
        [
          {
            crop: {
              originX: Math.round(originX),
              originY: Math.round(originY),
              width: Math.max(1, Math.round(cropWidth)),
              height: Math.max(1, Math.round(cropHeight)),
            },
          },
        ],
        { compress: 0.92, format: SaveFormat.JPEG }
      );

      await onSave(result.uri);
    } catch {
      updateFeedback("We couldn't save this crop. Please try again.");
      throw new Error("save failed");
    } finally {
      setProcessingAction(null);
    }
  }, [
    bounds,
    frameHeight,
    frameWidth,
    imageSize,
    onSave,
    translate.x,
    translate.y,
    updateFeedback,
    workingUri,
  ]);

  if (!visible || !imageUri) {
    return null;
  }

  const displayScale = bounds?.scale ?? 1;
  const displayedWidth = (imageSize?.width ?? frameWidth) * displayScale;
  const displayedHeight = (imageSize?.height ?? frameHeight) * displayScale;

  return (
    <Modal
      transparent
      animationType="fade"
      visible={visible}
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <AuroraBackground variant="romantic">
        <SafeAreaView style={styles.safeArea}>
          <Animated.View
            style={[
              styles.screen,
              {
                opacity: entrance,
                transform: [
                  {
                    scale: entrance.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.965, 1],
                    }),
                  },
                  {
                    translateY: entrance.interpolate({
                      inputRange: [0, 1],
                      outputRange: [14, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <GlassCard style={styles.toolbarCard} intensity={30}>
              <View style={styles.toolbarHeader}>
                <Text style={styles.toolbarTitle}>{title}</Text>
                <Text style={styles.toolbarSubtitle}>
                  {isCoverEditor
                    ? "Use a wider crop so your cover feels polished and readable."
                    : "Shape it exactly how you want it to appear."}
                </Text>
              </View>
              <View style={styles.toolRow}>
                <EditorTool
                  icon="crop"
                  label="Crop"
                  onPress={handleFitCrop}
                  disabled={processingAction === "save"}
                />
                <EditorTool
                  icon="rotate-right"
                  label="Rotate"
                  onPress={() => void handleRotate()}
                  disabled={processingAction === "save"}
                  loading={processingAction === "rotate"}
                />
                <EditorTool
                  icon="restart-alt"
                  label="Reset"
                  onPress={() => void handleReset()}
                  disabled={processingAction === "save"}
                />
              </View>
            </GlassCard>

            <View style={styles.editorStage}>
              <View
                style={[
                  styles.cropCanvas,
                  { width: stageWidth, height: stageHeight },
                  isCoverEditor && styles.cropCanvasCover,
                ]}
              >
                <View style={styles.cropImageWrap} {...panResponder.panHandlers}>
                  {workingUri ? (
                    <Image
                      source={{ uri: workingUri }}
                      style={[
                        styles.cropImage,
                        {
                          width: displayedWidth,
                          height: displayedHeight,
                          transform: [
                            { translateX: translate.x },
                            { translateY: translate.y },
                          ],
                        },
                      ]}
                    />
                  ) : null}
                </View>

                <View style={[styles.overlayTop, { height: cropInsetY }]} />
                <View style={[styles.overlayBottom, { height: cropInsetY }]} />
                <View
                  style={[
                    styles.overlayLeft,
                    {
                      top: cropInsetY,
                      bottom: cropInsetY,
                      width: cropInsetX,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.overlayRight,
                    {
                      top: cropInsetY,
                      bottom: cropInsetY,
                      width: cropInsetX,
                    },
                  ]}
                />

                <View
                  pointerEvents="none"
                  style={[
                    styles.cropFrame,
                    isCoverEditor ? styles.cropFrameCover : null,
                    {
                      top: cropInsetY,
                      left: cropInsetX,
                      width: frameWidth,
                      height: frameHeight,
                    },
                  ]}
                >
                  <View style={styles.gridVerticalOne} />
                  <View style={styles.gridVerticalTwo} />
                  <View style={styles.gridHorizontalOne} />
                  <View style={styles.gridHorizontalTwo} />

                  <CornerHandle
                    style={styles.topLeftHandle}
                    horizontalEdge="top"
                    verticalEdge="left"
                  />
                  <CornerHandle
                    style={styles.topRightHandle}
                    horizontalEdge="top"
                    verticalEdge="right"
                  />
                  <CornerHandle
                    style={styles.bottomLeftHandle}
                    horizontalEdge="bottom"
                    verticalEdge="left"
                  />
                  <CornerHandle
                    style={styles.bottomRightHandle}
                    horizontalEdge="bottom"
                    verticalEdge="right"
                  />
                </View>
              </View>

              <GlassCard style={styles.zoomCard} intensity={28}>
                <View style={styles.zoomHeader}>
                  <Text style={styles.zoomLabel}>Zoom</Text>
                  <Text style={styles.zoomValue}>{Math.round(zoom * 100)}%</Text>
                </View>
                <Slider
                  minimumValue={1}
                  maximumValue={3}
                  step={0.01}
                  value={zoom}
                  onValueChange={(nextZoom) => {
                    setZoom(nextZoom);
                    updateFeedback(`Zoom ${Math.round(nextZoom * 100)}%`);
                  }}
                  minimumTrackTintColor={COLORS.primary}
                  maximumTrackTintColor="rgba(124,106,141,0.22)"
                  thumbTintColor={COLORS.secondary}
                />
              </GlassCard>

              <Text style={styles.feedbackText}>{feedback}</Text>
            </View>

            <GlassCard style={styles.actionBar} intensity={32}>
              <Pressable
                onPress={onCancel}
                style={({ pressed }) => [
                  styles.cancelButton,
                  pressed ? styles.cancelButtonPressed : null,
                ]}
                disabled={processingAction === "save"}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </Pressable>

              <Pressable
                onPress={() => void handleSave().catch(() => undefined)}
                disabled={processingAction !== null}
                style={({ pressed }) => [
                  styles.saveButton,
                  pressed && processingAction === null ? styles.saveButtonPressed : null,
                  processingAction !== null ? styles.saveButtonDisabled : null,
                ]}
              >
                <LinearGradient
                  colors={["#FF82AF", "#EA61BC", "#8F86FF"]}
                  start={{ x: 0, y: 0.15 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.saveButtonGradient}
                >
                  {processingAction === "save" ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <MaterialIcons name="check-circle" size={18} color="#FFFFFF" />
                      <Text style={styles.saveButtonText}>{saveLabel}</Text>
                    </>
                  )}
                </LinearGradient>
              </Pressable>
            </GlassCard>
          </Animated.View>
        </SafeAreaView>
      </AuroraBackground>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  screen: {
    flex: 1,
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 18,
  },
  toolbarCard: {
    borderRadius: 15,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
    backgroundColor: AppPalette.background.surfaceSolid,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  toolbarHeader: {
    marginBottom: 14,
    gap: 4,
  },
  toolbarTitle: {
    color: COLORS.textStrong,
    fontSize: 22,
    fontWeight: "800",
  },
  toolbarSubtitle: {
    color: COLORS.textMuted,
    fontSize: 13,
    lineHeight: 18,
  },
  toolRow: {
    flexDirection: "row",
    gap: 12,
  },
  toolButton: {
    flex: 1,
    minHeight: 72,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
    backgroundColor: AppPalette.background.surfaceSolid,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  toolButtonPressed: {
    transform: [{ scale: 0.985 }],
  },
  toolButtonDisabled: {
    opacity: 0.66,
  },
  toolIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: AppPalette.background.surfaceSolid,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: AppPalette.neutral.borderSubtle,
  },
  toolLabel: {
    color: COLORS.textStrong,
    fontSize: 13,
    fontWeight: "700",
  },
  editorStage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    paddingVertical: 18,
  },
  cropCanvas: {
    borderRadius: 34,
    overflow: "hidden",
    backgroundColor: "rgba(31,17,41,0.88)",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#7D4E9B",
    shadowOffset: { width: 0, height: 20 },
    shadowOpacity: 0.2,
    shadowRadius: 28,
    elevation: 10,
  },
  cropCanvasCover: {
    borderRadius: 30,
  },
  cropImageWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  cropImage: {
    position: "absolute",
  },
  overlayTop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(23,13,31,0.46)",
  },
  overlayBottom: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(23,13,31,0.46)",
  },
  overlayLeft: {
    position: "absolute",
    left: 0,
    backgroundColor: "rgba(23,13,31,0.46)",
  },
  overlayRight: {
    position: "absolute",
    right: 0,
    backgroundColor: "rgba(23,13,31,0.46)",
  },
  cropFrame: {
    position: "absolute",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.88)",
    borderRadius: 32,
    backgroundColor: "rgba(255,255,255,0.02)",
    shadowColor: "#FFFFFF",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
  },
  cropFrameCover: {
    borderRadius: 26,
  },
  gridVerticalOne: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: "33.333%",
    width: 1,
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  gridVerticalTwo: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: "33.333%",
    width: 1,
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  gridHorizontalOne: {
    position: "absolute",
    left: 0,
    right: 0,
    top: "33.333%",
    height: 1,
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  gridHorizontalTwo: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: "33.333%",
    height: 1,
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  cornerHandle: {
    position: "absolute",
    width: 34,
    height: 34,
  },
  cornerHorizontal: {
    position: "absolute",
    width: 22,
    height: 4,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
  },
  cornerVertical: {
    position: "absolute",
    width: 4,
    height: 22,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
  },
  cornerTop: {
    top: 0,
  },
  cornerBottom: {
    bottom: 0,
  },
  cornerLeft: {
    left: 0,
  },
  cornerRight: {
    right: 0,
  },
  topLeftHandle: {
    top: 14,
    left: 14,
  },
  topRightHandle: {
    top: 14,
    right: 14,
  },
  bottomLeftHandle: {
    bottom: 14,
    left: 14,
  },
  bottomRightHandle: {
    bottom: 14,
    right: 14,
  },
  zoomCard: {
    width: "100%",
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.78)",
  },
  zoomHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  zoomLabel: {
    color: COLORS.textStrong,
    fontSize: 14,
    fontWeight: "700",
  },
  zoomValue: {
    color: COLORS.textMuted,
    fontSize: 13,
    fontWeight: "700",
  },
  feedbackText: {
    color: COLORS.textMuted,
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
    paddingHorizontal: 12,
  },
  actionBar: {
    borderRadius: 24,
    padding: 12,
    flexDirection: "row",
    gap: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.78)",
  },
  cancelButton: {
    flex: 0.95,
    minHeight: 54,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.82)",
    backgroundColor: "rgba(255,255,255,0.74)",
    alignItems: "center",
    justifyContent: "center",
  },
  cancelButtonPressed: {
    transform: [{ scale: 0.985 }],
  },
  cancelButtonText: {
    color: COLORS.textStrong,
    fontSize: 15,
    fontWeight: "700",
  },
  saveButton: {
    flex: 1.4,
    borderRadius: 18,
    overflow: "hidden",
  },
  saveButtonPressed: {
    transform: [{ scale: 0.99 }],
  },
  saveButtonDisabled: {
    opacity: 0.7,
  },
  saveButtonGradient: {
    minHeight: 54,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  saveButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
});
