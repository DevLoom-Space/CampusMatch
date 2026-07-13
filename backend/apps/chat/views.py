import logging
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from rest_framework import generics, serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.parsers import MultiPartParser, FormParser
from django.conf import settings
from django.db.models import Count, OuterRef, Q, Subquery
from django.shortcuts import get_object_or_404
from django.core.files.storage import default_storage
from django.core.paginator import Paginator
from django.utils.text import get_valid_filename
from django.core.cache import cache
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

from matches.models import Match
from discovery.models import Follow
from payments.utils import has_active_premium
from profiles.media import get_primary_photo_url
from .models import Message
from .models import ChatInboxPreference
from .models import MessageRequest
from .models import MessageReaction
from .permissions import ensure_call_tools_access, ensure_voice_note_access
from .call_logs import create_call_log_message
from .serializers import (
    MessageSerializer,
    SendMessageSerializer,
    ChatUploadSerializer,
    MessageRequestSerializer,
    MessageReactionSerializer,
    SetMessageReactionSerializer,
)
from accounts.services.expo_push import send_expo_push
from services import create_message_notification
from .presence import is_user_online

logger = logging.getLogger(__name__)

IMAGE_EXTENSIONS = {"jpg", "jpeg", "png", "webp"}
VIDEO_EXTENSIONS = {"mp4", "mov", "webm"}


def _resolve_message_type(
    *, explicit_type: str | None, file_name=None, file_url=None, file_content_type=None
):
    normalized_explicit = (explicit_type or "text").strip().lower()
    if normalized_explicit in {"call", "call_log", "audio"}:
        return normalized_explicit

    content_type = (file_content_type or "").strip().lower()
    if content_type.startswith("image/"):
        return "image"
    if content_type.startswith("video/"):
        return "video"

    candidate_name = (file_name or "").strip()
    if not candidate_name and file_url:
        candidate_name = Path(urlparse(str(file_url)).path).name

    ext = Path(candidate_name).suffix.lower().lstrip(".") if candidate_name else ""
    if ext in IMAGE_EXTENSIONS:
        return "image"
    if ext in VIDEO_EXTENSIONS:
        return "video"

    if file_url and normalized_explicit == "text":
        return "file"

    if normalized_explicit in {"image", "video", "file", "text"}:
        return normalized_explicit

    return "file" if file_url else "text"


def _to_absolute_media_url(request, raw_url):
    value = (raw_url or "").strip()
    if not value:
        return None

    if value.startswith("http://") or value.startswith("https://"):
        return value

    if value.startswith("/"):
        return request.build_absolute_uri(value)

    return request.build_absolute_uri(f"/{value.lstrip('/')}")


def _media_storage_name_from_url(raw_url):
    value = (raw_url or "").strip()
    if not value:
        return None

    path = urlparse(value).path if value.startswith("http") else value
    media_prefix = settings.MEDIA_URL or "/media/"

    if not path.startswith(media_prefix):
        return None

    return path[len(media_prefix) :].lstrip("/") or None


def typing_cache_key(match_id, user_id):
    return f"chat:typing:{match_id}:{user_id}"


def _broadcast_chat_event(match_id: str, event: dict):
    channel_layer = get_channel_layer()
    if not channel_layer:
        return
    async_to_sync(channel_layer.group_send)(f"chat_{match_id}", event)


def _mark_match_messages_read(match: Match, user):
    unread_qs = Message.objects.filter(match=match, is_read=False).exclude(
        sender=user
    )
    read_ids = [
        str(message_id) for message_id in unread_qs.values_list("id", flat=True)
    ]
    if not read_ids:
        return [], None

    now = timezone.now()
    unread_qs.update(
        is_read=True,
        read_at=now,
        delivered_at=now,
    )

    # Opening a chat should clear message notifications for that conversation too.
    from accounts.models import Notification
    from services import (
        broadcast_notification_unread_count,
        broadcast_notifications_marked_read,
    )

    notification_ids = [
        str(notification_id)
        for notification_id in Notification.objects.filter(
            recipient=user,
            notification_type="message",
            metadata__match_id=str(match.id),
            is_read=False,
        ).values_list("id", flat=True)
    ]
    notifications = Notification.objects.filter(
        id__in=notification_ids,
    )
    if notification_ids:
        notifications.update(is_read=True)

    timestamp = now.isoformat()
    _broadcast_chat_event(
        str(match.id),
        {
            "type": "chat.read",
            "message_ids": read_ids,
            "read_at": timestamp,
            "delivered_at": timestamp,
        },
    )
    if notification_ids:
        broadcast_notifications_marked_read(user, notification_ids)
    else:
        broadcast_notification_unread_count(user)

    return read_ids, now


def _get_notification_preview(content: str | None, fallback: str) -> str:
    text = (content or "").strip()
    if not text:
        return fallback
    return text[:80]


def _create_notification(
    *, recipient, actor, notification_type: str, metadata: dict | None = None
):
    from services import create_notification as create_in_app_notification

    notification = create_in_app_notification(
        recipient=recipient,
        actor=actor,
        notification_type=notification_type,
        metadata=metadata or {},
    )
    logger.debug(
        "Created in-app notification type=%s recipient=%s actor=%s",
        notification_type,
        recipient.id,
        getattr(actor, "id", None),
    )
    return notification


def _send_chat_message(
    *,
    request,
    match,
    sender,
    recipient,
    content: str,
    message_type: str,
    file_url=None,
    file_name=None,
    file_size=None,
    audio_duration=None,
    reply_to=None,
    story=None,
    file_content_type=None,
):
    normalized_file_url = _to_absolute_media_url(request, file_url)
    resolved_message_type = _resolve_message_type(
        explicit_type=message_type,
        file_name=file_name,
        file_url=normalized_file_url,
        file_content_type=file_content_type,
    )

    message = Message.objects.create(
        match=match,
        sender=sender,
        content=content,
        message_type=resolved_message_type,
        file_url=normalized_file_url,
        file=_media_storage_name_from_url(normalized_file_url),
        file_name=file_name,
        file_size=file_size,
        audio_duration=audio_duration,
        reply_to=reply_to,
        story=story,
    )

    if is_user_online(str(recipient.id)):
        message.delivered_at = timezone.now()
        message.save(update_fields=["delivered_at"])

    preview = _get_notification_preview(
        message.content,
        {
            "image": "Sent you a photo",
            "video": "Sent you a video",
            "audio": "Sent you a voice note",
            "file": "Sent you a file",
        }.get(message.message_type, "Sent you a message"),
    )

    create_message_notification(
        recipient=recipient,
        actor=sender,
        match_id=str(match.id),
        message_id=str(message.id),
        preview=preview,
        story_id=(str(story.id) if story is not None else None),
    )

    serialized_message = MessageSerializer(message, context={"request": request}).data
    _broadcast_chat_event(
        str(match.id),
        {
            "type": "chat.message",
            "message": serialized_message,
        },
    )

    return message


class ChatUploadView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, *args, **kwargs):
        serializer = ChatUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        uploaded_file = serializer.validated_data["file"]
        safe_name = get_valid_filename(uploaded_file.name or "attachment")
        saved_path = default_storage.save(
            f"chat_uploads/{request.user.id}/{safe_name}", uploaded_file
        )
        file_url = request.build_absolute_uri(default_storage.url(saved_path))
        detected_type = _resolve_message_type(
            explicit_type="file",
            file_name=uploaded_file.name,
            file_url=file_url,
            file_content_type=getattr(uploaded_file, "content_type", None),
        )

        return Response(
            {
                "url": file_url,
                "name": uploaded_file.name,
                "size": getattr(uploaded_file, "size", None),
                "content_type": getattr(uploaded_file, "content_type", None),
                "message_type": detected_type,
            },
            status=status.HTTP_201_CREATED,
        )


def user_in_match(user, match: Match) -> bool:
    return match.user1_id == user.id or match.user2_id == user.id


def _has_mutual_follow(user, other_user) -> bool:
    follow_pairs = set(
        Follow.objects.filter(
            Q(follower=user, following=other_user)
            | Q(follower=other_user, following=user)
        ).values_list("follower_id", "following_id")
    )
    return (user.id, other_user.id) in follow_pairs and (
        other_user.id,
        user.id,
    ) in follow_pairs


def _can_send_message(sender, recipient, match) -> tuple[bool, str | None]:
    if has_active_premium(sender):
        return True, None

    # Basic Verified tier: sender can only chat with verified users, and has a 3-message cap per match.
    if sender.is_verified:
        if not recipient.is_verified:
            return (
                False,
                "Basic verified chat is only available when both users are verified.",
            )

        sent_count = Message.objects.filter(match=match, sender=sender).count()
        if sent_count >= 3:
            return False, "Basic verified accounts are limited to 3 messages per match."

        return True, None

    # Basic Non-Verified tier: both users must follow each other.
    if not _has_mutual_follow(sender, recipient):
        return (
            False,
            "Basic non-verified chat requires both users to follow each other.",
        )

    return True, None


def _get_match_between_users(user_a, user_b):
    user_ids = sorted([str(user_a.id), str(user_b.id)])
    return Match.objects.filter(user1_id=user_ids[0], user2_id=user_ids[1]).first()


def _ensure_active_match(user_a, user_b):
    existing_match = _get_match_between_users(user_a, user_b)
    if existing_match:
        if not existing_match.is_active:
            existing_match.is_active = True
            existing_match.save(update_fields=["is_active"])
        return existing_match, False, True

    user_ids = sorted([str(user_a.id), str(user_b.id)])
    match = Match.objects.create(
        user1_id=user_ids[0],
        user2_id=user_ids[1],
        is_active=True,
    )
    return match, True, False


def _get_or_create_inbox_preference(user, match: Match):
    preference, _ = ChatInboxPreference.objects.get_or_create(
        user=user,
        match=match,
        defaults={
            "is_pinned": False,
            "pinned_at": None,
            "is_archived": False,
            "is_deleted": False,
        },
    )
    return preference


def _serialize_inbox_preference(preference: ChatInboxPreference):
    return {
        "match_id": str(preference.match_id),
        "is_pinned": preference.is_pinned,
        "pinned_at": preference.pinned_at,
        "is_archived": preference.is_archived,
        "is_deleted": preference.is_deleted,
    }


def _apply_inbox_action(user, match_ids, action: str):
    matches = list(
        Match.objects.filter(
            id__in=match_ids,
            is_active=True,
        )
    )
    if not matches:
        return []

    preference_by_match_id = {
        str(preference.match_id): preference
        for preference in ChatInboxPreference.objects.filter(
            user=user,
            match_id__in=match_ids,
        )
    }

    updated = []
    now = timezone.now()

    for match in matches:
        preference = preference_by_match_id.get(str(match.id))
        if preference is None:
            preference = ChatInboxPreference(user=user, match=match)

        if action == "pin":
            preference.is_pinned = True
            if not preference.pinned_at:
                preference.pinned_at = now
        elif action == "unpin":
            preference.is_pinned = False
            preference.pinned_at = None
        elif action == "archive":
            preference.is_archived = True
            preference.is_deleted = False
        elif action == "unarchive":
            preference.is_archived = False
        elif action == "delete":
            preference.is_deleted = True
            preference.is_archived = False
            preference.is_pinned = False
            preference.pinned_at = None
        else:
            raise ValueError(f"Unsupported inbox action: {action}")

        preference.save()
        updated.append(preference)

    return updated


def _can_open_direct_chat(sender, recipient, existing_match=None) -> bool:
    if existing_match is None:
        existing_match = _get_match_between_users(sender, recipient)

    if existing_match:
        return True

    return _has_mutual_follow(sender, recipient)


def _build_chat_error_payload(
    detail: str,
    code: str,
    *,
    upgrade_required: bool = False,
    action: str | None = None,
    primary_cta: str | None = None,
    **extra,
):
    payload = {
        "detail": detail,
        "error": detail,
        "code": code,
        "upgrade_required": upgrade_required,
    }
    if action:
        payload["action"] = action
    if primary_cta:
        payload["primary_cta"] = primary_cta
    payload.update(extra)
    return payload


def _map_chat_deny_reason_to_payload(deny_reason: str):
    text = (deny_reason or "").lower()

    if "limited to 3 messages per match" in text:
        return _build_chat_error_payload(
            "You’ve reached your free message limit in this chat. Upgrade to continue messaging.",
            "basic_chat_limit_reached",
            upgrade_required=True,
            primary_cta="Upgrade to Premium",
        )

    if "both users are verified" in text or "verified chat" in text:
        return _build_chat_error_payload(
            deny_reason,
            "both_users_not_verified",
            upgrade_required=True,
            primary_cta="Upgrade to Premium",
        )

    if "follow each other" in text or "mutual follow" in text:
        return _build_chat_error_payload(
            deny_reason,
            "mutual_follow_required",
            upgrade_required=True,
            primary_cta="Upgrade to Premium",
        )

    return _build_chat_error_payload(deny_reason, "chat_unavailable")


def _create_message_request_record(
    *,
    sender,
    recipient,
    content: str,
    message_type: str,
    file_url=None,
    file_name=None,
    file_size=None,
    audio_duration=None,
    story=None,
    file_content_type=None,
):
    resolved_message_type = _resolve_message_type(
        explicit_type=message_type,
        file_name=file_name,
        file_url=file_url,
        file_content_type=file_content_type,
    )

    request_obj = MessageRequest.objects.create(
        sender=sender,
        recipient=recipient,
        content=content,
        message_type=resolved_message_type,
        file_url=file_url,
        file_name=file_name,
        file_size=file_size,
        audio_duration=audio_duration,
        story=story,
    )

    preview = _get_notification_preview(
        request_obj.content,
        {
            "image": "Sent you a photo request",
            "video": "Sent you a video request",
            "audio": "Sent you a voice note request",
            "file": "Sent you a file request",
        }.get(request_obj.message_type, "Sent you a message request"),
    )

    _create_notification(
        recipient=recipient,
        actor=sender,
        notification_type="message_request",
        metadata={
            "request_id": str(request_obj.id),
            "preview": preview,
            **({"story_id": str(story.id)} if story is not None else {}),
        },
    )

    if getattr(recipient, "notifications_enabled", False) and getattr(
        recipient, "expo_push_token", None
    ):
        send_expo_push(
            token=recipient.expo_push_token,
            title="New message request",
            body=preview,
            data={
                "type": "message_request",
                "request_id": str(request_obj.id),
                **({"story_id": str(story.id)} if story is not None else {}),
            },
        )

    return request_obj


def _deliver_message_or_request(
    *,
    request,
    sender,
    recipient,
    content: str,
    message_type: str = "text",
    file_url=None,
    file_name=None,
    file_size=None,
    audio_duration=None,
    reply_to=None,
    story=None,
    file_content_type=None,
):
    existing_match = _get_match_between_users(sender, recipient)

    if _can_open_direct_chat(sender, recipient, existing_match=existing_match):
        match, created, reused = _ensure_active_match(sender, recipient)
        allowed, deny_reason = _can_send_message(sender, recipient, match)
        if not allowed:
            return {
                "ok": False,
                "status_code": status.HTTP_403_FORBIDDEN,
                "error": _map_chat_deny_reason_to_payload(
                    deny_reason or "Chat unavailable."
                ),
            }

        message = _send_chat_message(
            request=request,
            match=match,
            sender=sender,
            recipient=recipient,
            content=content,
            message_type=message_type,
            file_url=file_url,
            file_name=file_name,
            file_size=file_size,
            audio_duration=audio_duration,
            reply_to=reply_to,
            story=story,
            file_content_type=file_content_type,
        )
        return {
            "ok": True,
            "flow": "direct_chat",
            "match": match,
            "message": message,
            "created": created,
            "reused": reused,
        }

    if has_active_premium(sender):
        incoming_pending = (
            MessageRequest.objects.filter(
                sender=recipient,
                recipient=sender,
                status=MessageRequest.STATUS_PENDING,
            )
            .order_by("-created_at")
            .first()
        )
        if incoming_pending:
            return {
                "ok": False,
                "status_code": status.HTTP_409_CONFLICT,
                "error": _build_chat_error_payload(
                    "This person already sent you a message request. Review it in Requests to continue.",
                    "incoming_request_pending",
                    action="review_incoming_request",
                    incoming_request_id=str(incoming_pending.id),
                ),
            }

        existing_pending = (
            MessageRequest.objects.filter(
                sender=sender,
                recipient=recipient,
                status=MessageRequest.STATUS_PENDING,
            )
            .order_by("-created_at")
            .first()
        )
        if existing_pending:
            return {
                "ok": False,
                "status_code": status.HTTP_409_CONFLICT,
                "error": _build_chat_error_payload(
                    "You already have a pending request for this user.",
                    "outgoing_request_pending",
                    action="open_sent_requests",
                    request_id=str(existing_pending.id),
                ),
            }

        request_obj = _create_message_request_record(
            sender=sender,
            recipient=recipient,
            content=content,
            message_type=message_type,
            file_url=file_url,
            file_name=file_name,
            file_size=file_size,
            audio_duration=audio_duration,
            story=story,
            file_content_type=file_content_type,
        )
        return {
            "ok": True,
            "flow": "request",
            "request_obj": request_obj,
        }

    return {
        "ok": False,
        "status_code": status.HTTP_403_FORBIDDEN,
        "error": _build_chat_error_payload(
            "Status replies that start a new conversation require Premium. Upgrade to continue messaging.",
            "premium_required_for_message_request",
            upgrade_required=True,
            primary_cta="Upgrade to Premium",
        ),
    }


class EligibleChatConnectionsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        user = request.user

        match_qs = Match.objects.select_related(
            "user1__profile", "user1__campus", "user2__profile", "user2__campus"
        ).filter(Q(user1=user) | Q(user2=user))

        matched_user_ids = set()
        match_by_other_user_id = {}
        for match in match_qs:
            other_user = match.user2 if match.user1_id == user.id else match.user1
            other_user_id = str(other_user.id)
            matched_user_ids.add(other_user_id)

            existing = match_by_other_user_id.get(other_user_id)
            if not existing or (not existing.is_active and match.is_active):
                match_by_other_user_id[other_user_id] = match

        following_ids = set(
            Follow.objects.filter(follower=user).values_list("following_id", flat=True)
        )
        follower_ids = set(
            Follow.objects.filter(following=user).values_list("follower_id", flat=True)
        )
        mutual_follow_ids = {str(user_id) for user_id in (following_ids & follower_ids)}

        eligible_ids = (matched_user_ids | mutual_follow_ids) - {str(user.id)}
        if not eligible_ids:
            return Response({"results": []}, status=status.HTTP_200_OK)

        user_model = request.user.__class__
        eligible_users = user_model.objects.select_related("profile", "campus").filter(
            id__in=eligible_ids,
            is_active=True,
        )

        results = []
        for other in eligible_users:
            profile = getattr(other, "profile", None)
            primary_photo = get_primary_photo_url(profile)

            other_id = str(other.id)
            existing_match = match_by_other_user_id.get(other_id)
            connection_type = (
                "match" if other_id in matched_user_ids else "mutual_follow"
            )

            results.append(
                {
                    "user_id": other_id,
                    "full_name": (profile.full_name if profile else "")
                    or other.email
                    or "Campus User",
                    "username": getattr(other, "username", "") or "",
                    "display_handle": (
                        f"@{other.username}"
                        if getattr(other, "username", None)
                        else None
                    ),
                    "campus": getattr(getattr(other, "campus", None), "name", None),
                    "primary_photo": primary_photo,
                    "is_verified": bool(getattr(other, "is_verified", False)),
                    "is_premium": bool(getattr(other, "is_premium", False)),
                    "is_online": is_user_online(other_id),
                    "connection_type": connection_type,
                    "existing_match_id": (
                        str(existing_match.id) if existing_match else None
                    ),
                    "existing_match_active": (
                        bool(existing_match.is_active) if existing_match else False
                    ),
                }
            )

        # Sort online first, then match connections, then alphabetical by name.
        results.sort(
            key=lambda item: (
                not item["is_online"],
                item["connection_type"] != "match",
                (item["full_name"] or "").lower(),
            )
        )

        return Response({"results": results}, status=status.HTTP_200_OK)


class StartOrOpenConversationView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, user_id):
        sender = request.user

        if str(sender.id) == str(user_id):
            return Response(
                {"error": "Cannot start a chat with yourself."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        recipient = get_object_or_404(sender.__class__, id=user_id, is_active=True)

        existing_match = _get_match_between_users(sender, recipient)
        if existing_match:
            match, _, reused = _ensure_active_match(sender, recipient)
            return Response(
                {
                    "match_id": str(match.id),
                    "created": False,
                    "reused": reused,
                },
                status=status.HTTP_200_OK,
            )

        if not _has_mutual_follow(sender, recipient):
            raise PermissionDenied(
                "You can only start new chats with matches or mutual follows."
            )

        match, created, reused = _ensure_active_match(sender, recipient)

        return Response(
            {
                "match_id": str(match.id),
                "created": created,
                "reused": reused,
            },
            status=status.HTTP_201_CREATED,
        )


class MatchMessagesView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = MessageSerializer

    def _get_match(self):
        if not hasattr(self, "_match"):
            match = get_object_or_404(
                Match,
                id=self.kwargs["match_id"],
                is_active=True,
            )
            if not user_in_match(self.request.user, match):
                raise PermissionDenied("You are not part of this match.")
            self._match = match
        return self._match

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["request"] = self.request
        return context

    def get_queryset(self):
        user = self.request.user
        match = self._get_match()

        # Mark messages from the other user as read and publish explicit read event.
        _mark_match_messages_read(match, user)

        return (
            Message.objects.filter(match=match)
            # Exclude messages the current user personally deleted for themselves.
            .exclude(Q(sender=user, deleted_for_sender=True))
            .exclude(~Q(sender=user) & Q(deleted_for_receiver=True))
            .select_related("sender", "reply_to", "reply_to__sender", "story")
            .prefetch_related("reactions")
        )

    def list(self, request, *args, **kwargs):
        queryset = self.get_queryset().order_by("-created_at", "-id")

        before_raw = request.query_params.get("before")
        if before_raw:
            before_dt = parse_datetime(before_raw)
            if before_dt is not None:
                queryset = queryset.filter(created_at__lt=before_dt)

        default_page_size = 20
        raw_page_size = (
            request.query_params.get("page_size")
            or request.query_params.get("limit")
            or default_page_size
        )
        try:
            page_size = int(raw_page_size)
        except (TypeError, ValueError):
            page_size = default_page_size
        page_size = max(1, min(page_size, 100))

        page_number_raw = request.query_params.get("page")
        cursor_raw = request.query_params.get("cursor")
        if not page_number_raw and cursor_raw:
            cursor_value = str(cursor_raw).strip()
            if cursor_value.isdigit():
                page_number_raw = cursor_value
            elif cursor_value.startswith("http://") or cursor_value.startswith(
                "https://"
            ):
                parsed_cursor = urlparse(cursor_value)
                cursor_params = parse_qs(parsed_cursor.query)
                page_number_raw = (cursor_params.get("page") or [None])[0]
                page_size_from_cursor = (cursor_params.get("page_size") or [None])[0]
                if page_size_from_cursor:
                    try:
                        page_size = int(page_size_from_cursor)
                    except (TypeError, ValueError):
                        pass
                    page_size = max(1, min(page_size, 100))

        try:
            page_number = int(page_number_raw or 1)
        except (TypeError, ValueError):
            page_number = 1
        page_number = max(1, page_number)

        paginator = Paginator(queryset, page_size)
        page_obj = paginator.get_page(page_number)
        page_messages = list(reversed(list(page_obj.object_list)))
        serializer = self.get_serializer(page_messages, many=True)

        def build_page_url(target_page: int):
            if target_page < 1 or target_page > paginator.num_pages:
                return None

            params = request.query_params.copy()
            params["page"] = str(target_page)
            params["page_size"] = str(page_size)
            params.pop("cursor", None)
            params.pop("limit", None)
            return request.build_absolute_uri(f"{request.path}?{params.urlencode()}")

        next_url = (
            build_page_url(page_obj.next_page_number()) if page_obj.has_next() else None
        )
        previous_url = (
            build_page_url(page_obj.previous_page_number())
            if page_obj.has_previous()
            else None
        )

        match = self._get_match()
        other_user = match.user2 if match.user1_id == request.user.id else match.user1
        other_user_typing = bool(
            cache.get(typing_cache_key(str(match.id), str(other_user.id)), False)
        )

        return Response(
            {
                "count": paginator.count,
                "next": next_url,
                "previous": previous_url,
                "next_cursor": next_url,
                "previous_cursor": previous_url,
                "older_cursor": next_url,
                "results": serializer.data,
                "other_user_typing": other_user_typing,
            }
        )


class MarkMatchMessagesReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        match = get_object_or_404(Match, id=match_id, is_active=True)
        if not user_in_match(request.user, match):
            raise PermissionDenied("You are not part of this match.")

        read_ids, read_at = _mark_match_messages_read(match, request.user)
        return Response(
            {
                "marked_read": True,
                "message_ids": read_ids,
                "read_count": len(read_ids),
                "read_at": read_at.isoformat() if read_at else None,
            },
            status=status.HTTP_200_OK,
        )


class SendMessageView(generics.CreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = SendMessageSerializer

    def create(self, request, *args, **kwargs):
        user = request.user
        match_id = self.kwargs["match_id"]

        match = get_object_or_404(Match, id=match_id, is_active=True)

        if not user_in_match(user, match):
            raise PermissionDenied("You are not part of this match.")

        other_user = match.user2 if match.user1_id == user.id else match.user1
        allowed, deny_reason = _can_send_message(user, other_user, match)
        if not allowed:
            return Response(
                _map_chat_deny_reason_to_payload(deny_reason or "Chat unavailable."),
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        message_type = serializer.validated_data.get("message_type", "text")
        content = serializer.validated_data.get("content", "")
        file_url = serializer.validated_data.get("file_url")
        file_content_type = serializer.validated_data.get("file_content_type")
        file_name = serializer.validated_data.get("file_name")
        file_size = serializer.validated_data.get("file_size")
        reply_to_id = serializer.validated_data.get("reply_to_id")
        inferred_message_type = _resolve_message_type(
            explicit_type=message_type,
            file_name=file_name,
            file_url=file_url,
            file_content_type=file_content_type,
        )

        if inferred_message_type == "audio":
            ensure_voice_note_access(user)

        reply_to = None
        if reply_to_id:
            reply_to = get_object_or_404(Message, id=reply_to_id, match=match)

        msg = _send_chat_message(
            request=request,
            match=match,
            sender=user,
            recipient=other_user,
            content=content,
            message_type=inferred_message_type,
            file_url=file_url,
            file_name=file_name,
            file_size=file_size,
            audio_duration=serializer.validated_data.get("audio_duration"),
            reply_to=reply_to,
            file_content_type=file_content_type,
        )

        cache.delete(typing_cache_key(str(match.id), str(user.id)))

        return Response(
            MessageSerializer(msg, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class MessageReactionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, message_id):
        serializer = SetMessageReactionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        message = get_object_or_404(
            Message.objects.select_related("match"), id=message_id
        )
        if not user_in_match(request.user, message.match):
            raise PermissionDenied("You are not part of this match.")

        emoji = serializer.validated_data["emoji"].strip()
        existing = MessageReaction.objects.filter(
            message=message,
            user=request.user,
        ).first()
        created = existing is None

        removed = False
        if existing and existing.emoji == emoji:
            existing.delete()
            removed = True
            reaction = None
        elif existing:
            existing.emoji = emoji
            existing.save(update_fields=["emoji"])
            reaction = existing
        else:
            reaction = MessageReaction.objects.create(
                message=message,
                user=request.user,
                emoji=emoji,
            )

        reactions_data = MessageReactionSerializer(
            message.reactions.all().order_by("created_at"), many=True
        ).data
        _broadcast_chat_event(
            str(message.match.id),
            {
                "type": "chat.reaction",
                "message_id": str(message.id),
                "reactions": reactions_data,
            },
        )

        if created and not removed and str(message.sender_id) != str(request.user.id):
            preview = _get_notification_preview(
                message.content,
                "Reacted to your message",
            )
            _create_notification(
                recipient=message.sender,
                actor=request.user,
                notification_type="message_reaction",
                metadata={
                    "match_id": str(message.match.id),
                    "message_id": str(message.id),
                    "emoji": emoji,
                    "preview": preview,
                },
            )
            if getattr(message.sender, "notifications_enabled", False) and getattr(
                message.sender, "expo_push_token", None
            ):
                actor_name = (
                    getattr(getattr(request.user, "profile", None), "full_name", None)
                    or request.user.username
                    or "Someone"
                )
                send_expo_push(
                    token=message.sender.expo_push_token,
                    title="New reaction",
                    body=f"{actor_name} reacted to your message",
                    data={
                        "type": "message_reaction",
                        "match_id": str(message.match.id),
                        "message_id": str(message.id),
                        "emoji": emoji,
                    },
                )

        if removed:
            return Response(
                {
                    "removed": True,
                    "message_id": str(message.id),
                    "reactions": reactions_data,
                },
                status=status.HTTP_200_OK,
            )

        return Response(
            {
                "removed": False,
                "reaction": MessageReactionSerializer(reaction).data,
                "message_id": str(message.id),
                "reactions": reactions_data,
            },
            status=status.HTTP_200_OK,
        )

    def delete(self, request, message_id):
        message = get_object_or_404(
            Message.objects.select_related("match"), id=message_id
        )
        if not user_in_match(request.user, message.match):
            raise PermissionDenied("You are not part of this match.")

        MessageReaction.objects.filter(message=message, user=request.user).delete()

        reactions_data = MessageReactionSerializer(
            message.reactions.all().order_by("created_at"), many=True
        ).data
        _broadcast_chat_event(
            str(message.match.id),
            {
                "type": "chat.reaction",
                "message_id": str(message.id),
                "reactions": reactions_data,
            },
        )

        return Response(status=status.HTTP_204_NO_CONTENT)


class TypingStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        match = get_object_or_404(Match, id=match_id, is_active=True)
        user = request.user

        if not user_in_match(user, match):
            raise PermissionDenied("You are not part of this match.")

        is_typing = bool(request.data.get("is_typing", False))
        key = typing_cache_key(str(match.id), str(user.id))

        if is_typing:
            cache.set(key, True, timeout=12)
        else:
            cache.delete(key)

        _broadcast_chat_event(
            str(match.id),
            {
                "type": "chat.typing",
                "user_id": str(user.id),
                "is_typing": is_typing,
            },
        )

        return Response({"is_typing": is_typing}, status=status.HTTP_200_OK)


class CallSignalSerializer(serializers.Serializer):
    action = serializers.ChoiceField(
        choices=[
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
        ]
    )
    call_type = serializers.ChoiceField(choices=["voice", "video"])
    call_id = serializers.CharField(max_length=128)
    target_user_id = serializers.UUIDField(required=False)
    payload = serializers.JSONField(required=False)


class CallSignalView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, match_id):
        match = get_object_or_404(Match, id=match_id, is_active=True)
        user = request.user

        if not user_in_match(user, match):
            raise PermissionDenied("You are not part of this match.")

        serializer = CallSignalSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        action = serializer.validated_data["action"]
        call_type = serializer.validated_data["call_type"]
        call_id = serializer.validated_data["call_id"]
        target_user_id = serializer.validated_data.get("target_user_id")
        payload = serializer.validated_data.get("payload") or {}

        other_user = match.user2 if match.user1_id == user.id else match.user1

        if action in {"invite", "ringing", "accept", "decline", "reject"}:
            ensure_call_tools_access(user, other_user=other_user)

        _broadcast_chat_event(
            str(match.id),
            {
                "type": "chat.call",
                "action": action,
                "call_type": call_type,
                "call_id": call_id,
                "user_id": str(user.id),
                "target_user_id": str(target_user_id) if target_user_id else "",
                "payload": payload,
            },
        )

        call_log_message, created = create_call_log_message(
            match=match,
            actor=user,
            other_user=other_user,
            call_type=call_type,
            call_id=call_id,
            action=action,
            payload=payload,
        )
        if call_log_message and created:
            serialized_message = MessageSerializer(
                call_log_message, context={"request": request}
            ).data
            _broadcast_chat_event(
                str(match.id),
                {
                    "type": "chat.message",
                    "message": serialized_message,
                },
            )

        # Push only for invite signals so recipient gets call notification while backgrounded.
        if action == "invite":
            other_user = match.user2 if match.user1_id == user.id else match.user1
            if getattr(other_user, "notifications_enabled", False) and getattr(
                other_user, "expo_push_token", None
            ):
                caller_profile = getattr(user, "profile", None)

                def _get_caller_photo():
                    return get_primary_photo_url(caller_profile)

                label = "Video" if call_type == "video" else "Voice"
                send_expo_push(
                    token=other_user.expo_push_token,
                    title=f"Incoming {label} call",
                    body=(
                        f"{getattr(caller_profile, 'full_name', None) or 'CampusMatch user'} is calling"
                    ),
                    category_id="incoming-call",
                    channel_id="calls",
                    data={
                        "type": "call",
                        "match_id": str(match.id),
                        "call_id": call_id,
                        "call_type": call_type,
                        "caller_user_id": str(user.id),
                        "caller_name": getattr(caller_profile, "full_name", None)
                        or "CampusMatch user",
                        "caller_photo": _get_caller_photo(),
                        "caller_is_verified": bool(getattr(user, "is_verified", False)),
                    },
                )

        return Response(
            {
                "ok": True,
                "action": action,
                "call_type": call_type,
                "call_id": call_id,
                "payload": payload,
            },
            status=status.HTTP_200_OK,
        )


class MessageRequestStartView(generics.CreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = SendMessageSerializer

    def create(self, request, *args, **kwargs):
        sender = request.user
        recipient_id = kwargs["user_id"]

        if str(sender.id) == str(recipient_id):
            return Response({"error": "Cannot message request yourself."}, status=400)

        recipient = get_object_or_404(sender.__class__, id=recipient_id, is_active=True)

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        message_type = serializer.validated_data.get("message_type", "text")
        content = serializer.validated_data.get("content", "")
        file_url = serializer.validated_data.get("file_url")
        file_content_type = serializer.validated_data.get("file_content_type")
        file_name = serializer.validated_data.get("file_name")
        file_size = serializer.validated_data.get("file_size")
        audio_duration = serializer.validated_data.get("audio_duration")
        inferred_message_type = _resolve_message_type(
            explicit_type=message_type,
            file_name=file_name,
            file_url=file_url,
            file_content_type=file_content_type,
        )

        if inferred_message_type == "audio":
            ensure_voice_note_access(sender)
        if not has_active_premium(sender):
            return Response(
                _build_chat_error_payload(
                    "Only premium users can send message requests.",
                    "premium_required_for_message_request",
                    upgrade_required=True,
                    primary_cta="Upgrade to Premium",
                ),
                status=status.HTTP_403_FORBIDDEN,
            )

        delivery = _deliver_message_or_request(
            request=request,
            sender=sender,
            recipient=recipient,
            content=content,
            message_type=inferred_message_type,
            file_url=file_url,
            file_name=file_name,
            file_size=file_size,
            audio_duration=audio_duration,
            file_content_type=file_content_type,
        )

        if not delivery["ok"]:
            return Response(delivery["error"], status=delivery["status_code"])

        if delivery["flow"] == "direct_chat":
            match = delivery["match"]
            message = delivery["message"]
            return Response(
                {
                    "flow": "direct_chat",
                    "match_id": str(match.id),
                    "message_id": str(message.id),
                    "created": delivery["created"],
                    "reused": delivery["reused"],
                },
                status=(
                    status.HTTP_201_CREATED
                    if delivery["created"]
                    else status.HTTP_200_OK
                ),
            )

        response_data = MessageRequestSerializer(
            delivery["request_obj"], context={"request": request}
        ).data
        response_data["flow"] = "request"
        return Response(response_data, status=status.HTTP_201_CREATED)


class MyMessageRequestsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        user = request.user
        inbox_qs = MessageRequest.objects.select_related(
            "sender",
            "recipient",
            "match",
            "story",
            "sender__profile",
            "recipient__profile",
        ).filter(
            recipient=user,
            status=MessageRequest.STATUS_PENDING,
        )
        sent_qs = MessageRequest.objects.select_related(
            "sender",
            "recipient",
            "match",
            "story",
            "sender__profile",
            "recipient__profile",
        ).filter(
            sender=user,
            status=MessageRequest.STATUS_PENDING,
        )

        return Response(
            {
                "inbox": MessageRequestSerializer(
                    inbox_qs, many=True, context={"request": request}
                ).data,
                "sent": MessageRequestSerializer(
                    sent_qs, many=True, context={"request": request}
                ).data,
            }
        )


class ChatInboxBulkActionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        action = str(request.data.get("action") or "").strip().lower()
        raw_match_ids = request.data.get("match_ids") or []

        if action not in {"pin", "unpin", "archive", "unarchive", "delete"}:
            return Response(
                {"detail": "Unsupported inbox action."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not isinstance(raw_match_ids, list):
            return Response(
                {"detail": "match_ids must be a list."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        match_ids = [
            str(match_id).strip() for match_id in raw_match_ids if str(match_id).strip()
        ]
        if not match_ids:
            return Response(
                {"detail": "At least one match_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        matches = Match.objects.filter(
            id__in=match_ids,
            is_active=True,
        )
        accessible_match_ids = {
            str(match_id)
            for match_id in matches.filter(
                Q(user1=request.user) | Q(user2=request.user)
            ).values_list("id", flat=True)
        }

        missing_ids = [
            match_id for match_id in match_ids if match_id not in accessible_match_ids
        ]
        if missing_ids:
            return Response(
                {
                    "detail": "One or more matches were not found.",
                    "missing_match_ids": missing_ids,
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        updated_preferences = _apply_inbox_action(request.user, match_ids, action)

        return Response(
            {
                "action": action,
                "match_ids": match_ids,
                "updated_preferences": [
                    _serialize_inbox_preference(preference)
                    for preference in updated_preferences
                ],
            },
            status=status.HTTP_200_OK,
        )


class ChatUnreadSummaryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        user = request.user
        inbox_pref_qs = ChatInboxPreference.objects.filter(
            user=user,
            match_id=OuterRef("pk"),
        )

        match_rows = list(
            Match.objects.filter(
                Q(user1=user) | Q(user2=user),
                is_active=True,
            )
            .annotate(
                inbox_is_deleted_annotated=Subquery(
                    inbox_pref_qs.values("is_deleted")[:1]
                ),
                unread_count_annotated=Count(
                    "messages",
                    filter=Q(messages__is_read=False) & ~Q(messages__sender=user),
                ),
            )
            .filter(
                Q(inbox_is_deleted_annotated=False)
                | Q(inbox_is_deleted_annotated__isnull=True)
            )
            .values("id", "unread_count_annotated")
        )

        unread_by_match_id = {
            str(row["id"]): int(row["unread_count_annotated"] or 0)
            for row in match_rows
            if int(row["unread_count_annotated"] or 0) > 0
        }
        chat_unread_count = sum(unread_by_match_id.values())
        message_request_unread_count = MessageRequest.objects.filter(
            recipient=user,
            status=MessageRequest.STATUS_PENDING,
        ).count()

        return Response(
            {
                "user_id": str(user.id),
                "unread_by_match_id": unread_by_match_id,
                "chat_unread_count": chat_unread_count,
                "group_unread_count": 0,
                "message_request_unread_count": message_request_unread_count,
                "total_unread_count": (
                    chat_unread_count + message_request_unread_count
                ),
            },
            status=status.HTTP_200_OK,
        )


class MessageRequestApproveView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, request_id):
        user = request.user
        message_request = get_object_or_404(
            MessageRequest,
            id=request_id,
            recipient=user,
            status=MessageRequest.STATUS_PENDING,
        )

        match, _, _ = _ensure_active_match(
            message_request.sender,
            message_request.recipient,
        )

        delivered_message = Message.objects.create(
            match=match,
            sender=message_request.sender,
            content=message_request.content,
            message_type=message_request.message_type,
            file_url=message_request.file_url,
            file=_media_storage_name_from_url(message_request.file_url),
            file_name=message_request.file_name,
            file_size=message_request.file_size,
            audio_duration=message_request.audio_duration,
            story=message_request.story,
            is_read=True,
            delivered_at=timezone.now(),
            read_at=timezone.now(),
        )

        message_request.match = match
        message_request.status = MessageRequest.STATUS_APPROVED
        message_request.responded_at = timezone.now()
        message_request.save(update_fields=["match", "status", "responded_at"])

        MessageRequest.objects.filter(
            Q(sender=message_request.sender, recipient=message_request.recipient)
            | Q(sender=message_request.recipient, recipient=message_request.sender),
            status=MessageRequest.STATUS_PENDING,
        ).exclude(id=message_request.id).update(
            status=MessageRequest.STATUS_REJECTED,
            responded_at=timezone.now(),
        )

        _create_notification(
            recipient=message_request.sender,
            actor=message_request.recipient,
            notification_type="new_match",
            metadata={"match_id": str(match.id)},
        )

        _broadcast_chat_event(
            str(match.id),
            {
                "type": "chat.message",
                "message": MessageSerializer(
                    delivered_message,
                    context={"request": request},
                ).data,
            },
        )

        if getattr(message_request.sender, "notifications_enabled", False) and getattr(
            message_request.sender, "expo_push_token", None
        ):
            send_expo_push(
                token=message_request.sender.expo_push_token,
                title="Message request approved",
                body="Your message request was approved.",
                data={"type": "message_request_approved", "match_id": str(match.id)},
            )

        return Response({"approved": True, "match_id": str(match.id)}, status=200)


class MessageRequestRejectView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, request_id):
        user = request.user
        message_request = get_object_or_404(
            MessageRequest,
            id=request_id,
            recipient=user,
            status=MessageRequest.STATUS_PENDING,
        )

        message_request.status = MessageRequest.STATUS_REJECTED
        message_request.responded_at = timezone.now()
        message_request.save(update_fields=["status", "responded_at"])

        return Response({"rejected": True}, status=200)


class DeleteMessageView(APIView):
    """
    POST /api/chat/<match_id>/messages/<message_id>/delete/
    Body: { "mode": "me" | "everyone" }
    - "me": soft-hides the message from the current user's view only.
    - "everyone": sender-only — marks the message as deleted for all
      participants and clears its content.
    """

    permission_classes = [IsAuthenticated]

    def post(self, request, match_id, message_id):
        user = request.user
        match = get_object_or_404(Match, id=match_id, is_active=True)

        if not user_in_match(user, match):
            raise PermissionDenied("You are not part of this match.")

        message = get_object_or_404(Message, id=message_id, match=match)
        mode = request.data.get("mode", "me")

        if mode == "everyone":
            if str(message.sender_id) != str(user.id):
                raise PermissionDenied(
                    "Only the sender can delete a message for everyone."
                )

            MessageReaction.objects.filter(message=message).delete()
            message.deleted_for_everyone = True
            # Wipe content for privacy while retaining the tombstone record.
            message.content = ""
            message.file_url = None
            message.file_name = ""
            message.file_size = None
            message.audio_duration = None
            message.save(
                update_fields=[
                    "deleted_for_everyone",
                    "content",
                    "file_url",
                    "file_name",
                    "file_size",
                    "audio_duration",
                ]
            )

            _broadcast_chat_event(
                str(match.id),
                {
                    "type": "chat.message_deleted",
                    "message_id": str(message.id),
                    "deleted_for": "everyone",
                },
            )
        else:
            # "me" mode — identify whether the current user is sender or receiver.
            is_sender = str(message.sender_id) == str(user.id)
            if is_sender:
                message.deleted_for_sender = True
                message.save(update_fields=["deleted_for_sender"])
            else:
                message.deleted_for_receiver = True
                message.save(update_fields=["deleted_for_receiver"])

        return Response({"deleted": True}, status=status.HTTP_200_OK)
