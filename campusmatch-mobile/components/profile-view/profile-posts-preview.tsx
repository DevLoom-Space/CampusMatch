import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { UserPostsList } from "@/components/profile-view/user-posts-list";
import { useProfilePosts } from "@/src/profile-view/use-profile-posts";

type ProfilePostsPreviewProps = {
  userId: string;
  previewOnly?: boolean;
  title?: string;
  ownerName?: string;
  layout?: "discovery" | "social";
};

type PostsTab = "grid" | "media";

function ProfilePostsPreviewBase({
  userId,
  previewOnly = false,
  title = "Posts",
  ownerName,
  layout = "discovery",
}: ProfilePostsPreviewProps) {
  const posts = useProfilePosts(userId);
  const [activeTab, setActiveTab] = useState<PostsTab>("grid");
  const [tabBarWidth, setTabBarWidth] = useState(0);
  const tabAnim = useRef(new Animated.Value(0)).current;

  const displayedPosts = useMemo(() => {
    if (!previewOnly) return posts.posts;
    return posts.posts.slice(0, 6);
  }, [posts.posts, previewOnly]);

  const countLabel = useMemo(() => {
    const count = displayedPosts.length;
    return count === 1 ? "1 post" : `${count} posts`;
  }, [displayedPosts.length]);

  const emptyDescription = useMemo(() => {
    const firstName = ownerName?.trim().split(/\s+/).filter(Boolean)[0];
    return firstName
      ? `When ${firstName} shares updates, they'll appear here.`
      : "When they share updates, they'll appear here.";
  }, [ownerName]);

  useEffect(() => {
    Animated.timing(tabAnim, {
      toValue: activeTab === "media" ? 1 : 0,
      duration: 180,
      useNativeDriver: false,
    }).start();
  }, [activeTab, tabAnim]);

  const indicatorTranslateX = tabAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, tabBarWidth / 2],
  });

  return (
    <View style={[styles.sectionWrap, layout === "social" && styles.sectionWrapSocial]}>
      <View style={[styles.topRow, layout === "social" && styles.topRowSocial]}>
        <View style={styles.titleBlock}>
          <Text style={styles.titleText}>{title}</Text>
          <Text style={styles.countText}>{countLabel}</Text>
        </View>
      </View>

      <View
        style={[styles.tabBar, layout === "social" && styles.tabBarSocial]}
        onLayout={(event) => {
          const nextWidth = Math.round(event.nativeEvent.layout.width);
          setTabBarWidth((current) => (current === nextWidth ? current : nextWidth));
        }}
      >
        <Pressable
          onPress={() => setActiveTab("grid")}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === "grid" }}
          accessibilityLabel="Posts"
          style={styles.tabButton}
        >
          <MaterialIcons
            name="grid-on"
            size={19}
            color={activeTab === "grid" ? "#6D5DF6" : "#A69AAD"}
          />
        </Pressable>

        <Pressable
          onPress={() => setActiveTab("media")}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === "media" }}
          accessibilityLabel="Media"
          style={styles.tabButton}
        >
          <MaterialIcons
            name="smart-display"
            size={19}
            color={activeTab === "media" ? "#6D5DF6" : "#A69AAD"}
          />
        </Pressable>

        {tabBarWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.tabIndicator,
              {
                width: tabBarWidth / 2,
                transform: [{ translateX: indicatorTranslateX }],
              },
            ]}
          />
        ) : null}
      </View>

      <View style={[styles.contentArea, layout === "social" && styles.contentAreaSocial]}>
        <UserPostsList
          posts={displayedPosts}
          loading={posts.loading}
          loadingMore={previewOnly ? false : posts.loadingMore}
          hasMore={previewOnly ? false : posts.hasMore}
          onLoadMore={previewOnly ? () => {} : posts.loadMore}
          emptyTitle="No posts yet"
          emptyDescription={emptyDescription}
          variant="profile-grid"
        />
      </View>
    </View>
  );
}

export const ProfilePostsPreview = React.memo(ProfilePostsPreviewBase);

const styles = StyleSheet.create({
  sectionWrap: {
    marginTop: 0,
    paddingHorizontal: 0,
    borderTopWidth: 1,
    borderTopColor: "rgba(230,210,245,0.6)",
  },
  sectionWrapSocial: {
    marginTop: 0,
    paddingHorizontal: 0,
    paddingTop: 4,
    paddingBottom: 0,
    borderTopWidth: 0,
  },

  topRow: {
    paddingHorizontal: 12,
    marginBottom: 6,
  },
  topRowSocial: {
    paddingHorizontal: 12,
    marginBottom: 4,
  },

  titleBlock: {
    gap: 4,
  },

  titleText: {
    color: "#3A2847",
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: 0,
  },

  countText: {
    color: "#8F7E9C",
    fontSize: 12,
    fontWeight: "600",
  },

  tabBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    position: "relative",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderTopColor: "rgba(219,201,232,0.7)",
    borderBottomColor: "rgba(219,201,232,0.7)",
    marginBottom: 2,
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  tabBarSocial: {
    borderTopWidth: 0,
    borderLeftWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 1,
    borderRadius: 0,
    borderColor: "rgba(221,203,235,0.72)",
    backgroundColor: "transparent",
    overflow: "visible",
    marginBottom: 1,
  },

  tabButton: {
    flex: 1,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
  },

  tabIndicator: {
    position: "absolute",
    left: 0,
    bottom: -1,
    height: 2,
    borderRadius: 999,
    backgroundColor: "#6D5DF6",
  },

  contentArea: {
    minHeight: 180,
  },
  contentAreaSocial: {
    minHeight: 0,
  },
});
