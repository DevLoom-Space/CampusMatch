# CampusMatch Real-Time Notification System Implementation Guide

## Overview

This notification system provides a **WhatsApp/Instagram/LinkedIn-like real-time notification experience** for CampusMatch. It features:

- ✅ Real-time WebSocket updates (with fallback HTTP polling)
- ✅ Clean, modern mobile-first UI inspired by major social apps  
- ✅ Automatic notification triggers for messages, likes, matches, and more
- ✅ Unread badge count (animated, auto-updating)
- ✅ Mark as read (individual and all)
- ✅ Delete notifications (individual and all)
- ✅ Grouped notifications by date (Today, Yesterday, This Week, Older)
- ✅ Optimistic updates with graceful fallback
- ✅ Django signals for automatic notification creation
- ✅ Scalable with Redis (or in-memory fallback)

## Architecture

### Backend Stack

```
Django 6.0
├── Service Layer (services/notification_service.py)
│   ├── create_notification()
│   ├── mark_notification_read()
│   ├── get_unread_count()
│   ├── create_[type]_notification() helpers
├── WebSocket Consumer (config/consumers.py)
│   └── NotificationConsumer (real-time broadcasting)
├── Django Signals (apps/accounts/signals.py)
│   ├── on_profile_like
│   ├── on_match_created
│   ├── on_post_like
│   ├── on_post_comment
│   ├── on_story_like
│   ├── on_story_reply
│   └── on_follow
├── API Views (apps/accounts/views.py)
│   ├── ListNotificationsView (paginated)
│   ├── NotificationUnreadCountView
│   ├── MarkNotificationsReadView (batch)
│   ├── MarkSingleNotificationReadView
│   ├── DeleteNotificationView
│   └── ClearAllNotificationsView
└── Notification Model (apps/accounts/models.py)
    ├── recipient (User)
    ├── actor (User)
    ├── notification_type (choices)
    ├── metadata (JSONField)
    ├── is_read (boolean)
    ├── created_at (timestamp)
    └── Indexes for performance
```

### Frontend Stack (React Native/Expo)

```
Mobile App
├── Hooks
│   ├── use-notifications-websocket.ts
│   │   └── Manages WebSocket connection, reconnection, heartbeats
│   ├── use-notifications.ts
│   │   └── API calls, state management, optimistic updates
│   └── notification-context.tsx
│       └── Global notification state provider
├── Components
│   ├── NotificationBell
│   │   └── Header icon with unread badge
│   ├── NotificationItem
│   │   └── Individual notification with avatar, timestamp, actions
│   └── NotificationsScreen
│       └── Full notification list with grouping and filtering
└── Integration
    └── Existing notifications.tsx enhanced with WebSocket
```

## Setup Instructions

### Backend Setup

1. **Ensure Django Channels is installed and configured** (already done in settings.py):

```python
# Already in settings.py
INSTALLED_APPS = [
    'daphne',
    'channels',
    ...
]

ASGI_APPLICATION = 'config.asgi.application'

CHANNEL_LAYERS = {
    'default': {
        'BACKEND': 'channels_redis.core.RedisChannelLayer',  # Production
        'CONFIG': {'hosts': ['redis://...']}
    }
    # Or in-memory fallback:
    # 'BACKEND': 'channels.layers.InMemoryChannelLayer'
}
```

2. **Verify signal handlers are registered**:

The `apps/accounts/apps.py` now includes:
```python
def ready(self):
    import accounts.signals  # Registers all signal handlers
```

3. **Run migrations** (if any model changes needed):
```bash
python manage.py makemigrations
python manage.py migrate
```

4. **Start Daphne ASGI server**:
```bash
daphne -b 0.0.0.0 -p 8000 config.asgi:application
```

Or use the existing run_dev_server.bat (it should use Daphne if configured).

### Frontend Setup

1. **Install NotificationProvider in app root** (update `app/_layout.tsx`):

```typescript
import { NotificationProvider } from '@/src/notifications/notification-context';

export default function RootLayout() {
  return (
    <NotificationProvider>
      {/* Rest of layout */}
    </NotificationProvider>
  );
}
```

2. **Add NotificationBell to header** (update chat.tsx or main nav):

```typescript
import { NotificationBell } from '@/components/notifications/notification-bell';

// In header configuration:
headerRight: () => <NotificationBell />,
```

3. **WebSocket connection automatically starts** when user authenticates (via JWT token)

## Notification Types

### Supported Notification Types

```typescript
type NotificationType = 
  | 'message'              // Direct message
  | 'message_request'      // Message request from non-connected user
  | 'message_reaction'     // Emoji reaction to message
  | 'new_match'            // New match created
  | 'profile_like'         // Profile liked (from discovery)
  | 'liked_you'            // Alternative liked notification
  | 'post_like'            // Post liked
  | 'post_comment'         // Comment on post
  | 'comment_like'         // Comment liked
  | 'profile_visit'        // Profile viewed
  | 'story_liked'          // Story liked
  | 'story_replied'        // Story replied
  | 'started_following'    // User started following
  | 'system_alert'         // System alerts (account updates, etc.)
```

### Metadata Structure

Each notification can include type-specific metadata:

```typescript
{
  'message': {
    match_id: uuid,
    message_id: uuid,
    preview: string,
    story_id?: uuid
  },
  'new_match': {
    actor_id: uuid
  },
  'profile_like': {
    profile_id: uuid
  },
  'post_like': {
    post_id: uuid
  },
  'post_comment': {
    post_id: uuid,
    comment_id: uuid,
    preview: string
  }
}
```

## API Endpoints

### List Notifications
```
GET /api/accounts/notifications/
Response: {
  "results": [...],
  "unread_count": 5
}
```

### Get Unread Count Badge
```
GET /api/accounts/notifications/unread-count/
Response: {
  "unread_count": 5
}
```

### Mark All as Read
```
POST /api/accounts/notifications/mark-read/
```

### Mark Single as Read
```
POST /api/accounts/notifications/{id}/mark-read/
```

### Delete Single Notification
```
DELETE /api/accounts/notifications/{id}/
```

### Delete All Notifications
```
DELETE /api/accounts/notifications/
```

## WebSocket Protocol

### Connection
```
ws://localhost:8000/ws/notifications/?token=JWT_TOKEN
```

### Client → Server Messages

**Heartbeat (keep connection alive)**
```json
{ "type": "ping" }
```

**Mark notification as read**
```json
{ "type": "mark_read", "notification_id": "uuid" }
```

### Server → Client Messages

**New notification**
```json
{
  "type": "notification",
  "data": {
    "id": "uuid",
    "notification_type": "message",
    "actor_name": "John",
    "created_at": "2026-04-15T10:30:00Z",
    ...
  }
}
```

**Notification read status update**
```json
{
  "type": "notification_read",
  "notification_id": "uuid",
  "is_read": true
}
```

**Unread count update**
```json
{
  "type": "unread_count_update",
  "unread_count": 3
}
```

**Pong response**
```json
{ "type": "pong" }
```

## Triggering Notifications

### Automatic Triggers (via Django Signals)

1. **Profile Like** → notification created when `discovery.Like` is created
2. **Match** → notifications created for both users when `matches.Match` created
3. **Post Like** → notification created when `posts.PostLike` created
4. **Post Comment** → notification created when `posts.Comment` created
5. **Comment Like** → notification created when `posts.CommentLike` created
6. **Story Like** → notification created when `stories.StoryLike` created
7. **Story Reply** → notification created when `stories.StoryReply` created
8. **Follow** → notification created when `discovery.Follow` created

### Manual Triggers (in view code)

```python
from services import create_message_notification, create_like_notification, create_system_notification

# Message notification
create_message_notification(
    recipient=user,
    actor=sender,
    match_id=str(match.id),
    message_id=str(message.id),
    preview="Hello!",
    story_id=None
)

# Like notification
create_like_notification(
    recipient=user,
    actor=liker,
    like_type="profile",  # or "post", "comment", "story"
    target_id=str(target_id)
)

# System notification
create_system_notification(
    recipient=user,
    title="Account Updated",
    message="Your profile has been updated"
)
```

## Performance Optimizations

1. **Database Indexes**: Notification model includes indexes on:
   - `(recipient, -created_at)` - for list queries
   - `(recipient, is_read, -created_at)` - for unread queries

2. **Pagination**: Notifications are paginated (50 per page default)

3. **Caching**: Unread count can be cached with cache.get/set

4. **Channel Layers**: 
   - Production: Redis channel layer for scalability
   - Development: In-memory channel layer

5. **WebSocket Heartbeat**: 30-second ping to keep connection alive

6. **Optimistic Updates**: UI updates immediately, reverts on error

## Testing the System

### 1. Backend Signal Testing
```python
# Test profile like notification creation
from django.test import TestCase
from accounts.models import Notification
from discovery.models import Like
from django.contrib.auth import get_user_model

User = get_user_model()

class NotificationSignalTests(TestCase):
    def test_profile_like_creates_notification(self):
        liker = User.objects.create_user(...)
        liked_user = User.objects.create_user(...)
        
        like = Like.objects.create(
            from_user=liker,
            to_user=liked_user
        )
        
        # Signal should have created notification
        assert Notification.objects.filter(
            recipient=liked_user,
            actor=liker,
            notification_type='profile_like'
        ).exists()
```

### 2. WebSocket Testing
```typescript
// Test WebSocket connection
test('WebSocket connects and receives notifications', async () => {
  const { result } = renderHook(() => useNotificationsWebSocket());
  
  await waitFor(() => {
    expect(result.current.isConnected).toBe(true);
  });
  
  // Simulate server sending notification
  // Check if client receives it
});
```

### 3. Integration Testing (Manual)

1. Open app on two devices/emulators
2. User A: Log in
3. User B: Log in and like User A's profile
4. User A: Should see notification instantly (or within few seconds)
5. User A: Tap notification → mark as read
6. Badge count should decrease

## Troubleshooting

### WebSocket not connecting?
- Check JWT token validity (`/api/accounts/me/`)
- Verify WebSocket URL matches backend (localhost vs 10.0.2.2 for Android emulator)
- Check browser console for connection errors
- Ensure Daphne is running, not Django dev server

### Notifications not being created?
- Verify signals are registered (`AccountsConfig.ready()` method)
- Check Django signal is connected: `python manage.py shell` → `from django.db.models.signals import post_save`
- Check logs for signal handler errors

### Unread count not updating?
- Check if `markNotificationRead()` API call is working
- Verify user has permission to mark notification
- Check Redis connection if using Redis channel layer

### Performance issues?
- Add select_related/prefetch_related to notification queries
- Increase page size but keep <100
- Consider archiving old notifications (>30 days)
- Monitor Redis memory if using Redis backend

## Future Enhancements

1. **Grouping**: Combine similar notifications (e.g., "10 people liked your post")
2. **Notification Preferences**: Let users disable certain notification types
3. **Notification Channels**: Android notification channels for better grouping
4. **Delivery Tracking**: Track when notifications are delivered/read
5. **Analytics**: Track which notifications drive engagement
6. **Notification Queue**: Handle high-volume notifications with background jobs
7. **Expiration**: Auto-delete old notifications
8. **Archive**: Allow users to archive instead of delete

## Support & Questions

For issues or questions about the notification system:
1. Check debug logs: `python manage.py runserver --verbosity 2`
2. Check WebSocket console: Browser DevTools → Network → WS
3. Check channel layer health: `python manage.py shell` → test channel send
