from __future__ import annotations

from urllib.parse import unquote, urlparse

from django.conf import settings
from django.core.files.storage import default_storage


def get_valid_media_url(value: str | None) -> str | None:
    trimmed = (value or "").strip()
    if not trimmed or trimmed.lower() in {"null", "undefined"}:
        return None

    media_url = (getattr(settings, "MEDIA_URL", "/media/") or "/media/").strip()
    if not media_url.startswith("/"):
        media_url = f"/{media_url}"

    local_media_path = None

    if trimmed.startswith(media_url):
        local_media_path = trimmed[len(media_url) :].lstrip("/")
    else:
        parsed = urlparse(trimmed)
        if parsed.path.startswith(media_url):
            local_media_path = parsed.path[len(media_url) :].lstrip("/")

    if local_media_path:
        try:
            if not default_storage.exists(unquote(local_media_path)):
                return None
        except Exception:
            return None

    return trimmed


def get_primary_photo_url(profile) -> str | None:
    if not profile:
        return None

    primary = profile.photos.filter(is_primary=True).first()
    candidates = []

    if primary:
        candidates.append(primary.image_url)

    for photo in profile.photos.all():
        if primary and photo.id == primary.id:
            continue
        candidates.append(photo.image_url)

    candidates.append(getattr(profile, "avatar_image_url", None))

    for candidate in candidates:
        valid_url = get_valid_media_url(candidate)
        if valid_url:
            return valid_url

    return None
