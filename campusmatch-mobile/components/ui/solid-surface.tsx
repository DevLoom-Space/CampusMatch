import type { PropsWithChildren } from "react";
import { View, type ViewProps } from "react-native";

type SolidSurfaceProps = PropsWithChildren<
  ViewProps & {
    intensity?: number;
    tint?: "light" | "dark" | "default";
  }
>;

export function SolidSurface({ children, intensity: _intensity, tint: _tint, ...props }: SolidSurfaceProps) {
  const backgroundColor = _tint === "dark" ? "#241536" : "#FCF8FF";

  return (
    <View {...props} style={[props.style, { backgroundColor }]}>
      {children}
    </View>
  );
}
