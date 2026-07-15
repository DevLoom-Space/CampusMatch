import React, { useEffect, useMemo, useState } from "react";
import { InteractionManager, StyleProp, View, ViewStyle, ImageStyle } from "react-native";
import { Image as ExpoImage, type ImageContentFit } from "expo-image";

type ProgressiveImageProps = {
  sourceUri?: string | null;
  thumbnailUri?: string | null;
  style?: StyleProp<ImageStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  contentFit?: ImageContentFit;
  transition?: number;
  recycleKey?: string;
};

function buildThumbnailUri(uri: string | null | undefined, size: number = 96) {
  if (!uri) return null;

  const trimmed = uri.trim();
  if (!trimmed) return null;

  if (!/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    parsed.searchParams.set("w", String(size));
    parsed.searchParams.set("h", String(size));
    parsed.searchParams.set("q", "35");
    parsed.searchParams.set("fit", "cover");
    return parsed.toString();
  } catch {
    const separator = trimmed.includes("?") ? "&" : "?";
    return `${trimmed}${separator}w=${size}&h=${size}&q=35&fit=cover`;
  }
}

export function buildProgressiveThumbnailUri(uri?: string | null, size: number = 96) {
  return buildThumbnailUri(uri, size);
}

export function ProgressiveImage({
  sourceUri,
  thumbnailUri,
  style,
  containerStyle,
  contentFit = "cover",
  transition = 150,
  recycleKey,
}: ProgressiveImageProps) {
  const [shouldLoadFullImage, setShouldLoadFullImage] = useState(false);

  const resolvedSourceUri = sourceUri?.trim() || "";
  const resolvedThumbnailUri = useMemo(
    () => thumbnailUri?.trim() || buildThumbnailUri(resolvedSourceUri),
    [resolvedSourceUri, thumbnailUri]
  );

  useEffect(() => {
    setShouldLoadFullImage(false);
    if (!resolvedSourceUri) {
      return;
    }

    const task = InteractionManager.runAfterInteractions(() => {
      setShouldLoadFullImage(true);
    });

    return () => {
      task.cancel();
    };
  }, [resolvedSourceUri]);

  if (!resolvedSourceUri) {
    return <View style={containerStyle} />;
  }

  const displayedSource = shouldLoadFullImage
    ? resolvedSourceUri
    : resolvedThumbnailUri || resolvedSourceUri;

  return (
    <ExpoImage
      key={recycleKey || resolvedSourceUri}
      source={{ uri: displayedSource }}
      placeholder={resolvedThumbnailUri ? { uri: resolvedThumbnailUri } : undefined}
      cachePolicy="disk"
      contentFit={contentFit}
      transition={transition}
      style={style}
      recyclingKey={recycleKey || resolvedSourceUri}
      placeholderContentFit={contentFit}
    />
  );
}
