from collections import Counter

from rest_framework import serializers
from discovery.models import Follow
from profiles.media import get_primary_photo_url

from utils.serializer_helpers import annotated_count, is_related_for_user

from .models import Comment, CommentLike, Post, PostLike, SavedPost, PostPhoto

REACTION_ORDER = [
    PostLike.REACTION_LOVE,
    PostLike.REACTION_FIRE,
    PostLike.REACTION_LAUGH,
    PostLike.REACTION_WOW,
]


class CommentSerializer(serializers.ModelSerializer):
    author_id = serializers.CharField(source="author.id", read_only=True)
    author_name = serializers.SerializerMethodField()
    author_photo = serializers.SerializerMethodField()
    author_is_verified = serializers.BooleanField(
        source="author.is_verified", read_only=True, default=False
    )
    author_is_premium = serializers.BooleanField(
        source="author.is_premium", read_only=True, default=False
    )
    likes_count = serializers.SerializerMethodField()
    is_liked = serializers.SerializerMethodField()

    class Meta:
        model = Comment
        fields = [
            "id",
            "author_id",
            "author_name",
            "author_photo",
            "author_is_verified",
            "author_is_premium",
            "text",
            "created_at",
            "likes_count",
            "is_liked",
        ]

    def get_author_name(self, obj):
        profile = getattr(obj.author, "profile", None)
        if profile and profile.full_name:
            return profile.full_name
        return "Student"

    def get_author_photo(self, obj):
        return get_primary_photo_url(getattr(obj.author, "profile", None))

    def get_likes_count(self, obj):
        # Prefer annotated 'likes_count' if present to avoid N+1 queries
        return annotated_count(obj, "likes_count", related_name="likes")

    def get_is_liked(self, obj):
        # Use context-aware helper which prefers context caches or annotations
        return is_related_for_user(
            obj, self.context, relation_name="likes", cache_key="_liked_comment_ids"
        )


class PostPhotoSerializer(serializers.ModelSerializer):
    class Meta:
        model = PostPhoto
        fields = ["id", "image_url", "order"]


class PostLikeSerializer(serializers.ModelSerializer):
    class Meta:
        model = PostLike
        fields = ["id", "user", "reaction_type", "created_at"]


class PostDetailSerializer(serializers.ModelSerializer):
    author_id = serializers.CharField(source="author.id", read_only=True)
    author_name = serializers.SerializerMethodField()
    author_photo = serializers.SerializerMethodField()
    author_is_verified = serializers.BooleanField(
        source="author.is_verified", read_only=True, default=False
    )
    author_is_premium = serializers.BooleanField(
        source="author.is_premium", read_only=True, default=False
    )
    is_following = serializers.SerializerMethodField()
    photos = PostPhotoSerializer(many=True, read_only=True)
    comments = CommentSerializer(many=True, read_only=True)
    likes_count = serializers.SerializerMethodField()
    comments_count = serializers.SerializerMethodField()
    is_liked = serializers.SerializerMethodField()
    media_type = serializers.SerializerMethodField()
    reaction_counts = serializers.SerializerMethodField()
    my_reaction = serializers.SerializerMethodField()
    is_saved = serializers.SerializerMethodField()

    class Meta:
        model = Post
        fields = [
            "id",
            "author_id",
            "author_name",
            "author_photo",
            "author_is_verified",
            "author_is_premium",
            "is_following",
            "caption",
            "photos",
            "video_url",
            "media_type",
            "likes_count",
            "comments_count",
            "is_liked",
            "reaction_counts",
            "my_reaction",
            "is_saved",
            "comments",
            "created_at",
        ]

    def get_author_name(self, obj):
        profile = getattr(obj.author, "profile", None)
        if profile and profile.full_name:
            return profile.full_name
        return "Student"

    def get_author_photo(self, obj):
        return get_primary_photo_url(getattr(obj.author, "profile", None))

    def get_is_following(self, obj):
        annotated = getattr(obj, "is_following", None)
        if annotated is not None:
            return bool(annotated)

        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return False

        following_ids = self.context.get("_following_user_ids")
        if following_ids is None:
            following_ids = {
                str(user_id)
                for user_id in Follow.objects.filter(follower=user).values_list(
                    "following_id", flat=True
                )
            }
            self.context["_following_user_ids"] = following_ids

        return str(obj.author_id) in following_ids

    def get_media_type(self, obj):
        return "video" if obj.video_url else "photo"

    def get_likes_count(self, obj):
        return annotated_count(obj, "likes_count", related_name="likes")

    def get_comments_count(self, obj):
        return annotated_count(obj, "comments_count", related_name="comments")

    def get_is_liked(self, obj):
        return is_related_for_user(
            obj, self.context, relation_name="likes", cache_key="_liked_post_ids"
        )

    def get_reaction_counts(self, obj):
        counts = Counter(
            like.reaction_type or PostLike.REACTION_LOVE for like in obj.likes.all()
        )
        return [
            {"reaction": reaction, "count": counts[reaction]}
            for reaction in REACTION_ORDER
            if counts[reaction] > 0
        ]

    def get_is_saved(self, obj):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return False
        saved_ids = self.context.setdefault(
            "_saved_post_ids",
            set(
                SavedPost.objects.filter(user=user).values_list("post_id", flat=True)
            ),
        )
        return obj.id in saved_ids

    def get_my_reaction(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return None

        # Try to use annotated or cached value first
        # Views can prefetch this into context to avoid per-object DB queries
        liked_reaction = None
        cache = self.context.get("_my_reaction_by_post")
        if cache is not None:
            liked_reaction = cache.get(str(getattr(obj, "id", "")))

        if liked_reaction is not None:
            return liked_reaction

        reaction = (
            obj.likes.filter(user=request.user)
            .values_list("reaction_type", flat=True)
            .first()
        )
        return reaction or None


class PostCreateSerializer(serializers.ModelSerializer):
    photo_urls = serializers.ListField(
        child=serializers.URLField(), required=False, write_only=True
    )
    video_url = serializers.URLField(required=False, allow_null=True)

    class Meta:
        model = Post
        fields = ["caption", "photo_urls", "video_url"]

    def validate(self, attrs):
        photo_urls = attrs.get("photo_urls", [])
        video_url = attrs.get("video_url")

        if photo_urls and video_url:
            raise serializers.ValidationError(
                "A post can include photos or one video, not both."
            )

        return attrs

    def create(self, validated_data):
        photo_urls = validated_data.pop("photo_urls", [])
        post = Post.objects.create(**validated_data)

        for index, url in enumerate(photo_urls):
            PostPhoto.objects.create(post=post, image_url=url, order=index)

        return post
