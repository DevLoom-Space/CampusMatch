import { create } from "zustand";

export type MainTabKey = "home" | "discovery" | "chat" | "winkora";

type TabReselectState = {
  tokens: Record<MainTabKey, number>;
  emitReselect: (tab: MainTabKey) => void;
};

const initialTokens: Record<MainTabKey, number> = {
  home: 0,
  discovery: 0,
  chat: 0,
  winkora: 0,
};

export const useTabReselectStore = create<TabReselectState>((set) => ({
  tokens: initialTokens,
  emitReselect: (tab) =>
    set((state) => ({
      tokens: {
        ...state.tokens,
        [tab]: state.tokens[tab] + 1,
      },
    })),
}));
