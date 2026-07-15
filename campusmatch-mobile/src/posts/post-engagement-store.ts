import { create } from "zustand";
import { type Post, type PostReactionCount, type PostReactionType } from "@/src/api/posts";

type PostEngagement = {
  likes_count: number;
  is_liked: boolean;
  my_reaction?: PostReactionType | null;
  reaction_counts?: PostReactionCount[];
};

type PostEngagementStore = {
  engagementByPostId: Record<string, PostEngagement>;
  busyByPostId: Record<string, boolean>;
  setPostEngagement: (postId: string, engagement: PostEngagement) => void;
  setPostLikeBusy: (postId: string, busy: boolean) => void;
};

export function mergePostWithEngagement(post: Post, engagement?: PostEngagement): Post {
  if (!engagement) {
    return post;
  }

  return {
    ...post,
    likes_count: engagement.likes_count,
    is_liked: engagement.is_liked,
    my_reaction: engagement.my_reaction,
    reaction_counts: engagement.reaction_counts,
  };
}

export const usePostEngagementStore = create<PostEngagementStore>((set) => ({
  engagementByPostId: {},
  busyByPostId: {},

  setPostEngagement: (postId, engagement) => {
    if (!postId) return;
    set((current) => ({
      engagementByPostId: {
        ...current.engagementByPostId,
        [postId]: engagement,
      },
    }));
  },

  setPostLikeBusy: (postId, busy) => {
    if (!postId) return;
    set((current) => ({
      busyByPostId: {
        ...current.busyByPostId,
        [postId]: busy,
      },
    }));
  },
}));
