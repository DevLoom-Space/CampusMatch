"""Unified notification delivery service (in-app, push, email)."""

from __future__ import annotations

import logging
from typing import Any

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db import transaction

from accounts.services.expo_push import send_expo_push
from .email_service import (
    send_notification_email,
    send_password_reset_email,
    send_verification_email,
)

logger = logging.getLogger(__name__)


DEFAULT_EVENT_CHANNELS: dict[str, list[str]] = {
    "message": ["in_app", "push"],
    "new_match": ["in_app", "push", "email"],
    "account_verification": ["email"],
    "password_reset": ["email"],
}


def _build_channels(
    notification_type: str,
    delivery_channels: list[str] | tuple[str, ...] | None,
) -> list[str]:
    from accounts.models import Notification

    if delivery_channels is None:
        channels = DEFAULT_EVENT_CHANNELS.get(
            notification_type, [Notification.CHANNEL_IN_APP]
        )
    else:
        channels = list(delivery_channels)

    normalized: list[str] = []
    for channel in channels:
        value = str(channel or "").strip().lower()
        if (
            value
            and value in Notification.DELIVERY_CHANNELS
            and value not in normalized
        ):
            normalized.append(value)

    if not normalized and notification_type not in (
        "account_verification",
        "password_reset",
    ):
        normalized = [Notification.CHANNEL_IN_APP]

    return normalized


def _resolve_delivery_key(
    notification_type: str,
    context: dict[str, Any],
    delivery_key: str | None,
) -> str:
    if delivery_key:
        return str(delivery_key).strip()

    message_id = str(context.get("message_id") or "").strip()
    if notification_type == "message" and message_id:
        return f"message:{message_id}"

    match_id = str(context.get("match_id") or "").strip()
    actor_id = str(context.get("actor_id") or "").strip()
    if notification_type == "new_match" and match_id and actor_id:
        return f"match:{match_id}:{actor_id}"

    return ""


def _safe_error_text(exc: Exception, max_len: int = 250) -> str:
    text = str(exc or "").strip()
    return text[:max_len]


def _broadcast_notification_to_user(notification):
    try:
        channel_layer = get_channel_layer()
        if not channel_layer:
            return

        user_group_name = f"notifications_{notification.recipient_id}"
        notification_data = _serialize_notification_for_ws(notification)

        async_to_sync(channel_layer.group_send)(
            user_group_name,
            {
                "type": "notification_message",
                "notification": notification_data,
            },
        )
    except Exception as exc:
        logger.warning(
            "Failed to broadcast notification via WebSocket notification_id=%s error=%s",
            getattr(notification, "id", None),
            exc,
        )


def _broadcast_notification_read_status(notification):
    try:
        channel_layer = get_channel_layer()
        if not channel_layer:
            return

        user_group_name = f"notifications_{notification.recipient_id}"
        async_to_sync(channel_layer.group_send)(
            user_group_name,
            {
                "type": "notification_read",
                "notification_id": str(notification.id),
                "is_read": True,
            },
        )
    except Exception as exc:
        logger.warning(
            "Failed to broadcast read status notification_id=%s error=%s",
            getattr(notification, "id", None),
            exc,
        )


def _notification_group_name(recipient_id) -> str:
    return f"notifications_{recipient_id}"


def _broadcast_to_notification_group(recipient_id, event: dict):
    try:
        channel_layer = get_channel_layer()
        if not channel_layer:
            return

        async_to_sync(channel_layer.group_send)(
            _notification_group_name(recipient_id),
            event,
        )
    except Exception as exc:
        logger.warning(
            "Failed to broadcast notification event recipient_id=%s type=%s error=%s",
            recipient_id,
            event.get("type"),
            exc,
        )


def _get_unread_count_for_recipient_id(recipient_id) -> int:
    from accounts.models import Notification

    return Notification.objects.filter(
        recipient_id=recipient_id,
        is_read=False,
    ).count()


def broadcast_notification_unread_count(recipient_or_id):
    recipient_id = getattr(recipient_or_id, "id", recipient_or_id)
    _broadcast_to_notification_group(
        recipient_id,
        {
            "type": "unread_count_update",
            "unread_count": _get_unread_count_for_recipient_id(recipient_id),
        },
    )


def broadcast_notifications_marked_read(recipient_or_id, notification_ids: list[str]):
    recipient_id = getattr(recipient_or_id, "id", recipient_or_id)
    if not notification_ids:
        return

    _broadcast_to_notification_group(
        recipient_id,
        {
            "type": "notifications_marked_read",
            "notification_ids": [str(notification_id) for notification_id in notification_ids],
        },
    )
    broadcast_notification_unread_count(recipient_id)


def broadcast_notification_deleted(recipient_or_id, notification_id: str):
    recipient_id = getattr(recipient_or_id, "id", recipient_or_id)
    _broadcast_to_notification_group(
        recipient_id,
        {
            "type": "notification_deleted",
            "notification_id": str(notification_id),
        },
    )
    broadcast_notification_unread_count(recipient_id)


def broadcast_notifications_cleared(recipient_or_id):
    recipient_id = getattr(recipient_or_id, "id", recipient_or_id)
    _broadcast_to_notification_group(
        recipient_id,
        {
            "type": "notifications_cleared",
        },
    )
    _broadcast_to_notification_group(
        recipient_id,
        {
            "type": "unread_count_update",
            "unread_count": 0,
        },
    )


def _serialize_notification_for_ws(notification):
    from accounts.serializers import NotificationSerializer

    return NotificationSerializer(notification).data


def _get_actor_display_name(actor) -> str:
    profile = getattr(actor, "profile", None)
    full_name = str(getattr(profile, "full_name", "") or "").strip()
    if full_name:
        return full_name

    username = str(getattr(actor, "username", "") or "").strip()
    if username:
        return username

    email = str(getattr(actor, "email", "") or "").strip()
    if email:
        return email.split("@", 1)[0]
    return "Someone"


def _send_push_for_event(recipient, notification_type: str, context: dict[str, Any]):
    from accounts.models import ExpoPushDevice

    if not getattr(recipient, "notifications_enabled", False):
        return {
            "ok": False,
            "attempts": 0,
            "error": "push_disabled_or_missing_token",
        }

    tokens = list(
        ExpoPushDevice.objects.filter(user=recipient, is_active=True).values_list(
            "token", flat=True
        )
    )
    legacy_token = str(getattr(recipient, "expo_push_token", "") or "").strip()
    if legacy_token and legacy_token not in tokens:
        tokens.append(legacy_token)
    if not tokens:
        return {
            "ok": False,
            "attempts": 0,
            "error": "push_disabled_or_missing_token",
        }

    title = "CampusMatch"
    body = "You have a new notification"
    data: dict[str, Any] = {
        "type": notification_type,
    }

    if notification_type == "message":
        title = "New message"
        body = "You received a new message."
        match_id = str(context.get("match_id") or "").strip()
        if match_id:
            data["match_id"] = match_id
        story_id = str(context.get("story_id") or "").strip()
        if story_id:
            data["story_id"] = story_id

    elif notification_type == "new_match":
        actor_name = str(context.get("actor_name") or "Someone").strip() or "Someone"
        title = "It is a match!"
        body = f"You matched with {actor_name}. Start chatting now!"
        match_id = str(context.get("match_id") or "").strip()
        if match_id:
            data["match_id"] = match_id
        data["type"] = "new_match"
    else:
        actor_name = str(context.get("actor_name") or "Someone").strip() or "Someone"
        if notification_type == "profile_like":
            title = "New like"
            body = f"{actor_name} liked your profile."
        elif notification_type == "post_like":
            title = "New post like"
            body = f"{actor_name} liked your post."
        elif notification_type == "post_comment":
            title = "New comment"
            body = f"{actor_name} commented on your post."
        elif notification_type == "comment_like":
            title = "New comment like"
            body = f"{actor_name} liked your comment."
        elif notification_type == "story_liked":
            title = "New story like"
            body = f"{actor_name} liked your story."
        elif notification_type == "story_replied":
            title = "New story reply"
            body = f"{actor_name} replied to your story."
        elif notification_type == "started_following":
            title = "New follower"
            body = f"{actor_name} started following you."
        elif notification_type == "message_request":
            title = "New message request"
            body = f"{actor_name} sent you a message request."
        elif notification_type == "message_reaction":
            title = "New reaction"
            body = f"{actor_name} reacted to your message."

        for key in (
            "profile_id",
            "post_id",
            "comment_id",
            "story_id",
            "status_owner_id",
            "liker_user_id",
            "follower_id",
        ):
            value = str(context.get(key) or "").strip()
            if value:
                data[key] = value

    attempts = 0
    successful = 0
    errors: list[str] = []
    for token in tokens:
        result = send_expo_push(
            token=token,
            title=title,
            body=body,
            data=data,
        )
        attempts += 1
        if result.get("ok"):
            successful += 1
            continue
        errors.append(str(result.get("error") or "push_failed"))
        if result.get("invalid_token"):
            ExpoPushDevice.objects.filter(token=token).update(is_active=False)
            if legacy_token == token:
                recipient.expo_push_token = ""
                recipient.save(update_fields=["expo_push_token"])

    return {
        "ok": successful > 0,
        "attempts": attempts,
        "error": "" if successful else (errors[-1] if errors else "push_failed"),
    }


def _deliver_push_for_notification(
    notification_id,
    recipient_id,
    notification_type: str,
    context: dict[str, Any],
):
    from django.contrib.auth import get_user_model
    from accounts.models import Notification

    recipient = get_user_model().objects.filter(id=recipient_id).first()
    if recipient is None:
        return

    try:
        push_result = _send_push_for_event(recipient, notification_type, context)
    except Exception as exc:
        logger.exception(
            "Push delivery failed notification_id=%s recipient_id=%s",
            notification_id,
            recipient_id,
        )
        push_result = {
            "ok": False,
            "attempts": 0,
            "error": _safe_error_text(exc) or "push_failed",
        }
    notification = Notification.objects.filter(id=notification_id).first()
    if notification is None:
        return

    notification.is_sent_push = bool(push_result.get("ok"))
    notification.push_attempts = int(push_result.get("attempts") or 0)
    notification.last_push_error = str(push_result.get("error") or "")
    notification.save(
        update_fields=["is_sent_push", "push_attempts", "last_push_error"]
    )


def _send_email_for_event(
    recipient,
    notification_type: str,
    context: dict[str, Any],
    actor=None,
):
    attempts = 0
    last_error = ""

    for _ in range(2):
        attempts += 1
        try:
            if notification_type == "new_match":
                actor_name = (
                    str(context.get("actor_name") or "Someone").strip() or "Someone"
                )
                send_notification_email(
                    recipient,
                    subject="You have a new CampusMatch match",
                    heading="New match",
                    message=f"You matched with {actor_name}. Open CampusMatch to start chatting.",
                )
                return {"ok": True, "attempts": attempts, "error": ""}

            if notification_type == "account_verification":
                code = str(context.get("code") or "").strip()
                recipient_email = (
                    str(context.get("recipient_email") or "").strip() or None
                )
                logger.info(
                    "Sending account_verification email to recipient_id=%s email=%s code_length=%s",
                    recipient.id,
                    recipient_email,
                    len(code) if code else 0,
                )
                send_verification_email(
                    recipient,
                    code,
                    recipient_email=recipient_email,
                    expiry_minutes=int(context.get("expiry_minutes") or 10),
                )
                logger.info(
                    "Successfully sent account_verification email to recipient_id=%s email=%s",
                    recipient.id,
                    recipient_email,
                )
                return {"ok": True, "attempts": attempts, "error": ""}

            if notification_type == "password_reset":
                code = str(context.get("code") or "").strip()
                recipient_email = (
                    str(context.get("recipient_email") or "").strip() or None
                )
                send_password_reset_email(
                    recipient,
                    code,
                    recipient_email=recipient_email,
                    expiry_minutes=int(context.get("expiry_minutes") or 10),
                )
                return {"ok": True, "attempts": attempts, "error": ""}

            return {
                "ok": False,
                "attempts": attempts,
                "error": "unsupported_email_notification_type",
            }
        except Exception as exc:
            last_error = _safe_error_text(exc)

    return {
        "ok": False,
        "attempts": attempts,
        "error": last_error or "email_failed",
    }


def send_notification(
    *,
    recipient,
    notification_type: str,
    context: dict[str, Any] | None = None,
    actor=None,
    delivery_channels: list[str] | tuple[str, ...] | None = None,
    delivery_key: str | None = None,
):
    """
    Unified sender for in-app, push, and email notifications.

    Returns:
        dict with notification (or None), channels, and delivery results.
    """
    from accounts.models import Notification

    context = dict(context or {})
    if actor is not None and str(getattr(actor, "id", "")) == str(
        getattr(recipient, "id", "")
    ):
        return {
            "notification": None,
            "channels": [],
            "push": {"ok": False, "attempts": 0, "error": "self_notification_skipped"},
            "email": {"ok": False, "attempts": 0, "error": "self_notification_skipped"},
        }
    if actor is not None:
        context.setdefault("actor_name", _get_actor_display_name(actor))
    channels = _build_channels(notification_type, delivery_channels)
    resolved_delivery_key = _resolve_delivery_key(
        notification_type, context, delivery_key
    )

    should_create_in_app = Notification.CHANNEL_IN_APP in channels
    notification = None
    notification_created = False

    if should_create_in_app:
        with transaction.atomic():
            if resolved_delivery_key:
                notification = (
                    Notification.objects.select_for_update()
                    .filter(recipient=recipient, delivery_key=resolved_delivery_key)
                    .first()
                )

            if notification is None:
                notification = Notification.objects.create(
                    recipient=recipient,
                    actor=actor,
                    notification_type=notification_type,
                    metadata=context,
                    delivery_channels=channels,
                    delivery_key=resolved_delivery_key,
                )
                notification_created = True
                _broadcast_notification_to_user(notification)
            else:
                logger.info(
                    "Skipped duplicate in-app notification recipient=%s type=%s key=%s",
                    recipient.id,
                    notification_type,
                    resolved_delivery_key,
                )

    push_result = {"ok": False, "attempts": 0, "error": "skipped"}
    should_deliver_push = (
        "push" in channels
        and notification is not None
        and (notification_created or not notification.is_sent_push)
    )
    if should_deliver_push:
        transaction.on_commit(
            lambda: _deliver_push_for_notification(
                notification.id,
                recipient.id,
                notification_type,
                context,
            )
        )
        push_result = {"ok": False, "attempts": 0, "error": "queued"}

    email_result = {"ok": False, "attempts": 0, "error": "skipped"}
    if "email" in channels:
        email_result = _send_email_for_event(
            recipient,
            notification_type,
            context,
            actor=actor,
        )

    if notification is not None:
        update_fields: list[str] = []
        if "email" in channels:
            notification.is_sent_email = bool(email_result.get("ok"))
            notification.email_attempts = int(email_result.get("attempts") or 0)
            notification.last_email_error = str(email_result.get("error") or "")
            update_fields.extend(
                ["is_sent_email", "email_attempts", "last_email_error"]
            )

        if update_fields:
            notification.save(update_fields=update_fields)

    logger.info(
        "Unified notification delivery recipient=%s type=%s channels=%s in_app=%s push=%s email_ok=%s",
        recipient.id,
        notification_type,
        channels,
        bool(notification),
        push_result.get("error"),
        bool(email_result.get("ok")),
    )

    return {
        "notification": notification,
        "channels": channels,
        "push": push_result,
        "email": email_result,
    }


def create_notification(
    *,
    recipient,
    actor=None,
    notification_type: str,
    metadata: dict | None = None,
):
    """Create an in-app notification only (legacy-compatible helper)."""
    result = send_notification(
        recipient=recipient,
        actor=actor,
        notification_type=notification_type,
        context=metadata or {},
        delivery_channels=["in_app"],
    )
    return result["notification"]


def mark_notification_read(notification):
    if not notification.is_read:
        notification.is_read = True
        notification.save(update_fields=["is_read"])
        _broadcast_notification_read_status(notification)
        broadcast_notification_unread_count(notification.recipient_id)
    return notification


def mark_notifications_read_for_user(user):
    from accounts.models import Notification

    notification_ids = [
        str(notification_id)
        for notification_id in Notification.objects.filter(
            recipient=user,
            is_read=False,
        ).values_list("id", flat=True)
    ]

    if notification_ids:
        Notification.objects.filter(id__in=notification_ids).update(is_read=True)
        broadcast_notifications_marked_read(user, notification_ids)

    return notification_ids


def get_unread_count(user):
    from accounts.models import Notification

    return Notification.objects.filter(recipient=user, is_read=False).count()


def get_unread_notifications(user, limit: int = 50):
    from accounts.models import Notification

    return (
        Notification.objects.filter(recipient=user)
        .select_related("actor", "actor__profile")
        .order_by("-created_at")[:limit]
    )


def create_message_notification(
    *,
    recipient,
    actor,
    match_id: str,
    message_id: str,
    preview: str,
    story_id: str | None = None,
):
    metadata = {
        "match_id": match_id,
        "message_id": message_id,
        "preview": preview,
    }
    if story_id:
        metadata["story_id"] = story_id

    result = send_notification(
        recipient=recipient,
        actor=actor,
        notification_type="message",
        context=metadata,
        delivery_key=f"message:{message_id}",
    )
    return result["notification"]


def create_like_notification(*, recipient, actor, like_type: str, target_id: str):
    type_map = {
        "profile": "profile_like",
        "post": "post_like",
        "comment": "comment_like",
        "story": "story_liked",
    }

    notification_type = type_map.get(like_type, "profile_like")
    metadata = {f"{like_type}_id": target_id}

    return send_notification(
        recipient=recipient,
        actor=actor,
        notification_type=notification_type,
        context=metadata,
        delivery_channels=["in_app", "push"],
        delivery_key=f"{notification_type}:{target_id}:{actor.id}",
    )


def create_match_notification(*, recipient, actor, match_id: str | None = None):
    metadata = {
        "actor_id": str(actor.id),
        "actor_name": getattr(getattr(actor, "profile", None), "full_name", "")
        or getattr(actor, "username", "Someone"),
    }
    if match_id:
        metadata["match_id"] = str(match_id)

    dedupe_key = ""
    if match_id:
        dedupe_key = f"match:{match_id}:{actor.id}"

    result = send_notification(
        recipient=recipient,
        actor=actor,
        notification_type="new_match",
        context=metadata,
        delivery_key=dedupe_key,
    )
    return result["notification"]


def create_follow_notification(*, recipient, actor):
    result = send_notification(
        recipient=recipient,
        actor=actor,
        notification_type="started_following",
        context={"follower_id": str(actor.id)},
        delivery_channels=["in_app", "push"],
        delivery_key=f"follow:{recipient.id}:{actor.id}",
    )
    return result["notification"]


def create_system_notification(
    *, recipient, title: str, message: str, notification_type: str = "system_alert"
):
    return create_notification(
        recipient=recipient,
        actor=None,
        notification_type=notification_type,
        metadata={
            "title": title,
            "message": message,
        },
    )
