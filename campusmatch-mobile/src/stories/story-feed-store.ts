import { create } from "zustand";

type StoryFeedState = {
  revision: number;
  invalidateStories: () => void;
};

export const useStoryFeedStore = create<StoryFeedState>((set) => ({
  revision: 0,
  invalidateStories: () => set((state) => ({ revision: state.revision + 1 })),
}));