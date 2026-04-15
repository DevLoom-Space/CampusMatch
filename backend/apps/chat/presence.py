from __future__ import annotations

from datetime import timedelta

from django.core.cache import cache
from django.db.models import Q
from django.utils import timezone

from profiles.models import Profile

PRESENCE_TTL_SECONDS = 45
PRESENCE_STALE_AFTER_SECONDS = PRESENCE_TTL_SECONDS + 12
HEARTBEAT_WRITE_INTERVAL_SECONDS = 20
LAST_SEEN_WRITE_INTERVAL_SECONDS = 45


def _presence_key(user_id: str) -> str:
    return f"presence:user:{user_id}"


def _should_write_last_seen(profile: Profile, now) -> bool:
    if profile.last_active_at is None:
        return True

    if profile.chat_is_online:
        return True

    threshold = now - timedelta(seconds=LAST_SEEN_WRITE_INTERVAL_SECONDS)
    return profile.last_active_at < threshold


def _touch_db_presence_heartbeat(user_id: str, *, force: bool = False) -> None:
    now = timezone.now()
    queryset = Profile.objects.filter(user_id=user_id)

    if not force:
        threshold = now - timedelta(seconds=HEARTBEAT_WRITE_INTERVAL_SECONDS)
        queryset = queryset.filter(
            Q(chat_presence_heartbeat_at__isnull=True)
            | Q(chat_presence_heartbeat_at__lt=threshold)
        )

    queryset.update(
        chat_is_online=True,
        chat_presence_heartbeat_at=now,
    )


def set_user_online(user_id: str, *, match_id: str | None = None) -> None:
    payload = {
        "user_id": str(user_id),
        "state": "online",
        "match_id": str(match_id) if match_id else None,
        "updated_at": timezone.now().isoformat(),
    }
    cache.set(_presence_key(str(user_id)), payload, timeout=PRESENCE_TTL_SECONDS)
    _touch_db_presence_heartbeat(str(user_id), force=True)


def refresh_user_presence(user_id: str) -> None:
    payload = cache.get(_presence_key(str(user_id)))
    if not payload:
        payload = {
            "user_id": str(user_id),
            "state": "online",
            "match_id": None,
        }
    payload["updated_at"] = timezone.now().isoformat()
    cache.set(_presence_key(str(user_id)), payload, timeout=PRESENCE_TTL_SECONDS)
    _touch_db_presence_heartbeat(str(user_id))


def clear_user_online(user_id: str) -> None:
    set_user_offline(user_id, update_last_seen=False)


def set_user_offline(user_id: str, *, update_last_seen: bool = True):
    cache.delete(_presence_key(str(user_id)))
    now = timezone.now()
    profile = (
        Profile.objects.filter(user_id=user_id)
        .only("id", "last_active_at", "chat_is_online")
        .first()
    )
    if not profile:
        return None

    if update_last_seen and _should_write_last_seen(profile, now):
        Profile.objects.filter(id=profile.id).update(
            chat_is_online=False,
            last_active_at=now,
        )
        return now

    if profile.chat_is_online:
        Profile.objects.filter(id=profile.id).update(chat_is_online=False)

    return profile.last_active_at


def is_user_online(user_id: str) -> bool:
    now = timezone.now()
    freshness_cutoff = now - timedelta(seconds=PRESENCE_STALE_AFTER_SECONDS)

    is_recent_db_online = Profile.objects.filter(
        user_id=user_id,
        chat_is_online=True,
        chat_presence_heartbeat_at__gte=freshness_cutoff,
    ).exists()

    if is_recent_db_online:
        return True

    Profile.objects.filter(user_id=user_id, chat_is_online=True).update(
        chat_is_online=False
    )
    return False


def mark_last_seen(user_id: str, *, force: bool = False):
    now = timezone.now()
    profile = (
        Profile.objects.filter(user_id=user_id)
        .only("id", "last_active_at", "chat_is_online")
        .first()
    )
    if not profile:
        return now

    if force or _should_write_last_seen(profile, now):
        Profile.objects.filter(id=profile.id).update(
            last_active_at=now,
            chat_is_online=False,
        )
        return now

    if profile.chat_is_online:
        Profile.objects.filter(id=profile.id).update(chat_is_online=False)

    return profile.last_active_at or now
