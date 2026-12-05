import { create } from "zustand";

import { type Post } from "@/src/api/posts";

type SavedPostStore = {
  savedPostIds: Record<string, boolean>;
  setPostSaved: (postId: string, isSaved: boolean) => void;
  removeSavedPost: (postId: string) => void;
};

export const useSavedPostStore = create<SavedPostStore>((set) => ({
  savedPostIds: {},

  setPostSaved: (postId, isSaved) =>
    set((current) => ({
      savedPostIds: {
        ...current.savedPostIds,
        [String(postId)]: isSaved,
      },
    })),

  removeSavedPost: (postId) =>
    set((current) => {
      const next = { ...current.savedPostIds };
      delete next[String(postId)];
      return { savedPostIds: next };
    }),
}));

export function applySavedPostState(post: Post, savedPostIds: Record<string, boolean>): Post {
  const key = String(post.id);
  if (typeof savedPostIds[key] !== "boolean") {
    return post;
  }
  return {
    ...post,
    is_saved: savedPostIds[key],
  };
}
