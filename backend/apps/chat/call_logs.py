from __future__ import annotations

from typing import Any

from django.core.cache import cache
from django.utils import timezone

from accounts.models import Notification
from accounts.services.expo_push import send_expo_push
from profiles.media import get_primary_photo_url

from .models import Message

CALL_STATE_TTL_SECONDS = 60 * 60
CALL_NOTIFICATION_TTL_SECONDS = 30 * 60


def _call_state_cache_key(match_id: str, call_id: str) -> str:
    return f"chat:call_state:{match_id}:{call_id}"


def _call_notification_cache_key(user_id: str, call_id: str) -> str:
    return f"chat:call_notify:{user_id}:{call_id}"


def _parse_duration_ms(payload: dict) -> int | None:
    if not payload:
        return None

    for key in ("duration_ms", "durationMs", "duration_ms", "durationMs"):
        value = payload.get(key)
        if isinstance(value, (int, float)) and value > 0:
            return int(value)

    seconds_value = payload.get("duration_seconds")
    if isinstance(seconds_value, (int, float)) and seconds_value > 0:
        return int(seconds_value * 1000)

    return None


def _resolve_call_status(action: str, connected_at: str | None) -> str | None:
    if action in {"reject", "decline"}:
        return "declined"
    if action == "timeout":
        return "missed"
    if action == "end":
        return "completed" if connected_at else "canceled"
    if action == "fail":
        return "canceled"
    return None


def update_call_state(
    *,
    match_id: str,
    call_id: str,
    actor_id: str,
    call_type: str,
    action: str,
    payload: dict | None = None,
) -> dict:
    key = _call_state_cache_key(match_id, call_id)
    state = cache.get(key) or {}

    if action == "invite":
        state = {
            "caller_id": actor_id,
            "call_type": call_type,
            "started_at": timezone.now().isoformat(),
        }
    else:
        state.setdefault("caller_id", actor_id)
        state.setdefault("call_type", call_type)

    if action == "connected":
        state["connected_at"] = timezone.now().isoformat()

    if payload:
        duration_ms = _parse_duration_ms(payload)
        if duration_ms:
            state["duration_ms"] = duration_ms

    cache.set(key, state, timeout=CALL_STATE_TTL_SECONDS)
    return state


def create_call_log_message(
    *,
    match,
    actor,
    other_user,
    call_type: str,
    call_id: str,
    action: str,
    payload: dict | None = None,
) -> tuple[Message | None, bool]:
    state = update_call_state(
        match_id=str(match.id),
        call_id=str(call_id),
        actor_id=str(actor.id),
        call_type=call_type,
        action=action,
        payload=payload or {},
    )

    status = _resolve_call_status(action, state.get("connected_at"))
    if not status:
        return None, False

    existing = Message.objects.filter(
        match=match, message_type__in=["call", "call_log"], call_id=call_id
    ).first()
    if existing:
        return existing, False

    caller_id = state.get("caller_id") or str(actor.id)
    duration_ms = None
    if status == "completed":
        duration_ms = state.get("duration_ms")
        if duration_ms is None and state.get("connected_at"):
            try:
                connected_at = timezone.datetime.fromisoformat(state["connected_at"])
                duration_ms = int(
                    (timezone.now() - connected_at).total_seconds() * 1000
                )
            except Exception:
                duration_ms = None

    message = Message.objects.create(
        match=match,
        sender_id=caller_id,
        content="",
        message_type="call_log",
        call_id=call_id,
        call_type=call_type,
        call_status=status,
        call_duration_ms=duration_ms,
    )

    if status == "missed":
        recipient = other_user if str(other_user.id) != caller_id else None
        if recipient:
            notify_key = _call_notification_cache_key(str(recipient.id), call_id)
            if not cache.get(notify_key):
                cache.set(notify_key, True, timeout=CALL_NOTIFICATION_TTL_SECONDS)
                Notification.objects.create(
                    recipient=recipient,
                    actor=actor,
                    notification_type="missed_call",
                    metadata={
                        "match_id": str(match.id),
                        "call_id": call_id,
                        "call_type": call_type,
                    },
                )

                if getattr(recipient, "notifications_enabled", False) and getattr(
                    recipient, "expo_push_token", None
                ):
                    caller_profile = getattr(actor, "profile", None)
                    label = "Video" if call_type == "video" else "Voice"
                    send_expo_push(
                        token=recipient.expo_push_token,
                        title=f"Missed {label} call",
                        body=(
                            f"{getattr(caller_profile, 'full_name', None) or 'CampusMatch user'} tried to call"
                        ),
                        data={
                            "type": "missed_call",
                            "match_id": str(match.id),
                            "call_id": call_id,
                            "call_type": call_type,
                            "caller_user_id": str(actor.id),
                            "caller_photo": get_primary_photo_url(caller_profile),
                        },
                    )

    cache.delete(_call_state_cache_key(str(match.id), call_id))
    return message, True
