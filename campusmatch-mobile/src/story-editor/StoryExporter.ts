import type { RefObject } from "react";
import { captureRef } from "react-native-view-shot";
import type ViewShot from "react-native-view-shot";

export async function exportStoryImage(viewShotRef: RefObject<ViewShot | null>): Promise<string> {
  if (!viewShotRef.current) {
    throw new Error("Editor not ready yet");
  }

  const uri = await captureRef(viewShotRef, {
    format: "jpg",
    quality: 0.94,
    result: "tmpfile",
  });

  if (!uri) {
    throw new Error("Could not export story image");
  }

  return uri;
}
