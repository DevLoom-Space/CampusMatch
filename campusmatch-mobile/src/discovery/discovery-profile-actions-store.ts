import { create } from "zustand";

type DiscoveryDecision = "like" | "pass";
type RecentDiscoveryDecision = {
  decision: DiscoveryDecision;
  decidedAt: number;
};

const RECENT_DISCOVERY_DECISION_TTL_MS = 45 * 60 * 1000;

function pruneRecentDecisions(
  recentDecisionsByUserId: Record<string, RecentDiscoveryDecision>,
  maxAgeMs: number,
  now = Date.now()
) {
  return Object.fromEntries(
    Object.entries(recentDecisionsByUserId).filter(([, entry]) => {
      return now - entry.decidedAt <= maxAgeMs;
    })
  );
}

type DiscoveryDecisionStore = {
  decisionsByUserId: Record<string, DiscoveryDecision>;
  recentDecisionsByUserId: Record<string, RecentDiscoveryDecision>;
  setDecision: (userId: string, decision: DiscoveryDecision) => void;
  consumeDecisions: () => Record<string, DiscoveryDecision>;
  getRecentDecisions: (maxAgeMs?: number) => Record<string, DiscoveryDecision>;
};

export const useDiscoveryProfileActionsStore = create<DiscoveryDecisionStore>((set, get) => ({
  decisionsByUserId: {},
  recentDecisionsByUserId: {},

  setDecision: (userId, decision) => {
    if (!userId) return;
    const now = Date.now();
    set((state) => ({
      decisionsByUserId: {
        ...state.decisionsByUserId,
        [userId]: decision,
      },
      recentDecisionsByUserId: {
        ...pruneRecentDecisions(
          state.recentDecisionsByUserId,
          RECENT_DISCOVERY_DECISION_TTL_MS,
          now
        ),
        [userId]: {
          decision,
          decidedAt: now,
        },
      },
    }));
  },

  consumeDecisions: () => {
    const pending = get().decisionsByUserId;
    set((state) => ({
      decisionsByUserId: {},
      recentDecisionsByUserId: pruneRecentDecisions(
        state.recentDecisionsByUserId,
        RECENT_DISCOVERY_DECISION_TTL_MS
      ),
    }));
    return pending;
  },

  getRecentDecisions: (maxAgeMs = RECENT_DISCOVERY_DECISION_TTL_MS) => {
    const state = get();
    const recentDecisionsByUserId = pruneRecentDecisions(
      state.recentDecisionsByUserId,
      maxAgeMs
    );

    if (
      Object.keys(recentDecisionsByUserId).length !==
      Object.keys(state.recentDecisionsByUserId).length
    ) {
      set({ recentDecisionsByUserId });
    }

    return Object.fromEntries(
      Object.entries(recentDecisionsByUserId).map(([userId, entry]) => [
        userId,
        entry.decision,
      ])
    );
  },
}));
