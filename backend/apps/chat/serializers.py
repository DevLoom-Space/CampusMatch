from rest_framework import serializers
from django.core.exceptions import ObjectDoesNotExist
from .models import Message, MessageRequest, MessageReaction
from payments.utils import has_active_premium
from profiles.models import Profile
from profiles.media import get_primary_photo_url


class ChatUploadSerializer(serializers.Serializer):
    file = serializers.FileField()


class MessageSerializer(serializers.ModelSerializer):
    file = serializers.SerializerMethodField()
    file_url = serializers.SerializerMethodField()
    sender_id = serializers.SerializerMethodField()
    match = serializers.SerializerMethodField()
    is_read = serializers.SerializerMethodField()
    is_mine = serializers.SerializerMethodField()
    reply_to = serializers.SerializerMethodField()
    reactions = serializers.SerializerMethodField()
    is_deleted_for_me = serializers.SerializerMethodField()
    story_context = serializers.SerializerMethodField()

    class Meta:
        model = Message
        fields = (
            "id",
            "match",
            "sender_id",
            "content",
            "message_type",
            "call_id",
            "call_type",
            "call_status",
            "call_duration_ms",
            "file",
            "file_url",
            "file_name",
            "file_size",
            "audio_duration",
            "reply_to",
            "reactions",
            "story_context",
            "is_read",
            "delivered_at",
            "read_at",
            "is_mine",
            "is_deleted_for_me",
            "deleted_for_everyone",
            "created_at",
        )
        read_only_fields = ("id", "match", "sender_id", "is_read", "created_at")

    def get_sender_id(self, obj):
        return str(obj.sender_id)

    def get_match(self, obj):
        return str(obj.match_id)

    def _resolve_absolute_file_url(self, obj):
        raw = (obj.file_url or "").strip()
        if not raw and obj.file:
            try:
                raw = obj.file.url
            except Exception:
                raw = ""

        if not raw:
            return None

        request = self.context.get("request")
        if request and not raw.startswith("http://") and not raw.startswith("https://"):
            if raw.startswith("/"):
                return request.build_absolute_uri(raw)
            return request.build_absolute_uri(f"/{raw.lstrip('/')}")

        return raw

    def get_file(self, obj):
        return self._resolve_absolute_file_url(obj)

    def get_file_url(self, obj):
        return self._resolve_absolute_file_url(obj)

    def get_is_deleted_for_me(self, obj):
        if obj.deleted_for_everyone:
            return True
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        is_sender = str(obj.sender_id) == str(request.user.id)
        if is_sender and obj.deleted_for_sender:
            return True
        if not is_sender and obj.deleted_for_receiver:
            return True
        return False

    def get_is_read(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False

        # Only premium users can see read receipts
        if not has_active_premium(request.user):
            return None

        return obj.is_read

    def get_is_mine(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False

        return str(obj.sender_id) == str(request.user.id)

    def get_reply_to(self, obj):
        if not obj.reply_to_id:
            return None

        try:
            reply = obj.reply_to
        except ObjectDoesNotExist:
            # Defensive: ignore dangling reply pointers in legacy data.
            return None
        snippet = (reply.content or "").strip()
        if not snippet and reply.message_type == "audio":
            snippet = "Voice note"
        if not snippet and reply.message_type == "image":
            snippet = "Photo"
        if not snippet and reply.message_type == "video":
            snippet = "Video"
        if not snippet and reply.message_type in {"call", "call_log"}:
            snippet = "Call"
        if not snippet:
            snippet = reply.file_name or "Attachment"

        return {
            "id": str(reply.id),
            "sender_id": str(reply.sender_id),
            "message_type": reply.message_type,
            "snippet": snippet[:80],
        }

    def get_reactions(self, obj):
        return [
            {
                "id": str(reaction.id),
                "user_id": str(reaction.user_id),
                "emoji": reaction.emoji,
            }
            for reaction in obj.reactions.all()
        ]

    def get_story_context(self, obj):
        if not obj.story_id:
            return None

        try:
            story = obj.story
        except ObjectDoesNotExist:
            return None
        return {
            "story_id": str(story.id),
            "author_id": str(story.author_id),
            "image_url": story.image_url,
            "video_url": story.video_url,
            "caption": story.caption,
            "created_at": story.created_at,
            "expires_at": story.expires_at,
        }


class SendMessageSerializer(serializers.Serializer):
    content = serializers.CharField(max_length=2000, required=False, allow_blank=True)
    message_type = serializers.ChoiceField(
        choices=["text", "image", "video", "audio", "file"],
        required=False,
        default="text",
    )
    file_url = serializers.URLField(required=False, allow_null=True)
    file_content_type = serializers.CharField(
        required=False, allow_blank=True, allow_null=True
    )
    file_name = serializers.CharField(max_length=255, required=False, allow_blank=True)
    file_size = serializers.IntegerField(required=False, allow_null=True, min_value=0)
    audio_duration = serializers.IntegerField(
        required=False, allow_null=True, min_value=0
    )
    reply_to_id = serializers.UUIDField(required=False, allow_null=True)

    def validate(self, attrs):
        message_type = attrs.get("message_type", "text")
        content = (attrs.get("content") or "").strip()

        if message_type == "text" and not content:
            raise serializers.ValidationError("Text messages require content.")

        if message_type != "text" and not attrs.get("file_url"):
            raise serializers.ValidationError("Media/file messages require file_url.")

        return attrs


class MessageRequestSerializer(serializers.ModelSerializer):
    file = serializers.SerializerMethodField()
    file_url = serializers.SerializerMethodField()
    sender_id = serializers.SerializerMethodField()
    recipient_id = serializers.SerializerMethodField()
    match = serializers.SerializerMethodField()
    sender_name = serializers.SerializerMethodField()
    sender_primary_photo = serializers.SerializerMethodField()
    recipient_name = serializers.SerializerMethodField()
    recipient_primary_photo = serializers.SerializerMethodField()
    story_context = serializers.SerializerMethodField()

    class Meta:
        model = MessageRequest
        fields = (
            "id",
            "sender_id",
            "recipient_id",
            "sender_name",
            "sender_primary_photo",
            "recipient_name",
            "recipient_primary_photo",
            "match",
            "story_context",
            "content",
            "message_type",
            "file",
            "file_url",
            "file_name",
            "file_size",
            "audio_duration",
            "status",
            "created_at",
            "responded_at",
        )
        read_only_fields = fields

    def get_sender_id(self, obj):
        return str(obj.sender_id)

    def get_match(self, obj):
        return str(obj.match_id) if obj.match_id else None

    def _resolve_absolute_file_url(self, obj):
        raw = (obj.file_url or "").strip()
        if not raw:
            return None

        request = self.context.get("request")
        if request and not raw.startswith("http://") and not raw.startswith("https://"):
            if raw.startswith("/"):
                return request.build_absolute_uri(raw)
            return request.build_absolute_uri(f"/{raw.lstrip('/')}")

        return raw

    def get_file(self, obj):
        return self._resolve_absolute_file_url(obj)

    def get_file_url(self, obj):
        return self._resolve_absolute_file_url(obj)

    def get_recipient_id(self, obj):
        return str(obj.recipient_id)

    def _get_user_profile(self, user):
        profile_cache = self.context.setdefault("_message_request_profile_cache", {})
        key = str(user.id)
        if key in profile_cache:
            return profile_cache[key]

        profile = None
        try:
            profile = user.profile
        except ObjectDoesNotExist:
            profile = (
                Profile.objects.filter(user=user).prefetch_related("photos").first()
            )

        profile_cache[key] = profile
        return profile

    def _get_name(self, user):
        profile = self._get_user_profile(user)
        return profile.full_name if profile else None

    def _get_primary_photo(self, user):
        profile = self._get_user_profile(user)
        if not profile:
            return None

        return get_primary_photo_url(profile)

    def get_sender_name(self, obj):
        return self._get_name(obj.sender)

    def get_sender_primary_photo(self, obj):
        return self._get_primary_photo(obj.sender)

    def get_recipient_name(self, obj):
        return self._get_name(obj.recipient)

    def get_recipient_primary_photo(self, obj):
        return self._get_primary_photo(obj.recipient)

    def get_story_context(self, obj):
        if not obj.story_id:
            return None

        try:
            story = obj.story
        except ObjectDoesNotExist:
            return None
        return {
            "story_id": str(story.id),
            "author_id": str(story.author_id),
            "image_url": story.image_url,
            "video_url": story.video_url,
            "caption": story.caption,
            "created_at": story.created_at,
            "expires_at": story.expires_at,
        }


class MessageReactionSerializer(serializers.ModelSerializer):
    user_id = serializers.SerializerMethodField()
    message = serializers.SerializerMethodField()

    class Meta:
        model = MessageReaction
        fields = ("id", "message", "user_id", "emoji", "created_at")
        read_only_fields = ("id", "message", "user_id", "created_at")

    def get_user_id(self, obj):
        return str(obj.user_id)

    def get_message(self, obj):
        return str(obj.message_id)


class SetMessageReactionSerializer(serializers.Serializer):
    emoji = serializers.CharField(max_length=16)
