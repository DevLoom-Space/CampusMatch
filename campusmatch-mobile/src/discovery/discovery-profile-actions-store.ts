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
      // Prune against the real TTL here — this is the only place
      // recentDecisionsByUserId should shrink.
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
    if (Object.keys(pending).length === 0) {
      return pending; // nothing to clear, skip the set() and the re-render
    }
    set((state) => ({
      decisionsByUserId: {},
      recentDecisionsByUserId: pruneRecentDecisions(
        state.recentDecisionsByUserId,
        RECENT_DISCOVERY_DECISION_TTL_MS
      ),
    }));
    return pending;
  },

  // Pure read — never writes back to the store. A caller passing a
  // shorter maxAgeMs than the TTL just gets a narrower view; it can't
  // accidentally delete still-valid entries.
  getRecentDecisions: (maxAgeMs = RECENT_DISCOVERY_DECISION_TTL_MS) => {
    const recentDecisionsByUserId = pruneRecentDecisions(
      get().recentDecisionsByUserId,
      maxAgeMs
    );

    return Object.fromEntries(
      Object.entries(recentDecisionsByUserId).map(([userId, entry]) => [
        userId,
        entry.decision,
      ])
    );
  },
}));