import type { EditorFilter } from "./types";

export interface FilterPreset {
  key: EditorFilter;
  label: string;
  subtitle: string;
  icon: "photo-filter" | "wb-sunny" | "ac-unit" | "contrast" | "local-fire-department";
  overlayColor: string | null;
  overlayOpacity: number;
  previewGradient: [string, string, string];
}

export const FILTER_PRESETS: FilterPreset[] = [
  {
    key: "none",
    label: "Original",
    subtitle: "Clean and natural",
    icon: "photo-filter",
    overlayColor: null,
    overlayOpacity: 0,
    previewGradient: ["rgba(255,255,255,0.06)", "rgba(255,255,255,0.02)", "rgba(255,255,255,0.12)"],
  },
  {
    key: "warm",
    label: "Warm",
    subtitle: "Golden campus glow",
    icon: "wb-sunny",
    overlayColor: "#FF8A3D",
    overlayOpacity: 0.16,
    previewGradient: ["rgba(255,191,120,0.30)", "rgba(255,143,69,0.22)", "rgba(255,114,130,0.28)"],
  },
  {
    key: "cool",
    label: "Cool",
    subtitle: "Fresh late-night vibe",
    icon: "ac-unit",
    overlayColor: "#5EC1FF",
    overlayOpacity: 0.16,
    previewGradient: ["rgba(150,225,255,0.22)", "rgba(95,193,255,0.16)", "rgba(159,164,255,0.22)"],
  },
  {
    key: "mono",
    label: "Mono",
    subtitle: "Soft cinematic grayscale",
    icon: "contrast",
    overlayColor: "#8B8B8B",
    overlayOpacity: 0.28,
    previewGradient: ["rgba(245,245,245,0.10)", "rgba(122,122,122,0.22)", "rgba(42,42,42,0.30)"],
  },
  {
    key: "sunset",
    label: "Sunset",
    subtitle: "Rosy pink hour",
    icon: "local-fire-department",
    overlayColor: "#FF3D7A",
    overlayOpacity: 0.14,
    previewGradient: ["rgba(255,175,122,0.22)", "rgba(255,88,157,0.22)", "rgba(174,104,255,0.28)"],
  },
];

export function getFilterOverlay(filter: EditorFilter): { color: string; opacity: number } | null {
  const preset = FILTER_PRESETS.find((item) => item.key === filter);
  if (!preset?.overlayColor) {
    return null;
  }

  return {
    color: preset.overlayColor,
    opacity: preset.overlayOpacity,
  };
}
