/**
 * Notification components for displaying notifications in UI
 * Inspired by WhatsApp, Instagram, and LinkedIn designs
 */

import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image,
  Animated,
} from 'react-native';
import { Notification } from '@/src/notifications/use-notifications';
import { useThemeColor } from '@/hooks/use-theme-color';

function formatRelativeTime(value: string) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return 'just now';

  const elapsedMs = Date.now() - timestamp;
  const elapsedMinutes = Math.max(1, Math.round(elapsedMs / 60000));
  if (elapsedMinutes < 60) {
    return `${elapsedMinutes}m ago`;
  }

  const elapsedHours = Math.round(elapsedMinutes / 60);
  if (elapsedHours < 24) {
    return `${elapsedHours}h ago`;
  }

  const elapsedDays = Math.round(elapsedHours / 24);
  return `${elapsedDays}d ago`;
}

interface NotificationItemProps {
  notification: Notification;
  onPress?: () => void;
  onDelete?: () => void;
  onMarkRead?: () => void;
}

export const NotificationItem: React.FC<NotificationItemProps> = ({
  notification,
  onPress,
  onDelete,
  onMarkRead,
}) => {
  const textColor = useThemeColor({}, 'text');
  const backgroundColor = useThemeColor({}, 'background');
  const accentColor = useThemeColor({}, 'tint');

  const fadeAnim = React.useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    }).start();
  }, [fadeAnim]);

  const getNotificationTitle = () => {
    const actorName = notification.actor_name || 'Someone';
    
    switch (notification.notification_type) {
      case 'message':
        return `${actorName} sent you a message`;
      case 'message_request':
        return `${actorName} sent you a message request`;
      case 'new_match':
        return `You matched with ${actorName}!`;
      case 'profile_like':
      case 'liked_you':
        return `${actorName} liked your profile`;
      case 'post_like':
        return `${actorName} liked your post`;
      case 'post_comment':
        return `${actorName} commented on your post`;
      case 'comment_like':
        return `${actorName} liked your comment`;
      case 'story_liked':
        return `${actorName} liked your story`;
      case 'story_replied':
        return `${actorName} replied to your story`;
      case 'started_following':
        return `${actorName} started following you`;
      case 'message_reaction':
        return `${actorName} reacted to your message`;
      default:
        return notification.metadata?.title || 'New notification';
    }
  };

  const getNotificationPreview = () => {
    const metadata = notification.metadata || {};
    if (metadata.preview) return metadata.preview;
    if (metadata.message) return metadata.message;
    return 'Tap to view details';
  };

  const getNotificationIcon = () => {
    switch (notification.notification_type) {
      case 'message':
      case 'message_request':
        return '💬';
      case 'new_match':
        return '❤️';
      case 'profile_like':
      case 'liked_you':
        return '👤';
      case 'post_like':
        return '❤️';
      case 'post_comment':
        return '💭';
      case 'story_liked':
      case 'story_replied':
        return '📖';
      case 'started_following':
        return '👥';
      case 'message_reaction':
        return '😊';
      default:
        return '🔔';
    }
  };

  return (
    <Animated.View style={{ opacity: fadeAnim }}>
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={onPress}
        style={[
          styles.container,
          {
            backgroundColor: notification.is_read
              ? backgroundColor
              : `${accentColor}15`, // Subtle highlight for unread
            borderLeftColor: notification.is_read ? 'transparent' : accentColor,
          },
        ]}
      >
        {/* Avatar or Icon */}
        <View style={styles.avatarContainer}>
          {notification.actor_avatar ? (
            <Image
              source={{ uri: notification.actor_avatar }}
              style={styles.avatar}
            />
          ) : (
            <View
              style={[
                styles.avatarPlaceholder,
                { backgroundColor: accentColor },
              ]}
            >
              <Text style={styles.avatarIcon}>{getNotificationIcon()}</Text>
            </View>
          )}
          {!notification.is_read && (
            <View style={[styles.unreadDot, { backgroundColor: accentColor }]} />
          )}
        </View>

        {/* Content */}
        <View style={styles.content}>
          <Text
            style={[
              styles.title,
              {
                color: textColor,
                fontWeight: notification.is_read ? '400' : '600',
              },
            ]}
            numberOfLines={1}
          >
            {getNotificationTitle()}
          </Text>
          <Text
            style={[
              styles.preview,
              {
                color: textColor,
                opacity: notification.is_read ? 0.6 : 0.8,
              },
            ]}
            numberOfLines={1}
          >
            {getNotificationPreview()}
          </Text>
          <Text
            style={[
              styles.timestamp,
              {
                color: textColor,
                opacity: 0.5,
              },
            ]}
          >
            {formatRelativeTime(notification.created_at)}
          </Text>
        </View>

        {/* Actions (revealed on swipe or long press) */}
        <TouchableOpacity
          onPress={onMarkRead}
          style={styles.actionButton}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          {notification.is_read ? (
            <Text style={styles.actionIcon}>✓</Text>
          ) : (
            <Text style={styles.actionIcon}>✓✓</Text>
          )}
        </TouchableOpacity>
      </TouchableOpacity>
    </Animated.View>
  );
};

interface NotificationBadgeProps {
  count: number;
  style?: any;
}

export const NotificationBadge: React.FC<NotificationBadgeProps> = ({
  count,
  style,
}) => {
  const accentColor = useThemeColor({}, 'tint');

  if (count === 0) return null;

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: accentColor,
        },
        style,
      ]}
    >
      <Text style={styles.badgeText}>{count > 99 ? '99+' : count}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 8,
    borderLeftWidth: 3,
    gap: 12,
  },
  avatarContainer: {
    position: 'relative',
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  avatarPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarIcon: {
    fontSize: 24,
  },
  unreadDot: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    bottom: 0,
    right: 0,
    borderWidth: 2,
    borderColor: 'white',
  },
  content: {
    flex: 1,
  },
  title: {
    fontSize: 14,
    marginBottom: 4,
  },
  preview: {
    fontSize: 12,
    marginBottom: 4,
  },
  timestamp: {
    fontSize: 11,
  },
  actionButton: {
    padding: 8,
  },
  actionIcon: {
    fontSize: 16,
    opacity: 0.5,
  },
  badge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  badgeText: {
    color: 'white',
    fontSize: 12,
    fontWeight: '600',
  },
});
