import React, { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, router } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import AsyncStorage from "@react-native-async-storage/async-storage";
import ViewShot from "react-native-view-shot";
import Slider from "@react-native-community/slider";
import { StoryEditorCanvas } from "@/src/story-editor/components/StoryEditorCanvas";
import { EditingToolbar, type EditingMode } from "@/src/story-editor/components/EditingToolbar";
import { FilterPanel } from "@/src/story-editor/components/FilterPanel";
import { AdjustmentPanel } from "@/src/story-editor/components/AdjustmentPanel";
import { TextOverlayEditor } from "@/src/story-editor/components/TextOverlayEditor";
import { StickerPicker } from "@/src/story-editor/components/StickerPicker";
import { MusicPanel, type MusicTrack } from "@/src/story-editor/components/MusicPanel";
import {
  DEFAULT_STORY_EDITOR_STATE,
  type StoryEditorState,
  type StoryElement,
  type StoryMusicElement,
  type StoryStickerElement,
  type StoryTextElement,
} from "@/src/story-editor/types";
import { exportStoryImage } from "@/src/story-editor/StoryExporter";
import { createStory, uploadStoryMedia } from "@/src/api/stories";
import { useStoryFeedStore } from "@/src/stories/story-feed-store";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { goBackOrFallback } from "@/src/navigation/go-back";

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

const DRAW_COLORS = ["#FFFFFF", "#FF7A8E", "#9FE2FF", "#FFE58F", "#A0FFC3"];

const MOCK_TRACKS: MusicTrack[] = [
  {
    id: "trk-001",
    title: "Night Drive",
    artist: "Luna V",
    audioUri: "https://cdn.pixabay.com/download/audio/2022/03/15/audio_c8cf58f95f.mp3?filename=future-bass-logo-116997.mp3",
    coverArt: null,
    trending: true,
  },
  {
    id: "trk-002",
    title: "City Flash",
    artist: "Afterline",
    audioUri: "https://cdn.pixabay.com/download/audio/2022/10/25/audio_3e5f4f4f65.mp3?filename=chill-abstract-intention-12099.mp3",
    coverArt: null,
    trending: true,
    recommended: true,
  },
  {
    id: "trk-003",
    title: "Soft Glow",
    artist: "Mina Ray",
    audioUri: "https://cdn.pixabay.com/download/audio/2022/08/04/audio_c8f9d1f9f8.mp3?filename=future-design-344320.mp3",
    coverArt: null,
    recommended: true,
  },
  {
    id: "trk-004",
    title: "Echo Street",
    artist: "KAIRO",
    audioUri: "https://cdn.pixabay.com/download/audio/2022/05/16/audio_13f95b73b8.mp3?filename=deep-house-fashion-11264.mp3",
    coverArt: null,
    trending: true,
  },
  {
    id: "trk-005",
    title: "Pink Neon",
    artist: "Nova Syn",
    audioUri: "https://cdn.pixabay.com/download/audio/2022/01/20/audio_8abf4cecd2.mp3?filename=beauty-fashion-lounge-7007.mp3",
    coverArt: null,
    recommended: true,
  },
];

function getDraftKey(mediaUri: string) {
  return `story-editor-draft:${mediaUri}`;
}

export default function StoryEditorScreen() {
  const invalidateStories = useStoryFeedStore((state) => state.invalidateStories);
  const params = useLocalSearchParams<{ mediaUri?: string }>();
  const mediaUri = typeof params.mediaUri === "string" ? params.mediaUri : "";
  const isVideoStory = /\.(mp4|mov|m4v|webm)$/i.test(mediaUri);

  const viewShotRef = useRef<ViewShot | null>(null);
  const panelSlide = useRef(new Animated.Value(0)).current;
  const musicCardAnim = useRef(new Animated.Value(0)).current;
  const shareScaleAnim = useRef(new Animated.Value(1)).current;
  const previewPlayerRef = useRef<AudioPlayer | null>(null);
  const previewLoopRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [editorState, setEditorState] = useState<StoryEditorState>(DEFAULT_STORY_EDITOR_STATE);
  const [storyElements, setStoryElements] = useState<StoryElement[]>(DEFAULT_STORY_EDITOR_STATE.storyElements);
  const [textDraft, setTextDraft] = useState("");
  const [musicQuery, setMusicQuery] = useState("");
  const [previewingTrackId, setPreviewingTrackId] = useState<string | null>(null);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [editingOverlayId, setEditingOverlayId] = useState<string | null>(null);
  const [mode, setMode] = useState<EditingMode>("none");
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null);
  const [selectedMusicId, setSelectedMusicId] = useState<string | null>(null);
  const [drawColor, setDrawColor] = useState("#FFFFFF");
  const [drawWidth, setDrawWidth] = useState(5);
  const [publishing, setPublishing] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);

  React.useEffect(() => {
    if (!mediaUri) {
      return;
    }

    let mounted = true;

    const loadDraft = async () => {
      try {
        const raw = await AsyncStorage.getItem(getDraftKey(mediaUri));
        if (!raw || !mounted) {
          return;
        }
        const parsed = JSON.parse(raw) as {
          editorState?: StoryEditorState;
          drawColor?: string;
          drawWidth?: number;
        };

        if (parsed.editorState) {
          setEditorState({
            ...DEFAULT_STORY_EDITOR_STATE,
            ...parsed.editorState,
          });
          setStoryElements(parsed.editorState.storyElements ?? []);
        }
        if (parsed.drawColor) {
          setDrawColor(parsed.drawColor);
        }
        if (typeof parsed.drawWidth === "number") {
          setDrawWidth(parsed.drawWidth);
        }
      } catch {
        // Ignore malformed drafts and continue with defaults.
      }
    };

    void loadDraft();

    return () => {
      mounted = false;
    };
  }, [mediaUri]);

  React.useEffect(() => {
    Animated.spring(panelSlide, {
      toValue: mode === "none" ? 0 : 1,
      damping: 18,
      stiffness: 190,
      mass: 0.7,
      useNativeDriver: true,
    }).start();
  }, [mode, panelSlide]);

  React.useEffect(() => {
    Animated.timing(musicCardAnim, {
      toValue: selectedMusicId ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [musicCardAnim, selectedMusicId]);

  React.useEffect(() => {
    return () => {
      if (previewLoopRef.current) {
        clearInterval(previewLoopRef.current);
        previewLoopRef.current = null;
      }
      previewPlayerRef.current?.remove();
      previewPlayerRef.current = null;
    };
  }, []);

  const selectedTextOverlay = useMemo(
    () =>
      (storyElements.find((item) => item.type === "text" && item.id === selectedTextId) as StoryTextElement | undefined) ??
      null,
    [storyElements, selectedTextId],
  );

  const selectedMusicOverlay = useMemo(
    () =>
      (storyElements.find((item) => item.type === "music" && item.id === selectedMusicId) as StoryMusicElement | undefined) ??
      null,
    [selectedMusicId, storyElements],
  );

  const updateElement = (id: string, patch: Record<string, unknown>) => {
    setStoryElements((previous) =>
      previous.map((overlay) => (overlay.id === id ? ({ ...overlay, ...patch } as StoryElement) : overlay)),
    );
  };

  const updateTextOverlay = (id: string, patch: Partial<StoryTextElement>) => {
    updateElement(id, patch);
  };

  const updateStickerOverlay = (id: string, patch: Partial<StoryStickerElement>) => {
    updateElement(id, patch);
  };

  const updateMusicOverlay = (id: string, patch: Partial<StoryMusicElement>) => {
    updateElement(id, patch);
  };

  const handleSharePress = () => {
    if (publishing) return;
    Animated.sequence([
      Animated.timing(shareScaleAnim, { toValue: 0.86, duration: 80, useNativeDriver: true }),
      Animated.spring(shareScaleAnim, { toValue: 1, damping: 10, stiffness: 220, useNativeDriver: true }),
    ]).start();
    void publish();
  };

  const publish = async () => {
    if (!mediaUri) {
      Alert.alert("Missing photo", "Open this screen from Create Story.");
      return;
    }

    try {
      setEditorState((previous) => ({ ...previous, exportMode: true }));
      setPublishing(true);
      const exportedUri = await exportStoryImage(viewShotRef);
      const uploaded = await uploadStoryMedia({
        uri: exportedUri,
        name: `story-${Date.now()}.jpg`,
        type: "image/jpeg",
      });

      const music = storyElements.find((item) => item.type === "music") as StoryMusicElement | undefined;
      const musicMeta = music
        ? `\n\n[music:${music.title} - ${music.artist};start=${music.startTime};duration=${music.duration};volume=${music.volume};orig=${music.originalMediaVolume};muted=${music.isMuted}]`
        : "";

      await createStory({
        image_url: uploaded.url,
        caption: `${editorState.caption.trim() || ""}${musicMeta}`.trim() || undefined,
      });

      invalidateStories();

      await AsyncStorage.removeItem(getDraftKey(mediaUri));

      router.replace("/(tabs)/chat");
    } catch (error: any) {
      Alert.alert("Publish failed", error?.response?.data?.detail || error?.message || "Could not publish story.");
    } finally {
      setEditorState((previous) => ({ ...previous, exportMode: false }));
      setPublishing(false);
    }
  };

  const stopMusicPreview = () => {
    if (previewLoopRef.current) {
      clearInterval(previewLoopRef.current);
      previewLoopRef.current = null;
    }
    previewPlayerRef.current?.pause();
    previewPlayerRef.current?.remove();
    previewPlayerRef.current = null;
    setPreviewingTrackId(null);
  };

  const handlePreviewTrack = (track: MusicTrack) => {
    if (editorState.previewMode) {
      Alert.alert("Preview mode active", "Turn off story preview to audition another track.");
      return;
    }

    if (previewingTrackId === track.id) {
      stopMusicPreview();
      return;
    }

    stopMusicPreview();
    const player = createAudioPlayer({ uri: track.audioUri });
    previewPlayerRef.current = player;
    setPreviewingTrackId(track.id);
    player.play();
  };

  React.useEffect(() => {
    const currentMusic = storyElements.find((item): item is StoryMusicElement => item.type === "music");

    if (!editorState.previewMode || !currentMusic || currentMusic.isMuted) {
      if (previewingTrackId) {
        stopMusicPreview();
      }
      return;
    }

    stopMusicPreview();
    const player = createAudioPlayer({ uri: currentMusic.audioUri });
    previewPlayerRef.current = player;
    const startAt = Math.max(0, currentMusic.startTime);
    const clipDuration = Math.max(1, currentMusic.duration);

    player.seekTo(startAt);
    player.play();

    previewLoopRef.current = setInterval(() => {
      player.seekTo(startAt);
      player.play();
    }, clipDuration * 1000);

    return () => {
      if (previewLoopRef.current) {
        clearInterval(previewLoopRef.current);
        previewLoopRef.current = null;
      }
      player.pause();
      player.remove();
      if (previewPlayerRef.current === player) {
        previewPlayerRef.current = null;
      }
    };
  }, [editorState.previewMode, previewingTrackId, storyElements]);

  const handleSelectTrack = (track: MusicTrack) => {
    const existingMusic = storyElements.find((item): item is StoryMusicElement => item.type === "music");
    if (existingMusic) {
      updateMusicOverlay(existingMusic.id, {
        trackId: track.id,
        title: track.title,
        artist: track.artist,
        audioUri: track.audioUri,
        coverArt: track.coverArt,
      });
      setSelectedMusicId(existingMusic.id);
      setSelectedOverlayId(existingMusic.id);
      setEditingOverlayId(existingMusic.id);
      return;
    }

    const id = makeId("music");
    const musicElement: StoryMusicElement = {
      id,
      type: "music",
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      audioUri: track.audioUri,
      coverArt: track.coverArt,
      startTime: 0,
      duration: 15,
      volume: 0.8,
      originalMediaVolume: isVideoStory ? 1 : 0,
      isMuted: false,
      x: 0.5,
      y: 0.2,
      size: 1,
      rotation: 0,
    };

    setStoryElements((previous) => [...previous, musicElement]);
    setSelectedMusicId(id);
    setSelectedOverlayId(id);
    setEditingOverlayId(id);
  };

  const removeSelectedMusic = () => {
    setStoryElements((previous) => previous.filter((item) => item.type !== "music"));
    setSelectedMusicId(null);
    if (selectedOverlayId && selectedOverlayId.startsWith("music")) {
      setSelectedOverlayId(null);
      setEditingOverlayId(null);
    }
  };

  const saveDraft = async () => {
    if (!mediaUri) {
      return;
    }

    try {
      setSavingDraft(true);
      await AsyncStorage.setItem(
        getDraftKey(mediaUri),
        JSON.stringify({
          editorState: {
            ...editorState,
            storyElements,
          },
          drawColor,
          drawWidth,
        })
      );
      Alert.alert("Saved", "Your styling draft is saved.");
    } catch {
      Alert.alert("Save failed", "Could not save your draft.");
    } finally {
      setSavingDraft(false);
    }
  };

  const discardDraft = () => {
    if (!mediaUri) {
      return;
    }

    Alert.alert("Discard draft?", "This will clear saved and current edits for this media.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Discard",
        style: "destructive",
        onPress: async () => {
          await AsyncStorage.removeItem(getDraftKey(mediaUri));
          setEditorState(DEFAULT_STORY_EDITOR_STATE);
          setStoryElements([]);
          setTextDraft("");
          setSelectedTextId(null);
          setSelectedStickerId(null);
          setSelectedMusicId(null);
          setSelectedOverlayId(null);
          setEditingOverlayId(null);
          setMode("none");
          setDrawColor("#FFFFFF");
          setDrawWidth(5);
          Alert.alert("Cleared", "Draft removed.");
        },
      },
    ]);
  };

  const closePanel = () => {
    if (mode === "text") {
      const value = textDraft.trim();

      if (selectedTextId) {
        if (value) {
          // Commit the current draft text into the existing element.
          updateTextOverlay(selectedTextId, { text: value });
        } else {
          // Draft is empty — this typically means RN fired onChangeText("") during
          // TextInput mount and wiped textDraft before the user pressed Done.
          // Use the element's own committed text as the source of truth.
          // Only remove the element if it genuinely has no text content (a ghost).
          const committedEl = storyElements.find(
            (el): el is StoryTextElement =>
              el.type === "text" && el.id === selectedTextId
          );
          if (!committedEl?.text?.trim()) {
            setStoryElements((previous) =>
              previous.filter((item) => item.id !== selectedTextId)
            );
          }
          // else: element has valid committed text — leave it as-is.
        }
      } else if (value) {
        // User typed but never tapped Add — create the element now on Done.
        const id = makeId("txt");
        setStoryElements((previous) => [
          ...previous,
          {
            id,
            type: "text",
            text: value,
            color: "#FFFFFF",
            x: 0.5,
            y: 0.35,
            size: 30,
            rotation: 0,
            align: "center",
            backgroundEnabled: true,
            fontPreset: "modern",
          },
        ]);
      }

      setTextDraft("");
    }
    if (mode === "music") {
      stopMusicPreview();
    }
    setMode("none");
    setSelectedTextId(null);
    setSelectedStickerId(null);
    setSelectedMusicId(null);
    setSelectedOverlayId(null);
    setEditingOverlayId(null);
  };

  const panelAnimatedStyle = {
    opacity: panelSlide,
    transform: [
      {
        translateY: panelSlide.interpolate({
          inputRange: [0, 1],
          outputRange: [18, 0],
        }),
      },
    ],
  };

  if (!mediaUri) {
    return (
      <SafeAreaView style={styles.emptyRoot}>
        <Text style={styles.emptyText}>No media selected.</Text>
        <Pressable
          onPress={() =>
            goBackOrFallback({
              signedInFallback: "/(tabs)/chat",
              signedOutFallback: "/login",
            })
          }
          style={styles.emptyButton}
        >
          <Text style={styles.emptyButtonText}>Back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <KeyboardAvoidingView style={styles.keyboardWrap} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <View style={styles.header}>
          <Pressable
            onPress={() =>
              goBackOrFallback({
                signedInFallback: "/(tabs)/chat",
                signedOutFallback: "/login",
              })
            }
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <MaterialIcons name="close" size={22} color="#F3E5FB" />
          </Pressable>
          <Text style={styles.title}>{editingOverlayId ? "Story Editor • Edit" : "Story Editor"}</Text>
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => setEditorState((previous) => ({ ...previous, previewMode: !previous.previewMode }))}
              style={({ pressed }) => [styles.previewButton, editorState.previewMode && styles.previewButtonActive, pressed && styles.pressed]}
              disabled={publishing}
            >
              <MaterialIcons name={editorState.previewMode ? "pause" : "play-arrow"} size={16} color="#FCEFFE" />
              <Text style={styles.previewLabel}>{editorState.previewMode ? "Preview On" : "Preview"}</Text>
            </Pressable>
            <Pressable onPress={discardDraft} style={({ pressed }) => [styles.discardButton, pressed && styles.pressed]} disabled={savingDraft || publishing}>
              <Text style={styles.discardLabel}>Discard</Text>
            </Pressable>
            <Pressable onPress={saveDraft} style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]} disabled={savingDraft || publishing}>
              {savingDraft ? <ActivityIndicator color="#F6E9FD" size="small" /> : <Text style={styles.saveLabel}>Save</Text>}
            </Pressable>
          </View>
        </View>

        <View style={styles.canvasWrap}>
          <ViewShot ref={viewShotRef} style={styles.viewShot}>
            <StoryEditorCanvas
              mediaUri={mediaUri}
              state={{
                ...editorState,
                storyElements,
              }}
              selectedTextId={selectedTextId}
              selectedStickerId={selectedStickerId}
              selectedMusicId={selectedMusicId}
              drawingMode={mode === "draw"}
              drawColor={drawColor}
              drawWidth={drawWidth}
              onSelectText={(id) => {
                setSelectedTextId(id);
                if (id) {
                  const overlay = storyElements.find((item) => item.id === id);
                  setTextDraft((overlay as StoryTextElement | undefined)?.text ?? "");
                  setSelectedOverlayId(id);
                  setEditingOverlayId(id);
                  setMode("text");
                }
              }}
              onSelectSticker={(id) => {
                setSelectedStickerId(id);
                if (id) {
                  setSelectedOverlayId(id);
                  setEditingOverlayId(id);
                  setMode("sticker");
                }
              }}
              onSelectMusic={(id) => {
                setSelectedMusicId(id);
                if (id) {
                  setSelectedOverlayId(id);
                  setEditingOverlayId(id);
                  setMode("music");
                }
              }}
              onAddStroke={(stroke) => {
                setEditorState((previous) => ({
                  ...previous,
                  drawStrokes: [...previous.drawStrokes, stroke],
                }));
              }}
              onUpdateText={updateTextOverlay}
              onUpdateSticker={updateStickerOverlay}
              onUpdateMusic={updateMusicOverlay}
            />
          </ViewShot>
        </View>

        {selectedMusicOverlay ? (
          <Animated.View
            style={[
              styles.musicInfoCard,
              {
                opacity: musicCardAnim,
                transform: [
                  {
                    translateY: musicCardAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [8, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            <MaterialIcons name="graphic-eq" size={18} color={selectedMusicOverlay.isMuted ? "#C7B9CF" : "#FFD6E8"} />
            <View style={styles.musicInfoMeta}>
              <Text style={styles.musicInfoTitle} numberOfLines={1}>
                {selectedMusicOverlay.title}
              </Text>
              <Text style={styles.musicInfoArtist} numberOfLines={1}>
                {selectedMusicOverlay.artist}
              </Text>
              <View style={styles.musicDurationTrack}>
                <View
                  style={[
                    styles.musicDurationFill,
                    {
                      width: `${Math.min(100, Math.max(8, (selectedMusicOverlay.duration / 30) * 100))}%`,
                    },
                  ]}
                />
              </View>
            </View>
            <Text style={styles.musicInfoTime}>{selectedMusicOverlay.duration.toFixed(1)}s</Text>
          </Animated.View>
        ) : null}

        <View style={styles.captionRow}>
          <TextInput
            value={editorState.caption}
            onChangeText={(value) => setEditorState((previous) => ({ ...previous, caption: value }))}
            placeholder="Write a caption"
            placeholderTextColor="#9688A3"
            style={styles.captionInput}
          />
        </View>

        {mode === "filter" ? (
          <Animated.View style={panelAnimatedStyle}>
            <View style={styles.effectHeader}>
              <Text style={styles.effectTitle}>Filters</Text>
              <Pressable onPress={closePanel} style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}>
                <Text style={styles.doneLabel}>Done</Text>
              </Pressable>
            </View>
            <FilterPanel
              previewUri={mediaUri}
              value={editorState.filter}
              onChange={(filter) => setEditorState((previous) => ({ ...previous, filter }))}
            />
          </Animated.View>
        ) : null}

        {mode === "adjust" ? (
          <Animated.View style={panelAnimatedStyle}>
            <View style={styles.effectHeader}>
              <Text style={styles.effectTitle}>Adjust</Text>
              <Pressable onPress={closePanel} style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}>
                <Text style={styles.doneLabel}>Done</Text>
              </Pressable>
            </View>
            <AdjustmentPanel
              value={editorState.adjustments}
              onChange={(patch) =>
                setEditorState((previous) => ({
                  ...previous,
                  adjustments: {
                    ...previous.adjustments,
                    ...patch,
                  },
                }))
              }
            />
          </Animated.View>
        ) : null}

        {mode === "text" ? (
          <Animated.View style={panelAnimatedStyle}>
            <View style={styles.effectHeader}>
              <Text style={styles.effectTitle}>Text</Text>
              <Pressable onPress={closePanel} style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}>
                <Text style={styles.doneLabel}>Done</Text>
              </Pressable>
            </View>
            <TextOverlayEditor
              key={selectedTextId ?? "new"}
              selectedOverlay={selectedTextOverlay}
              draft={textDraft}
              onDraftChange={setTextDraft}
              onCreate={(text, color) => {
                const id = makeId("txt");
                setStoryElements((previous) => [
                  ...previous,
                  {
                    id,
                    type: "text",
                    text,
                    color,
                    x: 0.5,
                    y: 0.35,
                    size: 30,
                    rotation: 0,
                    align: "center",
                    backgroundEnabled: true,
                    fontPreset: "modern",
                  },
                ]);
                setTextDraft(text);
                setSelectedTextId(id);
                setSelectedOverlayId(id);
                setEditingOverlayId(id);
              }}
              onUpdate={updateTextOverlay}
              onDelete={(id) => {
                setStoryElements((previous) => previous.filter((overlay) => overlay.id !== id));
                setTextDraft("");
                setSelectedTextId(null);
                if (selectedOverlayId === id) {
                  setSelectedOverlayId(null);
                  setEditingOverlayId(null);
                }
              }}
            />
          </Animated.View>
        ) : null}

        {mode === "sticker" ? (
          <Animated.View style={panelAnimatedStyle}>
            <View style={styles.effectHeader}>
              <Text style={styles.effectTitle}>Sticker</Text>
              <Pressable onPress={closePanel} style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}>
                <Text style={styles.doneLabel}>Done</Text>
              </Pressable>
            </View>
            <StickerPicker
              onPick={(emoji) => {
                const id = makeId("stk");
                setStoryElements((previous) => [
                  ...previous,
                  {
                    id,
                    type: "sticker",
                    emoji,
                    x: 0.5,
                    y: 0.6,
                    size: 42,
                    rotation: 0,
                  },
                ]);
                setSelectedStickerId(id);
                setSelectedOverlayId(id);
                setEditingOverlayId(id);
              }}
            />
          </Animated.View>
        ) : null}

        {mode === "draw" ? (
          <Animated.View style={panelAnimatedStyle}>
            <View style={styles.effectHeader}>
              <Text style={styles.effectTitle}>Draw</Text>
              <Pressable onPress={closePanel} style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}>
                <Text style={styles.doneLabel}>Done</Text>
              </Pressable>
            </View>
            <View style={styles.drawPanel}>
              <View style={styles.drawColors}>
                {DRAW_COLORS.map((color) => (
                  <Pressable
                    key={color}
                    onPress={() => setDrawColor(color)}
                    style={({ pressed }) => [
                      styles.colorDot,
                      { backgroundColor: color },
                      drawColor === color && styles.colorDotActive,
                      pressed && styles.pressed,
                    ]}
                  />
                ))}
              </View>
              <Slider
                value={drawWidth}
                minimumValue={2}
                maximumValue={14}
                step={1}
                minimumTrackTintColor="#FF9BB8"
                maximumTrackTintColor="rgba(255,255,255,0.24)"
                thumbTintColor="#FFF0F5"
                onValueChange={setDrawWidth}
              />
              <Pressable
                onPress={() => setEditorState((previous) => ({ ...previous, drawStrokes: [] }))}
                style={({ pressed }) => [styles.clearButton, pressed && styles.pressed]}
              >
                <Text style={styles.clearLabel}>Clear drawing</Text>
              </Pressable>
            </View>
          </Animated.View>
        ) : null}

        {mode === "music" ? (
          <Animated.View style={panelAnimatedStyle}>
            <View style={styles.effectHeader}>
              <Text style={styles.effectTitle}>Music</Text>
              <Pressable onPress={closePanel} style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}>
                <Text style={styles.doneLabel}>Done</Text>
              </Pressable>
            </View>
            <MusicPanel
              query={musicQuery}
              tracks={MOCK_TRACKS}
              selectedMusic={selectedMusicOverlay}
              previewingTrackId={previewingTrackId}
              isVideoStory={isVideoStory}
              onQueryChange={setMusicQuery}
              onPreviewTrack={handlePreviewTrack}
              onSelectTrack={handleSelectTrack}
              onUpdateSelectedMusic={(patch) => {
                if (selectedMusicOverlay) {
                  updateMusicOverlay(selectedMusicOverlay.id, patch);
                }
              }}
              onRemoveMusic={removeSelectedMusic}
            />
          </Animated.View>
        ) : null}

        {mode === "effects" ? (
          <Animated.View style={panelAnimatedStyle}>
            <View style={styles.effectHeader}>
              <Text style={styles.effectTitle}>Effects</Text>
              <Pressable onPress={closePanel} style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}>
                <Text style={styles.doneLabel}>Done</Text>
              </Pressable>
            </View>
            <View style={styles.placeholderPanel}>
              <Text style={styles.placeholderTitle}>Effects Presets</Text>
              <ScrollView horizontal contentContainerStyle={styles.effectsRow} showsHorizontalScrollIndicator={false}>
                {["Retro Glow", "VHS Soft", "Dream Pop", "Neon Bloom", "Film Dust"].map((name) => (
                  <Pressable key={name} style={({ pressed }) => [styles.effectChip, pressed && styles.pressed]}>
                    <Text style={styles.effectChipLabel}>{name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <Text style={styles.placeholderText}>Placeholders ready for beat-based visual effects and animated cards.</Text>
            </View>
          </Animated.View>
        ) : null}

        {mode === "crop" ? (
          <Animated.View style={panelAnimatedStyle}>
            <View style={styles.effectHeader}>
              <Text style={styles.effectTitle}>Crop</Text>
              <Pressable onPress={closePanel} style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}>
                <Text style={styles.doneLabel}>Done</Text>
              </Pressable>
            </View>
            <View style={styles.placeholderPanel}>
              <Text style={styles.placeholderTitle}>Aspect & Crop</Text>
              <View style={styles.cropRow}>
                {["9:16", "4:5", "1:1"].map((ratio) => (
                  <Pressable key={ratio} style={({ pressed }) => [styles.effectChip, pressed && styles.pressed]}>
                    <Text style={styles.effectChipLabel}>{ratio}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.placeholderText}>Crop hooks are ready for native gesture crop in the next pass.</Text>
            </View>
          </Animated.View>
        ) : null}

        <EditingToolbar
          mode={mode}
          onModeChange={(nextMode) => {
            if (nextMode !== "music") {
              stopMusicPreview();
            }
            setMode(nextMode);
            if (nextMode !== "text") {
              setSelectedTextId(null);
              setTextDraft("");
            } else if (!selectedTextId) {
              setTextDraft("");
            }
            if (nextMode !== "sticker") {
              setSelectedStickerId(null);
            }
            if (nextMode !== "music") {
              setSelectedMusicId(null);
            }
            if (nextMode === "none") {
              setSelectedOverlayId(null);
              setEditingOverlayId(null);
            }
          }}
        />

        {/* Floating Share FAB */}
        <Animated.View
          pointerEvents="box-none"
          style={[styles.shareFabWrap, { transform: [{ scale: shareScaleAnim }] }]}
        >
          <Pressable
            onPress={handleSharePress}
            disabled={publishing}
            android_ripple={{ color: "rgba(255,255,255,0.28)", borderless: true, radius: 32 }}
          >
            <LinearGradient
              colors={["#FF4D8D", "#CC44E0", "#8B5CF6"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.shareFabGradient}
            >
              {publishing ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <MaterialIcons name="send" size={24} color="#FFFFFF" />
              )}
            </LinearGradient>
          </Pressable>
        </Animated.View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#06030B",
  },
  keyboardWrap: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: "rgba(11,7,16,0.92)",
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  title: {
    color: "#F6EBFC",
    fontSize: 17,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  previewButton: {
    minWidth: 88,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 18,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  previewButtonActive: {
    backgroundColor: "rgba(126,255,212,0.2)",
    borderColor: "rgba(168,255,226,0.45)",
  },
  previewLabel: {
    color: "#F9EEFF",
    fontWeight: "700",
    fontSize: 11,
  },
  publishButton: {
    minWidth: 82,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: "#FF7A9D",
    shadowColor: "#FF7AA1",
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  discardButton: {
    minWidth: 72,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: "rgba(255,92,130,0.18)",
    borderWidth: 1,
    borderColor: "rgba(255,130,166,0.32)",
  },
  discardLabel: {
    color: "#FFD9E5",
    fontWeight: "800",
  },
  saveButton: {
    minWidth: 66,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  saveLabel: {
    color: "#F6E9FD",
    fontWeight: "800",
  },
  publishLabel: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  canvasWrap: {
    paddingHorizontal: 10,
    flex: 1,
    justifyContent: "center",
  },
  viewShot: {
    borderRadius: 26,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  musicInfoCard: {
    marginHorizontal: 12,
    marginTop: 8,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: "rgba(17,10,24,0.78)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  musicInfoMeta: {
    flex: 1,
  },
  musicInfoTitle: {
    color: "#FDEFF8",
    fontWeight: "800",
    fontSize: 12,
  },
  musicInfoArtist: {
    color: "#C7B6D1",
    fontSize: 11,
  },
  musicDurationTrack: {
    marginTop: 5,
    height: 4,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.12)",
    overflow: "hidden",
  },
  musicDurationFill: {
    height: "100%",
    borderRadius: 3,
    backgroundColor: "#FF94BC",
  },
  musicInfoTime: {
    color: "#BFAFD0",
    fontWeight: "700",
    fontSize: 11,
  },
  captionRow: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 8,
  },
  captionInput: {
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "rgba(255,255,255,0.07)",
    color: "#F5EBFD",
  },
  drawPanel: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(16,9,23,0.95)",
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 8,
  },
  effectHeader: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(12,6,18,0.94)",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  effectTitle: {
    color: "#F0E4F8",
    fontWeight: "800",
    fontSize: 13,
  },
  doneButton: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  doneLabel: {
    color: "#FFE8F2",
    fontWeight: "800",
    fontSize: 12,
  },
  drawColors: {
    flexDirection: "row",
    gap: 8,
  },
  colorDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
  },
  colorDotActive: {
    borderColor: "#FFFFFF",
    borderWidth: 2,
  },
  clearButton: {
    alignSelf: "flex-start",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: "rgba(255,96,128,0.2)",
  },
  clearLabel: {
    color: "#FFD8E4",
    fontWeight: "700",
  },
  placeholderPanel: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(16,9,23,0.95)",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 10,
  },
  placeholderTitle: {
    color: "#FAEEFF",
    fontWeight: "800",
    fontSize: 13,
  },
  placeholderText: {
    color: "#B7A8C4",
    fontSize: 12,
  },
  effectsRow: {
    gap: 8,
    paddingRight: 4,
  },
  cropRow: {
    flexDirection: "row",
    gap: 8,
  },
  effectChip: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  effectChipLabel: {
    color: "#EADFF2",
    fontWeight: "700",
    fontSize: 12,
  },
  emptyRoot: {
    flex: 1,
    backgroundColor: "#0B0610",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  emptyText: {
    color: "#E9DBF5",
    fontSize: 16,
  },
  emptyButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  emptyButtonText: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.84,
  },
  shareFabWrap: {
    position: "absolute",
    bottom: 94,
    right: 16,
    zIndex: 100,
    borderRadius: 32,
    shadowColor: "#FF4D8D",
    shadowOpacity: 0.7,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 4 },
    elevation: 14,
  },
  shareFabGradient: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.22)",
  },
});
