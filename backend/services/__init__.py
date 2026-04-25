"""Shared backend services."""

from .email_service import (
    send_notification_email,
    send_password_reset_email,
    send_templated_email,
    send_verification_email,
    send_welcome_email,
)
from .notification_service import (
    send_notification,
    create_notification,
    mark_notification_read,
    get_unread_count,
    get_unread_notifications,
    create_message_notification,
    create_like_notification,
    create_match_notification,
    create_follow_notification,
    create_system_notification,
)

__all__ = [
    # Email services
    "send_templated_email",
    "send_verification_email",
    "send_password_reset_email",
    "send_welcome_email",
    "send_notification_email",
    # Notification services
    "send_notification",
    "create_notification",
    "mark_notification_read",
    "get_unread_count",
    "get_unread_notifications",
    "create_message_notification",
    "create_like_notification",
    "create_match_notification",
    "create_follow_notification",
    "create_system_notification",
]
