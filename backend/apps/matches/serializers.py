from rest_framework import serializers
from django.core.exceptions import ObjectDoesNotExist
from matches.models import Match
from profiles.media import get_primary_photo_url
from chat.models import Message
from chat.models import ChatInboxPreference
from chat.presence import is_user_online
from accounts.privacy import get_matched_user_ids
from accounts.serializers import PublicPresenceSerializer

# Human-readable inbox previews for non-text messages that carry no file name.
# Previously the raw message_type was capitalised, which surfaced values like
# "Call_log" directly in the UI.
MESSAGE_TYPE_PREVIEW_LABELS = {
    "image": "Photo",
    "video": "Video",
    "audio": "Voice note",
    "file": "File",
}


class MatchSerializer(serializers.ModelSerializer):
    other_user_profile = serializers.SerializerMethodField()
    last_message = serializers.SerializerMethodField()
    last_message_time = serializers.SerializerMethodField()
    last_message_sender_id = serializers.SerializerMethodField()
    last_message_status = serializers.SerializerMethodField()
    last_message_read_at = serializers.SerializerMethodField()
    last_message_delivered_at = serializers.SerializerMethodField()
    unread_count = serializers.SerializerMethodField()
    inbox_is_pinned = serializers.SerializerMethodField()
    inbox_pinned_at = serializers.SerializerMethodField()
    inbox_is_archived = serializers.SerializerMethodField()
    inbox_is_deleted = serializers.SerializerMethodField()

    class Meta:
        model = Match
        fields = (
            "id",
            "created_at",
            "is_active",
            "other_user_profile",
            "last_message",
            "last_message_time",
            "last_message_sender_id",
            "last_message_status",
            "last_message_read_at",
            "last_message_delivered_at",
            "unread_count",
            "inbox_is_pinned",
            "inbox_pinned_at",
            "inbox_is_archived",
            "inbox_is_deleted",
        )

    def _get_last_message_obj(self, obj):
        if getattr(obj, "last_message_id_annotated", None):
            return None

        cache = self.context.setdefault("_last_message_cache", {})
        if obj.id not in cache:
            cache[obj.id] = (
                Message.objects.filter(match=obj).order_by("-created_at").first()
            )
        return cache[obj.id]

    def _get_annotated_last_message(self, obj):
        if not getattr(obj, "last_message_id_annotated", None):
            return None

        return {
            "message_type": getattr(obj, "last_message_type_annotated", None),
            "content": getattr(obj, "last_message_content_annotated", None),
            "file_name": getattr(obj, "last_message_file_name_annotated", None),
            "story_id": getattr(obj, "last_message_story_id_annotated", None),
            "sender_id": getattr(obj, "last_message_sender_id_annotated", None),
            "created_at": getattr(obj, "last_message_created_at_annotated", None),
            "is_read": getattr(obj, "last_message_is_read_annotated", None),
            "read_at": getattr(obj, "last_message_read_at_annotated", None),
            "delivered_at": getattr(
                obj,
                "last_message_delivered_at_annotated",
                None,
            ),
            "call_type": getattr(obj, "last_message_call_type_annotated", None),
            "call_status": getattr(obj, "last_message_call_status_annotated", None),
            "call_duration_ms": getattr(
                obj,
                "last_message_call_duration_ms_annotated",
                None,
            ),
        }

    def get_other_user_profile(self, obj):
        request = self.context.get("request")
        me = request.user

        other_user = obj.user2 if obj.user1_id == me.id else obj.user1

        try:
            profile = other_user.profile
        except ObjectDoesNotExist:
            profile = None

        if not profile:
            return None

        is_online = is_user_online(str(other_user.id))
        matched_user_ids = self.context.get("_matched_user_ids")
        if matched_user_ids is None:
            matched_user_ids = get_matched_user_ids(me)
            self.context["_matched_user_ids"] = matched_user_ids

        presence_payload = PublicPresenceSerializer.build_payload(
            viewer=me,
            target_user=other_user,
            is_online=is_online,
            last_seen_at=profile.last_active_at,
            fallback_status=self._last_active_status(profile.last_active_at),
            matched_user_ids=matched_user_ids,
        )

        try:
            campus_short_code = (
                other_user.campus.short_code if other_user.campus else None
            )
        except ObjectDoesNotExist:
            campus_short_code = None

        return {
            "user_id": str(other_user.id),
            "username": getattr(other_user, "username", None),
            "display_handle": (
                f"@{other_user.username}"
                if getattr(other_user, "username", None)
                else None
            ),
            "profile_id": str(profile.id),
            "full_name": profile.full_name,
            "bio": profile.bio,
            "primary_photo": get_primary_photo_url(profile),
            "campus": campus_short_code,
            "is_verified": getattr(other_user, "is_verified", False),
            "is_premium": getattr(other_user, "is_premium", False),
            "is_online": presence_payload["is_online"],
            "presence_state": (
                "online" if presence_payload["is_online"] else "offline"
            ),
            "last_seen_at": presence_payload["last_seen_at"],
            "last_seen_status": presence_payload["last_seen_status"],
            "last_seen_visible": presence_payload["last_seen_visible"],
            "last_active_at": presence_payload["last_seen_at"],
            "last_active_status": (
                presence_payload["last_seen_status"]
                if presence_payload["last_seen_visible"]
                else None
            ),
        }

    def _last_active_status(self, last_active_at):
        if not last_active_at:
            return "Not active recently"

        from django.utils import timezone

        now = timezone.now()
        delta = now - last_active_at

        if delta.total_seconds() < 60:
            return "Last seen just now"
        if delta.total_seconds() < 300:
            return "Last seen recently"
        if delta.total_seconds() < 3600:
            minutes = int(delta.total_seconds() // 60)
            return f"Last seen {minutes} min ago"
        if delta.total_seconds() < 86400:
            hours = int(delta.total_seconds() // 3600)
            return f"Last seen {hours} hr ago"

        days = delta.days
        return (
            f"Last seen {days} day ago" if days == 1 else f"Last seen {days} days ago"
        )

    def get_last_message(self, obj):
        annotated = self._get_annotated_last_message(obj)
        if annotated:
            message_type = annotated.get("message_type")
            # Both "call" and "call_log" are valid message types (see
            # chat.models.Message.MESSAGE_TYPES). Matching only "call" let
            # call_log rows fall through to the generic branch below, which
            # rendered the raw type as "Call_log" in the inbox preview.
            if message_type in ("call", "call_log"):
                request = self.context.get("request")
                me = getattr(request, "user", None)
                return self._format_call_preview(
                    call_type=annotated.get("call_type"),
                    call_status=annotated.get("call_status"),
                    call_duration_ms=annotated.get("call_duration_ms"),
                    sender_id=annotated.get("sender_id"),
                    me=me,
                )

            if message_type == "text":
                base = annotated.get("content") or ""
            else:
                base = (annotated.get("file_name") or "").strip() or (
                    MESSAGE_TYPE_PREVIEW_LABELS.get(message_type or "", "")
                )

            if annotated.get("story_id"):
                if base:
                    return f"Status reply: {base}"
                return "Status reply"

            return base

        msg = self._get_last_message_obj(obj)
        if not msg:
            return ""

        if msg.message_type in ("call", "call_log"):
            request = self.context.get("request")
            me = getattr(request, "user", None)
            return self._format_call_preview(
                call_type=msg.call_type,
                call_status=msg.call_status,
                call_duration_ms=msg.call_duration_ms,
                sender_id=msg.sender_id,
                me=me,
            )

        if msg.message_type == "text":
            base = msg.content
        else:
            base = msg.file_name or MESSAGE_TYPE_PREVIEW_LABELS.get(
                msg.message_type or "", ""
            )

        if msg.story_id:
            if base:
                return f"Status reply: {base}"
            return "Status reply"

        return base

    def _format_call_preview(
        self, *, call_type, call_status, call_duration_ms, sender_id, me
    ):
        call_label = "Video call" if call_type == "video" else "Voice call"
        call_label_lower = call_label.lower()
        is_mine = bool(me and str(sender_id) == str(me.id))

        if call_status == "missed":
            return f"Missed {call_label_lower}" if not is_mine else call_label
        if call_status == "declined":
            return (
                f"{call_label} declined" if is_mine else f"Declined {call_label_lower}"
            )
        if call_status == "canceled":
            return f"Canceled {call_label_lower}"
        if call_status == "completed":
            duration = call_duration_ms or 0
            if duration > 0:
                total_seconds = max(0, int(duration // 1000))
                mins = total_seconds // 60
                secs = total_seconds % 60
                return f"{call_label} · {mins}:{secs:02d}"
            return call_label

        return call_label

    def get_last_message_time(self, obj):
        annotated = self._get_annotated_last_message(obj)
        if annotated:
            return annotated.get("created_at")

        msg = self._get_last_message_obj(obj)
        return msg.created_at if msg else None

    def get_last_message_sender_id(self, obj):
        annotated = self._get_annotated_last_message(obj)
        if annotated:
            sender_id = annotated.get("sender_id")
            return str(sender_id) if sender_id else None

        msg = self._get_last_message_obj(obj)
        return str(msg.sender_id) if msg else None

    def get_last_message_status(self, obj):
        annotated = self._get_annotated_last_message(obj)
        if annotated:
            if annotated.get("is_read"):
                return "read"
            if annotated.get("delivered_at"):
                return "delivered"
            return "sent"

        msg = self._get_last_message_obj(obj)
        if not msg:
            return None
        if msg.is_read:
            return "read"
        if msg.delivered_at:
            return "delivered"
        return "sent"

    def get_last_message_read_at(self, obj):
        annotated = self._get_annotated_last_message(obj)
        if annotated:
            return annotated.get("read_at")

        msg = self._get_last_message_obj(obj)
        return msg.read_at if msg else None

    def get_last_message_delivered_at(self, obj):
        annotated = self._get_annotated_last_message(obj)
        if annotated:
            return annotated.get("delivered_at")

        msg = self._get_last_message_obj(obj)
        return msg.delivered_at if msg else None

    def get_unread_count(self, obj):
        # Use the annotated value from the view if available to avoid N+1 queries
        if hasattr(obj, "unread_count_annotated"):
            return obj.unread_count_annotated

        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return 0

        return (
            Message.objects.filter(match=obj, is_read=False)
            .exclude(sender=request.user)
            .count()
        )

    def _get_inbox_pref_value(self, obj, attr_name, default=None):
        annotated_name = f"{attr_name}_annotated"
        if hasattr(obj, annotated_name):
            return getattr(obj, annotated_name)

        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return default

        preference = ChatInboxPreference.objects.filter(
            user=request.user,
            match=obj,
        ).first()
        if not preference:
            return default

        return getattr(preference, attr_name, default)

    def get_inbox_is_pinned(self, obj):
        return bool(self._get_inbox_pref_value(obj, "is_pinned", False))

    def get_inbox_pinned_at(self, obj):
        return self._get_inbox_pref_value(obj, "pinned_at", None)

    def get_inbox_is_archived(self, obj):
        return bool(self._get_inbox_pref_value(obj, "is_archived", False))

    def get_inbox_is_deleted(self, obj):
        return bool(self._get_inbox_pref_value(obj, "is_deleted", False))
