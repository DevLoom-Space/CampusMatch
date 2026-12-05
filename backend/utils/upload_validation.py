from __future__ import annotations

import mimetypes
import os
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, UnidentifiedImageError
from rest_framework.exceptions import ValidationError


def _bytes_from_mb(env_name: str, default_mb: int) -> int:
    raw_value = os.getenv(env_name, str(default_mb))
    try:
        megabytes = int(raw_value)
    except (TypeError, ValueError):
        megabytes = default_mb
    return megabytes * 1024 * 1024


def _normalized_extension(file_name: str | None) -> str:
    return Path(file_name or "").suffix.lower()


def _normalized_mime_type(value: str | None) -> str:
    return (value or "").split(";", 1)[0].strip().lower()


def _is_known_mime(value: str | None) -> bool:
    normalized = _normalized_mime_type(value)
    return bool(normalized) and normalized != "application/octet-stream"


@dataclass(frozen=True)
class UploadPolicy:
    label: str
    max_size_bytes: int
    allowed_extensions: frozenset[str]
    allowed_mime_types: frozenset[str]
    verify_image: bool = False


PROFILE_IMAGE_POLICY = UploadPolicy(
    label="profile image",
    max_size_bytes=_bytes_from_mb("PROFILE_UPLOAD_MAX_MB", 8),
    allowed_extensions=frozenset({".jpg", ".jpeg", ".png", ".webp", ".gif"}),
    allowed_mime_types=frozenset(
        {
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/gif",
        }
    ),
    verify_image=True,
)

POST_IMAGE_POLICY = UploadPolicy(
    label="post image",
    max_size_bytes=_bytes_from_mb("POST_IMAGE_UPLOAD_MAX_MB", 10),
    allowed_extensions=frozenset({".jpg", ".jpeg", ".png", ".webp", ".gif"}),
    allowed_mime_types=frozenset(
        {
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/gif",
        }
    ),
    verify_image=True,
)

POST_VIDEO_POLICY = UploadPolicy(
    label="post video",
    max_size_bytes=_bytes_from_mb("POST_VIDEO_UPLOAD_MAX_MB", 100),
    allowed_extensions=frozenset({".mp4", ".mov", ".webm"}),
    allowed_mime_types=frozenset(
        {
            "video/mp4",
            "video/quicktime",
            "video/webm",
            "application/octet-stream",
        }
    ),
)

CHAT_IMAGE_POLICY = UploadPolicy(
    label="chat image",
    max_size_bytes=_bytes_from_mb("CHAT_UPLOAD_MAX_MB", 25),
    allowed_extensions=frozenset({".jpg", ".jpeg", ".png", ".webp", ".gif"}),
    allowed_mime_types=frozenset(
        {
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/gif",
        }
    ),
    verify_image=True,
)

CHAT_VIDEO_POLICY = UploadPolicy(
    label="chat video",
    max_size_bytes=_bytes_from_mb("CHAT_UPLOAD_MAX_MB", 25),
    allowed_extensions=frozenset({".mp4", ".mov", ".webm"}),
    allowed_mime_types=frozenset(
        {
            "video/mp4",
            "video/quicktime",
            "video/webm",
            "application/octet-stream",
        }
    ),
)

CHAT_AUDIO_POLICY = UploadPolicy(
    label="chat audio",
    max_size_bytes=_bytes_from_mb("CHAT_UPLOAD_MAX_MB", 25),
    allowed_extensions=frozenset(
        {".mp3", ".m4a", ".aac", ".wav", ".ogg", ".opus", ".amr"}
    ),
    allowed_mime_types=frozenset(
        {
            "audio/mpeg",
            "audio/mp4",
            "audio/aac",
            "audio/wav",
            "audio/ogg",
            "audio/opus",
            "audio/amr",
            "application/octet-stream",
        }
    ),
)

CHAT_DOCUMENT_POLICY = UploadPolicy(
    label="chat attachment",
    max_size_bytes=_bytes_from_mb("CHAT_UPLOAD_MAX_MB", 25),
    allowed_extensions=frozenset(
        {
            ".pdf",
            ".txt",
            ".rtf",
            ".csv",
            ".doc",
            ".docx",
            ".xls",
            ".xlsx",
            ".ppt",
            ".pptx",
        }
    ),
    allowed_mime_types=frozenset(
        {
            "application/pdf",
            "text/plain",
            "text/csv",
            "application/rtf",
            "application/msword",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "application/vnd.ms-excel",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "application/vnd.ms-powerpoint",
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "application/octet-stream",
        }
    ),
)


def _policy_error(label: str, message: str) -> ValidationError:
    return ValidationError({"file": f"{label.capitalize()} {message}"})


def _assert_upload_policy(uploaded_file, policy: UploadPolicy) -> None:
    filename = getattr(uploaded_file, "name", "") or ""
    if not filename.strip():
        raise _policy_error(policy.label, "requires a filename.")

    size = getattr(uploaded_file, "size", None)
    if size is not None:
        try:
            file_size = int(size)
        except (TypeError, ValueError):
            raise _policy_error(policy.label, "has an invalid size.")
        if file_size > policy.max_size_bytes:
            max_mb = policy.max_size_bytes // (1024 * 1024)
            raise _policy_error(policy.label, f"must be {max_mb} MB or smaller.")

    extension = _normalized_extension(filename)
    if extension not in policy.allowed_extensions:
        allowed = ", ".join(
            sorted(ext.lstrip(".") for ext in policy.allowed_extensions)
        )
        raise _policy_error(
            policy.label, f"must use one of these extensions: {allowed}."
        )

    declared_mime = _normalized_mime_type(getattr(uploaded_file, "content_type", None))
    guessed_mime, _ = mimetypes.guess_type(filename)
    guessed_mime = _normalized_mime_type(guessed_mime)

    if (
        declared_mime
        and declared_mime not in policy.allowed_mime_types
        and declared_mime != "application/octet-stream"
    ):
        raise _policy_error(policy.label, "must be uploaded with an allowed MIME type.")

    if (
        guessed_mime
        and guessed_mime not in policy.allowed_mime_types
        and guessed_mime != "application/octet-stream"
    ):
        raise _policy_error(
            policy.label, "file extension is not allowed for the detected MIME type."
        )

    if (
        _is_known_mime(declared_mime)
        and _is_known_mime(guessed_mime)
        and declared_mime != guessed_mime
    ):
        raise _policy_error(
            policy.label, "MIME type does not match the file extension."
        )

    if policy.verify_image:
        try:
            if hasattr(uploaded_file, "seek"):
                uploaded_file.seek(0)
            with Image.open(uploaded_file) as image:
                image.verify()
        except (UnidentifiedImageError, OSError, ValueError) as exc:
            raise _policy_error(policy.label, "must be a valid image file.") from exc
        finally:
            if hasattr(uploaded_file, "seek"):
                uploaded_file.seek(0)


def validate_profile_image_upload(uploaded_file) -> None:
    _assert_upload_policy(uploaded_file, PROFILE_IMAGE_POLICY)

def validate_post_upload(uploaded_file) -> None:
    filename = getattr(uploaded_file, "name", "") or ""
    declared_mime = _normalized_mime_type(getattr(uploaded_file, "content_type", None))
    guessed_mime, _ = mimetypes.guess_type(filename)
    guessed_mime = _normalized_mime_type(guessed_mime)

    if declared_mime.startswith("image/") or guessed_mime.startswith("image/"):
        _assert_upload_policy(uploaded_file, POST_IMAGE_POLICY)
        return

    if declared_mime.startswith("video/") or guessed_mime.startswith("video/"):
        _assert_upload_policy(uploaded_file, POST_VIDEO_POLICY)
        return

    raise _policy_error(
        "post media",
        "only photos and videos are supported for posts.",
    )

def validate_chat_upload(uploaded_file) -> None:
    filename = getattr(uploaded_file, "name", "") or ""
    declared_mime = _normalized_mime_type(getattr(uploaded_file, "content_type", None))
    guessed_mime, _ = mimetypes.guess_type(filename)
    guessed_mime = _normalized_mime_type(guessed_mime)

    if declared_mime.startswith("image/") or guessed_mime.startswith("image/"):
        _assert_upload_policy(uploaded_file, CHAT_IMAGE_POLICY)
        return

    if declared_mime.startswith("video/") or guessed_mime.startswith("video/"):
        _assert_upload_policy(uploaded_file, CHAT_VIDEO_POLICY)
        return

    if declared_mime.startswith("audio/") or guessed_mime.startswith("audio/"):
        _assert_upload_policy(uploaded_file, CHAT_AUDIO_POLICY)
        return

    _assert_upload_policy(uploaded_file, CHAT_DOCUMENT_POLICY)
