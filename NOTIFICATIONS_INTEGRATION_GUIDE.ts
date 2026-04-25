/**
 * Integration Guide: Adding to Existing App Navigation
 * 
 * This file shows how to integrate the new real-time notification system
 * with your existing app screens and navigation.
 */

// ============================================================================
// 1. ROOT LAYOUT INTEGRATION (app/_layout.tsx)
// ============================================================================

import { NotificationProvider } from '@/src/notifications/notification-context';

export default function RootLayout() {
  return (
    <NotificationProvider>
      {/* Your existing layout content */}
      <Stack>
        {/* Your screens */}
      </Stack>
    </NotificationProvider>
  );
}

// ============================================================================
// 2. HEADER NOTIFICATION BELL (app/(tabs)/chat.tsx or similar)
// ============================================================================

import { NotificationBell } from '@/components/notifications/notification-bell';

export const ChatScreen = () => {
  const navigation = useNavigation();

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={{ flexDirection: 'row', gap: 8, marginRight: 16 }}>
          <NotificationBell size={24} />
          {/* Your other header buttons */}
        </View>
      ),
    });
  }, [navigation]);

  return (
    // Your chat screen content
  );
};

// ============================================================================
// 3. ENHANCING EXISTING NOTIFICATIONS SCREEN
// ============================================================================

// The existing app/notifications.tsx should work with new system.
// To enhance it with WebSocket real-time updates:

import { useNotificationContext } from '@/src/notifications/notification-context';

export const NotificationsScreen = () => {
  const { 
    notifications, 
    unreadCount, 
    isConnected,
    markAsRead, 
    markAllAsRead,
    deleteNotification,
    deleteAllNotifications,
    fetchNotifications,
  } = useNotificationContext();

  // Replace existing notification hooks with context hooks above
  // Everything else remains the same!
};

// ============================================================================
// 4. NOTIFICATION TARGETING (Navigation on tap)
// ============================================================================

// In notification item, add navigation logic:

export const handleNotificationPress = (notification: Notification, navigation: any) => {
  switch (notification.notification_type) {
    case 'message':
    case 'message_request':
      // Navigate to match/chat
      navigation.navigate('ChatDetail', { 
        matchId: notification.metadata?.match_id 
      });
      break;

    case 'new_match':
      // Navigate to matches list or profile
      navigation.navigate('Matches');
      break;

    case 'profile_like':
    case 'liked_you':
      // Navigate to likes/whos-interested screen
      navigation.navigate('ProfileLikes');
      break;

    case 'post_like':
    case 'post_comment':
      // Navigate to specific post
      navigation.navigate('PostDetail', { 
        postId: notification.metadata?.post_id 
      });
      break;

    case 'story_liked':
    case 'story_replied':
      // Navigate to story viewer
      navigation.navigate('Stories', { 
        storyId: notification.metadata?.story_id 
      });
      break;

    case 'started_following':
      // Navigate to user profile
      navigation.navigate('ProfileView', { 
        userId: notification.actor_id 
      });
      break;

    default:
      // Default: show notification details
      console.log('Notification:', notification);
  }
};

// ============================================================================
// 5. API CLIENT INTEGRATION
// ============================================================================

// The notification hooks automatically use your existing API client
// from @/src/api/use-api-client

// If you need custom behavior:

import { useApiClient } from '@/src/api/use-api-client';

const apiClient = useApiClient();

// Custom notification fetch
const customFetch = async () => {
  const response = await apiClient.get('/api/accounts/notifications/?limit=100');
  return response;
};

// ============================================================================
// 6. REAL-TIME UPDATES FOR OTHER SCREENS
// ============================================================================

// Listen for notifications anywhere in your app:

import { useEffect } from 'react';

const useNotificationListener = (callback: (notification: any) => void) => {
  useEffect(() => {
    const handleNotification = (event: any) => {
      callback(event.detail.data);
    };

    window.addEventListener('notification', handleNotification);
    return () => {
      window.removeEventListener('notification', handleNotification);
    };
  }, [callback]);
};

// Usage: Update unread badge when new message arrives
export const ChatScreen = () => {
  useNotificationListener((notification) => {
    if (notification.notification_type === 'message') {
      // Play sound, show toast, etc.
      console.log('New message from:', notification.actor_name);
    }
  });

  return (
    // Your chat screen
  );
};

// ============================================================================
// 7. TESTING NOTIFICATIONS
// ============================================================================

// Create test notifications from Django shell:

/*
python manage.py shell

from django.contrib.auth import get_user_model
from discovery.models import Like
from services import create_notification

User = get_user_model()

user1 = User.objects.first()
user2 = User.objects.filter(pk__ne=user1.id).first()

# Create a like notification
Like.objects.create(from_user=user2, to_user=user1)
# (Signal automatically creates notification)

# Or create manually
from services import create_match_notification
create_match_notification(recipient=user1, actor=user2)

# On mobile: Notification should appear instantly!
*/

// ============================================================================
// 8. STYLING & CUSTOMIZATION
// ============================================================================

// Notification colors match your app theme:
import { useThemeColor } from '@/hooks/use-theme-color';

const backgroundColor = useThemeColor({}, 'background');
const textColor = useThemeColor({}, 'text');
const accentColor = useThemeColor({}, 'tint');

// For custom notification styling, update:
// - components/notifications/notification-item.tsx
// - app/notifications.tsx (if not using shared components)

// ============================================================================
// 9. NOTIFICATION PREFERENCES (FUTURE)
// ============================================================================

// In your settings screen, add notification preferences:

export const NotificationSettingsScreen = () => {
  const [preferences, setPreferences] = useState({
    enable_messages: true,
    enable_likes: true,
    enable_matches: true,
    enable_system: true,
  });

  // You can implement this by storing in User.profile and filtering on backend
  return (
    // Toggle switches for each notification type
  );
};

// ============================================================================
// 10. DEBUG MODE
// ============================================================================

// To debug WebSocket connection, add this to your app:

export const DebugNotifications = () => {
  const { isConnected } = useNotificationContext();
  
  if (!__DEV__) return null; // Only show in development

  return (
    <View style={{ 
      position: 'absolute', 
      bottom: 20, 
      right: 20,
      backgroundColor: isConnected ? 'green' : 'red',
      padding: 8,
      borderRadius: 4,
    }}>
      <Text style={{ color: 'white', fontSize: 12 }}>
        WS: {isConnected ? 'CONNECTED' : 'DISCONNECTED'}
      </Text>
    </View>
  );
};

export default function App() {
  return (
    <>
      <AppContent />
      <DebugNotifications />
    </>
  );
}

// ============================================================================
// INTEGRATION CHECKLIST
// ============================================================================

/*
✅ Backend:
  - [ ] NotificationProvider wraps app
  - [ ] Django Channels configured
  - [ ] Signals registered (AccountsConfig.ready())
  - [ ] API endpoints working
  - [ ] WebSocket consumer running
  - [ ] Daphne ASGI server started

✅ Frontend:
  - [ ] NotificationProvider added to _layout.tsx
  - [ ] NotificationBell added to header
  - [ ] useNotificationContext hook imported where needed
  - [ ] Navigation targets configured in handleNotificationPress
  - [ ] Tested WebSocket connection (check browser DevTools)
  - [ ] Tested on physical device or emulator

✅ Testing:
  - [ ] Create test notifications via Django shell
  - [ ] Verify notifications appear on mobile instantly
  - [ ] Mark as read functionality works
  - [ ] Badge count updates correctly
  - [ ] WebSocket reconnects on disconnect
  - [ ] Works offline and syncs when reconnected

✅ Polish:
  - [ ] Notification sounds (if desired)
  - [ ] Notification colors match theme
  - [ ] Animations feel smooth
  - [ ] Text truncation works correctly
  - [ ] Timestamps are accurate

*/
