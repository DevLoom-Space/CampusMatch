/**
 * Header notification bell icon component with unread badge
 * To be integrated into app header
 */

import React from 'react';
import { TouchableOpacity, View, StyleSheet, Text } from 'react-native';
import { useNotificationContext } from '@/src/notifications/notification-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useThemeColor } from '@/hooks/use-theme-color';
import { useRouter } from 'expo-router';

interface NotificationBellProps {
  size?: number;
  tintColor?: string;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  size = 24,
  tintColor,
}) => {
  const router = useRouter();
  const accentColor = useThemeColor({}, 'tint');
  const { unreadCount, isConnected } = useNotificationContext();
  const color = tintColor || accentColor;

  const handlePress = () => {
    router.push('/notifications');
  };

  return (
    <TouchableOpacity
      onPress={handlePress}
      style={styles.container}
      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
    >
      <View>
        <MaterialIcons name="notifications" size={size} color={color} />
        
        {/* Unread badge */}
        {unreadCount > 0 && (
          <View
            style={[
              styles.badge,
              {
                backgroundColor: '#FF3B30',
              },
            ]}
          >
            <Text style={styles.badgeText}>
              {unreadCount > 9 ? '9+' : unreadCount}
            </Text>
          </View>
        )}

        {/* Connection status indicator (optional, for debugging) */}
        {!isConnected && (
          <View
            style={[
              styles.statusIndicator,
              {
                backgroundColor: '#FF9500',
              },
            ]}
          />
        )}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 8,
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'white',
  },
  badgeText: {
    color: 'white',
    fontSize: 10,
    fontWeight: '700',
  },
  statusIndicator: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 'white',
  },
});
