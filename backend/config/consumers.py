"""WebSocket consumers for real-time notifications."""

import json
import logging
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from channels.db import database_sync_to_async
from django.contrib.auth import get_user_model

logger = logging.getLogger(__name__)
User = get_user_model()


class NotificationConsumer(AsyncJsonWebsocketConsumer):
    """
    WebSocket consumer for real-time notifications.
    Handles connection, disconnection, and message broadcasting.
    """

    user_group_name: str | None = None

    async def connect(self):
        """Called when WebSocket connects."""
        user = self.scope["user"]
        selected_subprotocol = self.scope.get("selected_subprotocol")

        if not user.is_authenticated:
            logger.warning(f"Anonymous WebSocket connection attempt rejected.")
            await self.close()
            return

        # Add user to notifications group
        self.user_group_name = f"notifications_{user.id}"
        await self.channel_layer.group_add(
            self.user_group_name,
            self.channel_name,
        )
        await self.accept(subprotocol=selected_subprotocol)

        logger.debug(f"User {user.id} connected to notifications")

    async def disconnect(self, close_code):
        """Called when WebSocket disconnects."""
        user = self.scope.get("user")
        if self.user_group_name:
            await self.channel_layer.group_discard(
                self.user_group_name,
                self.channel_name,
            )

        if user and getattr(user, "is_authenticated", False):
            logger.debug(f"User {user.id} disconnected from notifications")

    async def notification_message(self, event):
        """
        Handle notification_message events (new notifications).
        Broadcast notification to WebSocket.
        """
        notification = event.get("notification")
        if notification:
            await self.send_json(
                {
                    "type": "notification",
                    "data": notification,
                }
            )

    async def notification_read(self, event):
        """
        Handle notification_read events (read status updates).
        Broadcast read status to WebSocket.
        """
        await self.send_json(
            {
                "type": "notification_read",
                "notification_id": event.get("notification_id"),
                "is_read": event.get("is_read", True),
            }
        )

    async def notifications_marked_read(self, event):
        """
        Handle bulk read updates.
        """
        await self.send_json(
            {
                "type": "notifications_marked_read",
                "notification_ids": event.get("notification_ids", []),
            }
        )

    async def notification_deleted(self, event):
        """
        Handle notification deletion updates.
        """
        await self.send_json(
            {
                "type": "notification_deleted",
                "notification_id": event.get("notification_id"),
            }
        )

    async def notifications_cleared(self, event):
        """
        Handle clear-all updates.
        """
        await self.send_json(
            {
                "type": "notifications_cleared",
            }
        )

    async def unread_count_update(self, event):
        """
        Handle unread_count_update events.
        Broadcast unread count changes to WebSocket.
        """
        await self.send_json(
            {
                "type": "unread_count_update",
                "unread_count": event.get("unread_count", 0),
            }
        )

    async def receive_json(self, content):
        """
        Handle incoming JSON messages from client.
        Currently used for heartbeat/ping to keep connection alive.
        """
        message_type = content.get("type")

        if message_type == "ping":
            await self.send_json({"type": "pong"})
        elif message_type == "mark_read":
            # Handle mark as read request from client
            notification_id = content.get("notification_id")
            if notification_id:
                await self._handle_mark_read(notification_id)

    @database_sync_to_async
    def _handle_mark_read(self, notification_id):
        """Mark notification as read (run in sync context)."""
        from accounts.models import Notification
        from services import mark_notification_read

        try:
            notification = Notification.objects.get(
                id=notification_id,
                recipient=self.scope["user"],
            )
            mark_notification_read(notification)
        except Notification.DoesNotExist:
            logger.warning(
                f"Notification {notification_id} not found for user {self.scope['user'].id}"
            )
