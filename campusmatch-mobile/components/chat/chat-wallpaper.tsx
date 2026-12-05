import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Defs, G, Path, Circle, Pattern, Rect } from "react-native-svg";

/**
 * Campus-themed chat wallpaper.
 *
 * Drawn as a vector <Pattern> rather than shipping a PNG tile. The previous
 * implementation referenced `{ uri: "../../assets/images/chat-pattern-tile.png" }`,
 * which could never render: React Native needs `require()` for bundled assets
 * (a relative path in `uri` is treated as a URL), and that file did not exist
 * in the repo. Vector avoids that whole class of bug, stays crisp on every
 * screen density, and lets the doodles be recoloured from the palette.
 *
 * Rendered behind the message list with pointerEvents="none" so it never
 * intercepts taps, long-presses, or the reply swipe gesture.
 */

const TILE_SIZE = 68;

type ChatWallpaperProps = {
  /** Primary doodle stroke (graduation caps, books, clocks). */
  color?: string;
  /** Accent stroke used for the hearts. */
  accentColor?: string;
  /** Base fill painted under the doodles. */
  backgroundColor?: string;
  /**
   * Doodle opacity. Kept low so text stays readable, but high enough to
   * actually be visible — the old style used 0.05, which was invisible.
   */
  opacity?: number;
  style?: StyleProp<ViewStyle>;
};

function ChatWallpaperComponent({
  color = "#6D5DF6",
  accentColor = "#F45F7A",
  backgroundColor = "#F6F2FE",
  opacity = 0.11,
  style,
}: ChatWallpaperProps) {
  return (
    <View
      style={[StyleSheet.absoluteFill, { backgroundColor }, style]}
      pointerEvents="none"
    >
      <Svg width="100%" height="100%" opacity={opacity}>
        <Defs>
          <Pattern
            id="campusDoodles"
            width={TILE_SIZE}
            height={TILE_SIZE}
            patternUnits="userSpaceOnUse"
          >
            <G
              stroke={color}
              strokeWidth={1.5}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {/* Graduation cap */}
              <Path d="M7 15 l9-5 l9 5 l-9 4.5 z" />
              <Path d="M7 15 v5.5 l9 4.5 v-5.5" />
              <Path d="M25 15 v7" />

              {/* Open book */}
              <Path d="M43 12 h11 v13 h-11 z" />
              <Path d="M43 12 l5.5-3.5 l5.5 3.5" />
              <Path d="M48.5 8.5 v16.5" />

              {/* Clock */}
              <Circle cx={50} cy={48} r={6.5} />
              <Path d="M50 44 v4.5 l3 2" strokeWidth={1.3} />

              {/* Spark / plus */}
              <Path d="M28 30 h9 M32.5 25.5 v9" strokeWidth={1.3} />

              {/* Chat bubble */}
              <Path d="M7 40 h12 a3 3 0 0 1 3 3 v6 a3 3 0 0 1 -3 3 h-7 l-4 4 v-4 a3 3 0 0 1 -1-2 v-7 a3 3 0 0 1 0-3 z" />
            </G>

            {/* Heart in the coral accent, so the pattern reads as a dating
                product rather than a generic study app. */}
            <G
              stroke={accentColor}
              strokeWidth={1.5}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <Path d="M33 52 c-3.2-3-6.5-5-6.5-8.2 a3.6 3.6 0 0 1 6.5-2.1 a3.6 3.6 0 0 1 6.5 2.1 c0 3.2-3.3 5.2-6.5 8.2 z" />
            </G>
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#campusDoodles)" />
      </Svg>
    </View>
  );
}

export const ChatWallpaper = React.memo(ChatWallpaperComponent);
