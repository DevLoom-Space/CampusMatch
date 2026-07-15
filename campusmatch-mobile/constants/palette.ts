export const THEME_BG = "transparent";
export const DYNAMIC_MESH_TOP_LEFT = "rgba(240, 230, 255, 0.5)";
export const DYNAMIC_MESH_TOP_LEFT_STRONG = "rgba(240, 230, 255, 1)";
export const DYNAMIC_MESH_MID = "rgba(246, 243, 255, 0.75)";
export const DYNAMIC_MESH_BOTTOM_RIGHT = "rgba(240, 255, 244, 0.5)";

// Per-screen tint tokens (exposed for easy tuning)
export const SCREEN_TINT_FEED = "rgba(240, 230, 255, 1)";
export const SCREEN_TINT_DISCOVERY = "rgba(240, 230, 255, 0.38)";
export const SCREEN_TINT_CHAT = "rgba(240, 230, 255, 0.30)";
export const SCREEN_TINT_PROFILE = "rgba(240, 230, 255, 0.36)";
export const SCREEN_BORDER_PROFILE = "rgba(240, 230, 255, 0.40)";

export const AppPalette = {
  brand: {
    primary: "#6D5DF6",
    primaryDark: "#5B4DE0",
    primarySoft: "#EEEAFE",
    accentPurple: "#6D5DF6",
    accentPurpleSoft: "#EEEAFE",
  },
  accent: {
    lavender: "#EEEAFE",
    lilac: "#F1EDFF",
    sky: "#F1F5FF",
  },
  anchor: {
    dark: "#1F2430",
  },
  background: {
    base: THEME_BG,
    elevated: "#FFFFFF",
    surfaceSolid: "#FFFFFF",
    surfaceSoft: "#F8F8FB",
    tintIndigo: "rgba(109, 93, 246, 0.10)",
    tintPurple: "rgba(109, 93, 246, 0.08)",
    tintBlue: "rgba(109, 93, 246, 0.06)",
  },
  text: {
    primary: "#1F2430",
    secondary: "#6B7280",
    muted: "#9AA3B2",
    onPrimary: "#FFFFFF",
  },
  neutral: {
    borderSubtle: "#ECEAF3",
    divider: "#F1EFF7",
    iconInactive: "#7C8595",
  },
  glass: {
    surface: "#FFFFFF",
    border: "#ECEAF3",
    card: "#FFFFFF",
  },
  state: {
    danger: "#EF4444",
    success: "#22C55E",
    warning: "#F59E0B",
  },
} as const;
