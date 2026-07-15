import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

type IdMap = Record<string, true>;

type InboxPreferenceBucket = {
  pinnedMatchIds: IdMap;
  archivedMatchIds: IdMap;
  mutedMatchIds: IdMap;
  deletedMatchIds: IdMap;
  markedUnreadMatchIds: IdMap;
  archivedRequestIds: IdMap;
  deletedRequestIds: IdMap;
};

type ChatInboxPreferencesState = {
  byUserId: Record<string, InboxPreferenceBucket>;
  syncMatchPreferences: (
    userId: string,
    preferences: Pick<InboxPreferenceBucket, "pinnedMatchIds" | "archivedMatchIds" | "deletedMatchIds">
  ) => void;
  pinMatch: (userId: string, matchId: string) => void;
  unpinMatch: (userId: string, matchId: string) => void;
  archiveMatch: (userId: string, matchId: string) => void;
  unarchiveMatch: (userId: string, matchId: string) => void;
  muteMatch: (userId: string, matchId: string) => void;
  unmuteMatch: (userId: string, matchId: string) => void;
  markMatchUnread: (userId: string, matchId: string) => void;
  markMatchRead: (userId: string, matchId: string) => void;
  deleteMatch: (userId: string, matchId: string) => void;
  archiveRequest: (userId: string, requestId: string) => void;
  unarchiveRequest: (userId: string, requestId: string) => void;
  deleteRequest: (userId: string, requestId: string) => void;
  clearUserInboxPreferences: (userId: string) => void;
};

const EMPTY_IDS: IdMap = Object.freeze({});

const createBucket = (): InboxPreferenceBucket => ({
  pinnedMatchIds: {},
  archivedMatchIds: {},
  mutedMatchIds: {},
  deletedMatchIds: {},
  markedUnreadMatchIds: {},
  archivedRequestIds: {},
  deletedRequestIds: {},
});

const ensureBucket = (
  byUserId: Record<string, InboxPreferenceBucket>,
  userId: string
) => byUserId[userId] || createBucket();

const addId = (map: IdMap, id: string): IdMap => ({
  ...map,
  [String(id)]: true,
});

const removeId = (map: IdMap, id: string): IdMap => {
  if (!map[String(id)]) {
    return map;
  }

  const next = { ...map };
  delete next[String(id)];
  return next;
};

const updateBucket = (
  byUserId: Record<string, InboxPreferenceBucket>,
  userId: string,
  updater: (bucket: InboxPreferenceBucket) => InboxPreferenceBucket
) => ({
  ...byUserId,
  [userId]: updater(ensureBucket(byUserId, userId)),
});

export const EMPTY_INBOX_PREFERENCES: InboxPreferenceBucket = Object.freeze({
  pinnedMatchIds: EMPTY_IDS,
  archivedMatchIds: EMPTY_IDS,
  mutedMatchIds: EMPTY_IDS,
  deletedMatchIds: EMPTY_IDS,
  markedUnreadMatchIds: EMPTY_IDS,
  archivedRequestIds: EMPTY_IDS,
  deletedRequestIds: EMPTY_IDS,
});

export const useChatInboxPreferencesStore = create<ChatInboxPreferencesState>()(
  persist(
    (set) => ({
      byUserId: {},

      syncMatchPreferences: (userId, preferences) =>
        set((state) => ({
          byUserId: {
            ...state.byUserId,
            [userId]: {
              ...ensureBucket(state.byUserId, userId),
              pinnedMatchIds: { ...preferences.pinnedMatchIds },
              archivedMatchIds: { ...preferences.archivedMatchIds },
              deletedMatchIds: { ...preferences.deletedMatchIds },
            },
          },
        })),

      pinMatch: (userId, matchId) =>
        set((state) => ({
          byUserId: updateBucket(state.byUserId, userId, (bucket) => ({
            ...bucket,
            pinnedMatchIds: addId(bucket.pinnedMatchIds, matchId),
          })),
        })),

      unpinMatch: (userId, matchId) =>
        set((state) => ({
          byUserId: updateBucket(state.byUserId, userId, (bucket) => ({
            ...bucket,
            pinnedMatchIds: removeId(bucket.pinnedMatchIds, matchId),
          })),
        })),

      archiveMatch: (userId, matchId) =>
        set((state) => ({
          byUserId: updateBucket(state.byUserId, userId, (bucket) => ({
            ...bucket,
            archivedMatchIds: addId(bucket.archivedMatchIds, matchId),
            deletedMatchIds: removeId(bucket.deletedMatchIds, matchId),
          })),
        })),

      unarchiveMatch: (userId, matchId) =>
        set((state) => ({
          byUserId: updateBucket(state.byUserId, userId, (bucket) => ({
            ...bucket,
            archivedMatchIds: removeId(bucket.archivedMatchIds, matchId),
          })),
        })),

      muteMatch: (userId, matchId) =>
        set((state) => ({
          byUserId: updateBucket(state.byUserId, userId, (bucket) => ({
            ...bucket,
            mutedMatchIds: addId(bucket.mutedMatchIds, matchId),
          })),
        })),

      unmuteMatch: (userId, matchId) =>
        set((state) => ({
          byUserId: updateBucket(state.byUserId, userId, (bucket) => ({
            ...bucket,
            mutedMatchIds: removeId(bucket.mutedMatchIds, matchId),
          })),
        })),

      markMatchUnread: (userId, matchId) =>
        set((state) => ({
          byUserId: updateBucket(state.byUserId, userId, (bucket) => ({
            ...bucket,
            markedUnreadMatchIds: addId(bucket.markedUnreadMatchIds, matchId),
          })),
        })),

      markMatchRead: (userId, matchId) =>
        set((state) => ({
          byUserId: updateBucket(state.byUserId, userId, (bucket) => ({
            ...bucket,
            markedUnreadMatchIds: removeId(bucket.markedUnreadMatchIds, matchId),
          })),
        })),

      deleteMatch: (userId, matchId) =>
        set((state) => ({
          byUserId: updateBucket(state.byUserId, userId, (bucket) => ({
            ...bucket,
            deletedMatchIds: addId(bucket.deletedMatchIds, matchId),
            archivedMatchIds: removeId(bucket.archivedMatchIds, matchId),
            pinnedMatchIds: removeId(bucket.pinnedMatchIds, matchId),
            markedUnreadMatchIds: removeId(bucket.markedUnreadMatchIds, matchId),
          })),
        })),

      archiveRequest: (userId, requestId) =>
        set((state) => ({
          byUserId: updateBucket(state.byUserId, userId, (bucket) => ({
            ...bucket,
            archivedRequestIds: addId(bucket.archivedRequestIds, requestId),
            deletedRequestIds: removeId(bucket.deletedRequestIds, requestId),
          })),
        })),

      unarchiveRequest: (userId, requestId) =>
        set((state) => ({
          byUserId: updateBucket(state.byUserId, userId, (bucket) => ({
            ...bucket,
            archivedRequestIds: removeId(bucket.archivedRequestIds, requestId),
          })),
        })),

      deleteRequest: (userId, requestId) =>
        set((state) => ({
          byUserId: updateBucket(state.byUserId, userId, (bucket) => ({
            ...bucket,
            deletedRequestIds: addId(bucket.deletedRequestIds, requestId),
            archivedRequestIds: removeId(bucket.archivedRequestIds, requestId),
          })),
        })),

      clearUserInboxPreferences: (userId) =>
        set((state) => {
          if (!state.byUserId[userId]) {
            return state;
          }

          const next = { ...state.byUserId };
          delete next[userId];
          return { byUserId: next };
        }),
    }),
    {
      name: "campusmatch-chat-inbox-preferences",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        byUserId: state.byUserId,
      }),
    }
  )
);
