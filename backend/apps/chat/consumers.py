"""
ChatConsumer — real-time WebSocket handler for per-match chat rooms.

Room group name: chat_<match_id>

Events broadcast TO clients:
  {"type": "new_message",  "message":    <serialized Message>}
  {"type": "typing",       "user_id":    str, "is_typing": bool}
  {"type": "reaction",     "message_id": str, "reactions": [...]}
  {"type": "read_receipt", "message_ids": [str, ...]}

Events received FROM clients:
    {"type": "typing",  "is_typing": bool}
    {"type": "call", "action": "invite|accept|decline|end|reject|cancel|ring|busy|missed|timeout|answer|hold|unhold|mute|unmute|ice_candidate|sdp_offer|sdp_answer|hangup", "call_type": "voice|video", "call_id": str}
"""

import json
import logging

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer
from django.contrib.auth.models import AnonymousUser
from django.utils import timezone
from django.contrib.auth import get_user_model
from .permissions import has_call_tools_access
from .call_logs import create_call_log_message
from .serializers import MessageSerializer
from .presence import (
    refresh_user_presence,
    set_user_online,
    set_user_offline,
)
from accounts.privacy import can_view_last_seen

logger = logging.getLogger(__name__)

User = get_user_model()


class ChatConsumer(AsyncWebsocketConsumer):
    # ──────────────────────────────────────────────────────── lifecycle ──────

    async def connect(self):
        self.match_id: str = self.scope["url_route"]["kwargs"]["match_id"]
        self.room_group: str = f"chat_{self.match_id}"
        self.user = self.scope.get("user")

        # Reject unauthenticated or anonymous users
        if (
            not self.user
            or isinstance(self.user, AnonymousUser)
            or not self.user.is_authenticated
        ):
            await self.close(code=4001)
            return

        # Verify the user belongs to this match
        if not await self._user_in_match():
            await self.close(code=4003)
            return

        await self.channel_layer.group_add(self.room_group, self.channel_name)
        await self.accept()
        await self._set_presence_online()
        await self._publish_presence("presence_online")
        pending_delivered = await self._mark_pending_delivered_for_user()
        if pending_delivered:
            await self.channel_layer.group_send(
                self.room_group,
                {
                    "type": "chat.delivery",
                    "message_ids": pending_delivered,
                },
            )
        logger.debug("WS connect: user=%s match=%s", self.user.id, self.match_id)

    async def disconnect(self, close_code):
        last_seen_iso = await self._set_presence_offline()
        await self._publish_presence(
            "presence_offline",
            extra={"last_seen_at": last_seen_iso},
        )
        await self._publish_presence(
            "last_seen_updated",
            extra={"last_seen_at": last_seen_iso},
        )
        await self.channel_layer.group_discard(self.room_group, self.channel_name)
        logger.debug(
            "WS disconnect: user=%s match=%s code=%s",
            getattr(self, "user", "?"),
            self.match_id,
            close_code,
        )

    # ──────────────────────────────────────────────────── inbound messages ───

    async def receive(self, text_data: str):
        try:
            data = json.loads(text_data)
        except json.JSONDecodeError:
            return

        msg_type = data.get("type")

        if msg_type == "typing":
            await self._refresh_presence()
            await self.channel_layer.group_send(
                self.room_group,
                {
                    "type": "chat.typing",
                    "user_id": str(self.user.id),
                    "is_typing": bool(data.get("is_typing", False)),
                },
            )
            return

        if msg_type == "presence_ping":
            await self._refresh_presence()
            return

        if msg_type == "call":
            action = str(data.get("action", "")).lower()
            call_type = str(data.get("call_type", "")).lower()
            call_id = str(data.get("call_id", "")).strip()
            payload = data.get("payload") or {}

            if action not in {
                "invite",
                "ringing",
                "accept",
                "decline",
                "reject",
                "offer",
                "answer",
                "ice",
                "connected",
                "timeout",
                "fail",
                "end",
            }:
                return
            if call_type not in {"voice", "video"}:
                return
            if not call_id:
                return

            if action in {"invite", "ringing", "accept", "decline", "reject"}:
                if not await self._user_has_active_premium():
                    return
                if not await self._other_user_has_active_premium():
                    return

            await self.channel_layer.group_send(
                self.room_group,
                {
                    "type": "chat.call",
                    "action": action,
                    "call_type": call_type,
                    "call_id": call_id,
                    "user_id": str(self.user.id),
                    "target_user_id": str(data.get("target_user_id", "")),
                    "payload": payload,
                },
            )

            serialized_message = await self._create_call_log_message(
                action=action,
                call_type=call_type,
                call_id=call_id,
                payload=payload,
            )
            if serialized_message:
                await self.channel_layer.group_send(
                    self.room_group,
                    {
                        "type": "chat.message",
                        "message": serialized_message,
                    },
                )

    # ─────────────────────────────────── channel-layer event handlers ────────
    # Method names map Django dot-style "chat.message" → "chat_message"

    async def chat_message(self, event: dict):
        """Deliver a new message to this client."""
        message = event["message"]
        sender_id = str(message.get("sender_id", ""))
        if sender_id and sender_id != str(self.user.id):
            delivered_ids = await self._mark_message_delivered(str(message.get("id")))
            if delivered_ids:
                await self.channel_layer.group_send(
                    self.room_group,
                    {
                        "type": "chat.delivery",
                        "message_ids": delivered_ids,
                    },
                )

        await self.send(
            text_data=json.dumps(
                {
                    "type": "new_message",
                    "message": message,
                }
            )
        )

    async def chat_typing(self, event: dict):
        """Forward typing status — skip the sender so they don't see their own indicator."""
        if str(event["user_id"]) == str(self.user.id):
            return
        await self.send(
            text_data=json.dumps(
                {
                    "type": "typing",
                    "user_id": event["user_id"],
                    "is_typing": event["is_typing"],
                }
            )
        )

    async def chat_reaction(self, event: dict):
        """Deliver updated reactions for a message."""
        await self.send(
            text_data=json.dumps(
                {
                    "type": "reaction",
                    "message_id": event["message_id"],
                    "reactions": event["reactions"],
                }
            )
        )

    async def chat_read(self, event: dict):
        """Deliver read receipts."""
        await self.send(
            text_data=json.dumps(
                {
                    "type": "message_read",
                    "message_ids": event["message_ids"],
                }
            )
        )
        await self.send(
            text_data=json.dumps(
                {
                    "type": "read_receipt",
                    "message_ids": event["message_ids"],
                }
            )
        )

    async def chat_delivery(self, event: dict):
        """Deliver explicit delivered acknowledgements."""
        await self.send(
            text_data=json.dumps(
                {
                    "type": "message_delivered",
                    "message_ids": event["message_ids"],
                }
            )
        )

    async def chat_presence(self, event: dict):
        """Deliver explicit presence events."""
        sender_user_id = str(event.get("user_id") or "")
        last_seen_visible = True
        last_seen_at = event.get("last_seen_at")

        if sender_user_id and sender_user_id != str(self.user.id):
            last_seen_visible = await self._viewer_can_see_last_seen(sender_user_id)
            if not last_seen_visible:
                last_seen_at = None

        await self.send(
            text_data=json.dumps(
                {
                    "type": event.get("event_type", "presence_offline"),
                    "user_id": sender_user_id,
                    "match_id": event.get("match_id"),
                    "last_seen_at": last_seen_at,
                    "last_seen_visible": last_seen_visible,
                    "timestamp": event.get("timestamp"),
                }
            )
        )

    async def chat_call(self, event: dict):
        """Deliver call signaling payloads and WebRTC session data."""
        await self.send(
            text_data=json.dumps(
                {
                    "type": "call",
                    "action": event["action"],
                    "call_type": event["call_type"],
                    "call_id": event["call_id"],
                    "user_id": event["user_id"],
                    "target_user_id": event.get("target_user_id", ""),
                    "payload": event.get("payload") or {},
                }
            )
        )

    async def chat_message_deleted(self, event: dict):
        await self.send(
            text_data=json.dumps(
                {
                    "type": "message_deleted",
                    "message_id": event["message_id"],
                    "deleted_for": event.get("deleted_for", "everyone"),
                }
            )
        )

    # ─────────────────────────────────────────────────────────── helpers ─────

    @database_sync_to_async
    def _user_in_match(self) -> bool:
        from matches.models import Match

        try:
            match = Match.objects.only("user1_id", "user2_id").get(
                id=self.match_id, is_active=True
            )
            return match.user1_id == self.user.id or match.user2_id == self.user.id
        except Match.DoesNotExist:
            return False

    @database_sync_to_async
    def _user_has_active_premium(self) -> bool:
        return has_call_tools_access(self.user)

    @database_sync_to_async
    def _other_user_has_active_premium(self) -> bool:
        from matches.models import Match

        try:
            match = Match.objects.select_related("user1", "user2").get(
                id=self.match_id, is_active=True
            )
        except Match.DoesNotExist:
            return False

        other_user = match.user2 if match.user1_id == self.user.id else match.user1
        return has_call_tools_access(other_user)

    @database_sync_to_async
    def _set_presence_online(self):
        set_user_online(str(self.user.id), match_id=str(self.match_id))

    @database_sync_to_async
    def _refresh_presence(self):
        refresh_user_presence(str(self.user.id))

    @database_sync_to_async
    def _set_presence_offline(self):
        last_seen_at = set_user_offline(str(self.user.id), update_last_seen=True)
        return last_seen_at.isoformat() if last_seen_at else None

    @database_sync_to_async
    def _viewer_can_see_last_seen(self, target_user_id: str) -> bool:
        if not target_user_id:
            return False

        try:
            target_user = User.objects.get(id=target_user_id)
        except User.DoesNotExist:
            return False

        return can_view_last_seen(self.user, target_user)

    async def _publish_presence(self, event_type: str, extra: dict | None = None):
        payload = {
            "type": "chat.presence",
            "event_type": event_type,
            "user_id": str(self.user.id),
            "match_id": str(self.match_id),
            "timestamp": timezone.now().isoformat(),
        }
        if extra:
            payload.update(extra)
        await self.channel_layer.group_send(self.room_group, payload)

    @database_sync_to_async
    def _mark_message_delivered(self, message_id: str) -> list[str]:
        from .models import Message

        if not message_id:
            return []

        updated = (
            Message.objects.filter(
                id=message_id,
                match_id=self.match_id,
                delivered_at__isnull=True,
            )
            .exclude(sender_id=self.user.id)
            .update(delivered_at=timezone.now())
        )
        return [message_id] if updated else []

    @database_sync_to_async
    def _mark_pending_delivered_for_user(self) -> list[str]:
        from .models import Message

        pending = list(
            Message.objects.filter(
                match_id=self.match_id,
                delivered_at__isnull=True,
            )
            .exclude(sender_id=self.user.id)
            .values_list("id", flat=True)
        )
        if not pending:
            return []

        Message.objects.filter(id__in=pending).update(delivered_at=timezone.now())
        return [str(message_id) for message_id in pending]

    @database_sync_to_async
    def _create_call_log_message(
        self,
        *,
        action: str,
        call_type: str,
        call_id: str,
        payload: dict | None = None,
    ):
        from matches.models import Match

        match = Match.objects.select_related("user1", "user2").get(
            id=self.match_id, is_active=True
        )
        other_user = match.user2 if match.user1_id == self.user.id else match.user1
        message, created = create_call_log_message(
            match=match,
            actor=self.user,
            other_user=other_user,
            call_type=call_type,
            call_id=call_id,
            action=action,
            payload=payload or {},
        )
        if message and created:
            return MessageSerializer(message, context={"request": None}).data
        return None
