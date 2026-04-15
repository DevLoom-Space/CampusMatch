from rest_framework import serializers
from profiles.media import get_primary_photo_url
from .models import Story, StoryLike, StoryReply, StoryView


class StorySerializer(serializers.ModelSerializer):
    author_id = serializers.CharField(source="author.id", read_only=True)
    author_name = serializers.CharField(
        source="author.profile.full_name", read_only=True
    )
    author_photo = serializers.SerializerMethodField()
    author_is_verified = serializers.BooleanField(
        source="author.is_verified", read_only=True, default=False
    )
    views_count = serializers.SerializerMethodField()
    is_expired = serializers.SerializerMethodField()
    viewed_by_me = serializers.SerializerMethodField()
    likes_count = serializers.SerializerMethodField()
    is_liked = serializers.SerializerMethodField()
    replies_count = serializers.SerializerMethodField()

    class Meta:
        model = Story
        fields = [
            "id",
            "author_id",
            "author_name",
            "author_photo",
            "author_is_verified",
            "image_url",
            "video_url",
            "caption",
            "views_count",
            "likes_count",
            "replies_count",
            "is_expired",
            "viewed_by_me",
            "is_liked",
            "created_at",
            "expires_at",
        ]

    def get_views_count(self, obj):
        cached = getattr(obj, "audience_count_cached", None)
        if cached is not None:
            return int(cached)

        annotated = getattr(obj, "audience_count_annotated", None)
        if annotated is not None:
            return int(annotated)

        viewed_user_ids = set(
            obj.views.exclude(viewer_id=obj.author_id).values_list(
                "viewer_id", flat=True
            )
        )
        liked_user_ids = set(
            obj.likes.exclude(user_id=obj.author_id).values_list("user_id", flat=True)
        )
        return len(viewed_user_ids | liked_user_ids)

    def get_is_expired(self, obj):
        return obj.is_expired()

    def get_likes_count(self, obj):
        cached = getattr(obj, "likes_count_cached", None)
        if cached is not None:
            return int(cached)

        annotated = getattr(obj, "likes_count_annotated", None)
        if annotated is not None:
            return int(annotated)
        return obj.likes.count()

    def get_replies_count(self, obj):
        cached = getattr(obj, "replies_count_cached", None)
        if cached is not None:
            return int(cached)

        annotated = getattr(obj, "replies_count_annotated", None)
        if annotated is not None:
            return int(annotated)
        return obj.replies.count()

    def get_viewed_by_me(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False

        annotated = getattr(obj, "viewed_by_me_annotated", None)
        if annotated is not None:
            return bool(annotated)

        if request.user.id == obj.author_id:
            return False

        return StoryView.objects.filter(story=obj, viewer=request.user).exists()

    def get_is_liked(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False

        annotated = getattr(obj, "is_liked_annotated", None)
        if annotated is not None:
            return bool(annotated)

        return StoryLike.objects.filter(story=obj, user=request.user).exists()

    def get_author_photo(self, obj):
        return get_primary_photo_url(getattr(obj.author, "profile", None))


class StoryCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Story
        fields = ["image_url", "video_url", "caption"]


class StoryReplySerializer(serializers.ModelSerializer):
    author_id = serializers.CharField(source="author.id", read_only=True)
    author_name = serializers.CharField(
        source="author.profile.full_name", read_only=True
    )
    author_photo = serializers.SerializerMethodField()

    class Meta:
        model = StoryReply
        fields = [
            "id",
            "story",
            "author_id",
            "author_name",
            "author_photo",
            "text",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "story",
            "author_id",
            "author_name",
            "author_photo",
            "created_at",
        ]

    def get_author_photo(self, obj):
        return get_primary_photo_url(getattr(obj.author, "profile", None))


class StoryReplyCreateSerializer(serializers.Serializer):
    text = serializers.CharField(
        max_length=1000, allow_blank=False, trim_whitespace=True
    )


class StoryViewerSerializer(serializers.Serializer):
    """Serializes merged story audience rows (likes + views)."""

    viewer_id = serializers.CharField(read_only=True)
    viewer_name = serializers.CharField(read_only=True, allow_null=True)
    viewer_photo = serializers.CharField(read_only=True, allow_null=True)
    viewer_photo_small = serializers.CharField(read_only=True, allow_null=True)
    viewer_is_verified = serializers.BooleanField(read_only=True, default=False)
    viewed_at = serializers.DateTimeField(read_only=True, allow_null=True)
    has_liked = serializers.BooleanField(read_only=True)
    liked_at = serializers.DateTimeField(read_only=True, allow_null=True)
