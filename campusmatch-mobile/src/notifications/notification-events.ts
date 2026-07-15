export type NotificationEventDetail =
  | { type: 'notification'; data: any }
  | { type: 'notification_read'; notification_id: string; is_read: boolean }
  | { type: 'notifications_marked_read'; notification_ids: string[] }
  | { type: 'notification_deleted'; notification_id: string }
  | { type: 'notifications_cleared' }
  | { type: 'unread_count_update'; unread_count: number };

type NotificationEventListener = (event: { detail: NotificationEventDetail }) => void;

const notificationEventListeners = new Set<NotificationEventListener>();

export function emitNotificationEvent(detail: NotificationEventDetail) {
  notificationEventListeners.forEach((listener) => {
    try {
      listener({ detail });
    } catch (error) {
      console.error('[NotificationEvents] Listener error:', error);
    }
  });
}

export function addNotificationEventListener(
  listener: NotificationEventListener
) {
  notificationEventListeners.add(listener);

  return () => {
    notificationEventListeners.delete(listener);
  };
}
