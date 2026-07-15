export type EditorFilter = "none" | "warm" | "cool" | "mono" | "sunset";

export interface AdjustmentState {
  brightness: number;
  contrast: number;
  saturation: number;
  vignette: number;
  blur: number;
}

export interface OverlayPoint {
  x: number;
  y: number;
}

export interface DrawStroke {
  id: string;
  color: string;
  width: number;
  points: OverlayPoint[];
}

export interface TextOverlay {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  color: string;
  rotation: number;
  bold?: boolean;
  italic?: boolean;
  align?: "left" | "center" | "right";
  backgroundEnabled?: boolean;
  fontPreset?: "modern" | "classic" | "mono";
}

export interface StickerOverlay {
  id: string;
  emoji: string;
  x: number;
  y: number;
  size: number;
  rotation: number;
}

export interface StoryMusic {
  id: string;
  type: "music";
  trackId: string;
  title: string;
  artist: string;
  audioUri: string;
  coverArt: string | null;
  startTime: number;
  duration: number;
  volume: number;
  originalMediaVolume: number;
  isMuted: boolean;
}

export interface StoryTextElement extends TextOverlay {
  type: "text";
}

export interface StoryStickerElement extends StickerOverlay {
  type: "sticker";
}

export interface StoryMusicElement extends StoryMusic {
  x: number;
  y: number;
  size: number;
  rotation: number;
}

export type StoryElement = StoryTextElement | StoryStickerElement | StoryMusicElement;

export interface StoryEditorState {
  filter: EditorFilter;
  adjustments: AdjustmentState;
  caption: string;
  storyElements: StoryElement[];
  drawStrokes: DrawStroke[];
  mediaMuted: boolean;
  originalMediaVolume: number;
  previewMode: boolean;
  exportMode: boolean;
}

export const DEFAULT_ADJUSTMENTS: AdjustmentState = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  vignette: 0,
  blur: 0,
};

export const DEFAULT_STORY_EDITOR_STATE: StoryEditorState = {
  filter: "none",
  adjustments: DEFAULT_ADJUSTMENTS,
  caption: "",
  storyElements: [],
  drawStrokes: [],
  mediaMuted: false,
  originalMediaVolume: 1,
  previewMode: false,
  exportMode: false,
};
