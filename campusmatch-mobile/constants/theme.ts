/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import { Platform } from 'react-native';
import { AppPalette } from './palette';

const tintColorLight = AppPalette.brand.primary;
const tintColorDark = AppPalette.brand.primarySoft;

export const Colors = {
  light: {
    text: AppPalette.text.primary,
    background: AppPalette.background.base,
    tint: tintColorLight,
    icon: AppPalette.neutral.iconInactive,
    tabIconDefault: AppPalette.neutral.iconInactive,
    tabIconSelected: tintColorLight,
    card: AppPalette.background.surfaceSolid,
    border: AppPalette.neutral.borderSubtle,
    accent: AppPalette.brand.primarySoft,
    glass: AppPalette.background.surfaceSoft,
    glassBorder: AppPalette.neutral.borderSubtle,
  },
  dark: {
    text: '#F8FAFC',
    background: AppPalette.anchor.dark,
    tint: tintColorDark,
    icon: '#CBD5E1',
    tabIconDefault: '#94A3B8',
    tabIconSelected: tintColorDark,
    card: '#1E293B',
    border: '#334155',
    accent: AppPalette.brand.primary,
    glass: '#1E293B',
    glassBorder: '#334155',
  },
};

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    rounded: "'SF Pro Rounded', 'Hiragino Maru Gothic ProN', Meiryo, 'MS PGothic', sans-serif",
    mono: "SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  },
});
