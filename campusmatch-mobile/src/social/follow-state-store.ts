import { create } from "zustand";
import { followUser, unfollowUser } from "@/src/api/discovery";
import { showSubtleErrorToast } from "@/src/ui/subtle-toast";

type FollowStateMap = Record<string, boolean>;
type BusyStateMap = Record<string, boolean>;
type CooldownStateMap = Record<string, number>;

const FOLLOW_TOGGLE_COOLDOWN_MS = 420;

type FollowStateStore = {
  followingByUser: FollowStateMap;
  busyByUser: BusyStateMap;
  cooldownUntilByUser: CooldownStateMap;
  seedFollowStates: (states: FollowStateMap) => void;
  setFollowState: (userId: string, isFollowing: boolean) => void;
  toggleFollow: (userId: string, fallbackCurrent?: boolean) => Promise<boolean>;
};

export const useFollowStateStore = create<FollowStateStore>((set, get) => ({
  followingByUser: {},
  busyByUser: {},
  cooldownUntilByUser: {},

  seedFollowStates: (states) => {
    if (!states || Object.keys(states).length === 0) return;
    set((current) => ({
      followingByUser: {
        ...states,
        ...current.followingByUser,
      },
    }));
  },

  setFollowState: (userId, isFollowing) => {
    if (!userId) return;
    set((current) => ({
      followingByUser: {
        ...current.followingByUser,
        [userId]: isFollowing,
      },
    }));
  },

  toggleFollow: async (userId, fallbackCurrent = false) => {
    if (!userId) return false;

    const state = get();
    const now = Date.now();
    const cooldownUntil = state.cooldownUntilByUser[userId] || 0;
    if (state.busyByUser[userId]) {
      return state.followingByUser[userId] ?? fallbackCurrent;
    }
    if (cooldownUntil > now) {
      return state.followingByUser[userId] ?? fallbackCurrent;
    }

    const currentFollowing = state.followingByUser[userId] ?? fallbackCurrent;
    const nextFollowing = !currentFollowing;

    set((curr) => ({
      followingByUser: {
        ...curr.followingByUser,
        [userId]: nextFollowing,
      },
      busyByUser: {
        ...curr.busyByUser,
        [userId]: true,
      },
    }));

    try {
      if (currentFollowing) {
        await unfollowUser(userId);
      } else {
        await followUser(userId);
      }
      return nextFollowing;
    } catch {
      showSubtleErrorToast("Couldn't update follow right now.");
      set((curr) => ({
        followingByUser: {
          ...curr.followingByUser,
          [userId]: currentFollowing,
        },
      }));
      return currentFollowing;
    } finally {
      set((curr) => ({
        busyByUser: {
          ...curr.busyByUser,
          [userId]: false,
        },
        cooldownUntilByUser: {
          ...curr.cooldownUntilByUser,
          [userId]: Date.now() + FOLLOW_TOGGLE_COOLDOWN_MS,
        },
      }));
    }
  },
}));
