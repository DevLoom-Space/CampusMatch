from django.utils import timezone
from rest_framework import serializers

from accounts.privacy import can_view_last_seen, get_matched_user_ids
from profiles.models import Profile
from profiles.media import get_primary_photo_url
from .models import Follow


class FollowSerializer(serializers.ModelSerializer):
    class Meta:
        model = Follow
        fields = ["id", "created_at"]


class DiscoveryProfileSerializer(serializers.ModelSerializer):
    user_id = serializers.SerializerMethodField()
    username = serializers.SerializerMethodField()
    display_handle = serializers.SerializerMethodField()
    campus = serializers.SerializerMethodField()
    primary_photo = serializers.SerializerMethodField()
    age = serializers.SerializerMethodField()
    distance_km = serializers.SerializerMethodField()
    last_active_status = serializers.SerializerMethodField()
    follows_me = serializers.SerializerMethodField()
    is_following = serializers.SerializerMethodField()
    is_verified = serializers.SerializerMethodField()
    is_premium = serializers.SerializerMethodField()
    is_same_campus = serializers.SerializerMethodField()
    is_related_campus = serializers.SerializerMethodField()
    is_same_major = serializers.SerializerMethodField()
    is_same_year = serializers.SerializerMethodField()
    recommendation_score = serializers.IntegerField(read_only=True)
    recommendation_reason = serializers.CharField(read_only=True)

    class Meta:
        model = Profile
        fields = (
            "id",
            "user_id",
            "username",
            "display_handle",
            "full_name",
            "bio",
            "gender",
            "date_of_birth",
            "age",
            "major",
            "year_of_study",
            "campus",
            "primary_photo",
            "distance_km",
            "last_active_status",
            "follows_me",
            "is_following",
            "is_verified",
            "is_premium",
            "is_same_campus",
            "is_related_campus",
            "is_same_major",
            "is_same_year",
            "recommendation_score",
            "recommendation_reason",
        )

    def get_user_id(self, obj):
        return str(obj.user_id)

    def get_username(self, obj):
        return getattr(obj.user, "username", None)

    def get_display_handle(self, obj):
        return f"@{obj.user.username}" if getattr(obj.user, "username", None) else None

    def get_campus(self, obj):
        return obj.user.campus.short_code if obj.user.campus else None

    def get_primary_photo(self, obj):
        return get_primary_photo_url(obj)

    def get_age(self, obj):
        if not obj.date_of_birth:
            return None

        today = timezone.localdate()
        dob = obj.date_of_birth

        return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))

    def get_distance_km(self, obj):
        return None

    def get_last_active_status(self, obj):
        request = self.context.get("request")
        viewer = getattr(request, "user", None)
        matched_user_ids = self.context.get("_matched_user_ids")
        if matched_user_ids is None and viewer and getattr(viewer, "is_authenticated", False):
            matched_user_ids = get_matched_user_ids(viewer)
            self.context["_matched_user_ids"] = matched_user_ids

        if not can_view_last_seen(
            viewer,
            obj.user,
            matched_user_ids=matched_user_ids,
        ):
            return None

        if not obj.last_active_at:
            return "Not active recently"

        now = timezone.now()
        delta = now - obj.last_active_at

        if delta.total_seconds() < 300:
            return "Active now"
        elif delta.total_seconds() < 3600:
            minutes = int(delta.total_seconds() // 60)
            return f"Active {minutes} min ago"
        elif delta.total_seconds() < 86400:
            hours = int(delta.total_seconds() // 3600)
            return f"Active {hours} hr ago"
        else:
            days = delta.days
            return f"Active {days} day ago" if days == 1 else f"Active {days} days ago"

    def get_follows_me(self, obj):
        annotated = getattr(obj, "follows_me", None)
        if annotated is not None:
            return bool(annotated)

        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return False
        return Follow.objects.filter(follower=obj.user, following=user).exists()

    def get_is_verified(self, obj):
        return getattr(obj.user, "is_verified", False)

    def get_is_premium(self, obj):
        return getattr(obj.user, "is_premium", False)

    def _get_annotation_flag(self, obj, field_name):
        return bool(getattr(obj, field_name, False))

    def get_is_same_campus(self, obj):
        return self._get_annotation_flag(obj, "is_same_campus")

    def get_is_related_campus(self, obj):
        return self._get_annotation_flag(obj, "is_related_campus")

    def get_is_same_major(self, obj):
        return self._get_annotation_flag(obj, "same_major_score")

    def get_is_same_year(self, obj):
        return self._get_annotation_flag(obj, "same_year_score")

    def get_is_following(self, obj):
        annotated = getattr(obj, "is_following", None)
        if annotated is not None:
            return bool(annotated)

        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return False
        return Follow.objects.filter(follower=user, following=obj.user).exists()


class PeopleSearchResultSerializer(serializers.ModelSerializer):
    user_id = serializers.SerializerMethodField()
    username = serializers.SerializerMethodField()
    display_handle = serializers.SerializerMethodField()
    display_name = serializers.SerializerMethodField()
    campus = serializers.SerializerMethodField()
    campus_name = serializers.SerializerMethodField()
    primary_photo = serializers.SerializerMethodField()
    follows_me = serializers.SerializerMethodField()
    is_following = serializers.SerializerMethodField()
    is_matched = serializers.SerializerMethodField()
    is_verified = serializers.SerializerMethodField()
    is_premium = serializers.SerializerMethodField()
    is_same_campus = serializers.SerializerMethodField()

    class Meta:
        model = Profile
        fields = (
            "id",
            "user_id",
            "display_name",
            "full_name",
            "username",
            "display_handle",
            "campus",
            "campus_name",
            "primary_photo",
            "follows_me",
            "is_following",
            "is_matched",
            "is_verified",
            "is_premium",
            "is_same_campus",
        )

    def get_user_id(self, obj):
        return str(obj.user_id)

    def get_username(self, obj):
        return getattr(obj.user, "username", None)

    def get_display_handle(self, obj):
        username = getattr(obj.user, "username", None)
        return f"@{username}" if username else None

    def get_display_name(self, obj):
        name = (obj.full_name or "").strip()
        if name:
            return name
        return getattr(obj.user, "username", None) or "CampusMatch Member"

    def get_campus(self, obj):
        return obj.user.campus.short_code if obj.user.campus else None

    def get_campus_name(self, obj):
        return obj.user.campus.name if obj.user.campus else None

    def get_primary_photo(self, obj):
        return get_primary_photo_url(obj)

    def _get_annotation_flag(self, obj, field_name):
        return bool(getattr(obj, field_name, False))

    def get_is_same_campus(self, obj):
        return self._get_annotation_flag(obj, "is_same_campus")

    def get_follows_me(self, obj):
        annotated = getattr(obj, "follows_me", None)
        if annotated is not None:
            return bool(annotated)

        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return False
        return Follow.objects.filter(follower=obj.user, following=user).exists()

    def get_is_following(self, obj):
        annotated = getattr(obj, "is_following", None)
        if annotated is not None:
            return bool(annotated)

        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return False
        return Follow.objects.filter(follower=user, following=obj.user).exists()

    def get_is_matched(self, obj):
        return self._get_annotation_flag(obj, "is_matched")

    def get_is_verified(self, obj):
        return getattr(obj.user, "is_verified", False)

    def get_is_premium(self, obj):
        return getattr(obj.user, "is_premium", False)


class PublicProfileSerializer(serializers.ModelSerializer):
    user_id = serializers.SerializerMethodField()
    username = serializers.SerializerMethodField()
    display_handle = serializers.SerializerMethodField()
    campus = serializers.SerializerMethodField()
    primary_photo = serializers.SerializerMethodField()
    cover_image_url = serializers.CharField(read_only=True)
    photos = serializers.SerializerMethodField()
    followers_count = serializers.SerializerMethodField()
    following_count = serializers.SerializerMethodField()
    photos_count = serializers.SerializerMethodField()
    posts_count = serializers.SerializerMethodField()
    age = serializers.SerializerMethodField()
    distance_km = serializers.SerializerMethodField()
    last_active_status = serializers.SerializerMethodField()
    is_verified = serializers.SerializerMethodField()
    is_premium = serializers.SerializerMethodField()

    class Meta:
        model = Profile
        fields = (
            "id",
            "user_id",
            "username",
            "display_handle",
            "full_name",
            "bio",
            "gender",
            "date_of_birth",
            "age",
            "major",
            "year_of_study",
            "campus",
            "primary_photo",
            "cover_image_url",
            "photos",
            "followers_count",
            "following_count",
            "photos_count",
            "posts_count",
            "distance_km",
            "last_active_status",
            "is_verified",
            "is_premium",
        )

    def get_user_id(self, obj):
        return str(obj.user_id)

    def get_username(self, obj):
        return getattr(obj.user, "username", None)

    def get_display_handle(self, obj):
        return f"@{obj.user.username}" if getattr(obj.user, "username", None) else None

    def get_campus(self, obj):
        return obj.user.campus.short_code if obj.user.campus else None

    def get_primary_photo(self, obj):
        return get_primary_photo_url(obj)

    def get_photos(self, obj):
        primary_photo = obj.photos.filter(is_primary=True).first()
        photos = []

        if primary_photo and primary_photo.image_url:
            photos.append(primary_photo.image_url)

        photos.extend(
            photo.image_url
            for photo in obj.photos.all()
            if not primary_photo or photo.id != primary_photo.id
        )

        if photos:
            return photos

        avatar_url = self.get_primary_photo(obj)
        return [avatar_url] if avatar_url else []

    def get_followers_count(self, obj):
        return Follow.objects.filter(following=obj.user).count()

    def get_following_count(self, obj):
        return Follow.objects.filter(follower=obj.user).count()

    def get_photos_count(self, obj):
        count = obj.photos.count()
        if count:
            return count
        return 1 if get_primary_photo_url(obj) else 0

    def get_posts_count(self, obj):
        return obj.user.posts.count()

    def get_age(self, obj):
        if not obj.date_of_birth:
            return None

        today = timezone.localdate()
        dob = obj.date_of_birth

        return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))

    def get_distance_km(self, obj):
        return None

    def get_last_active_status(self, obj):
        request = self.context.get("request")
        viewer = getattr(request, "user", None)
        matched_user_ids = self.context.get("_matched_user_ids")
        if matched_user_ids is None and viewer and getattr(viewer, "is_authenticated", False):
            matched_user_ids = get_matched_user_ids(viewer)
            self.context["_matched_user_ids"] = matched_user_ids

        if not can_view_last_seen(
            viewer,
            obj.user,
            matched_user_ids=matched_user_ids,
        ):
            return None

        if not obj.last_active_at:
            return "Not active recently"

        now = timezone.now()
        delta = now - obj.last_active_at

        if delta.total_seconds() < 300:
            return "Active now"
        elif delta.total_seconds() < 3600:
            minutes = int(delta.total_seconds() // 60)
            return f"Active {minutes} min ago"
        elif delta.total_seconds() < 86400:
            hours = int(delta.total_seconds() // 3600)
            return f"Active {hours} hr ago"
        else:
            days = delta.days
            return f"Active {days} day ago" if days == 1 else f"Active {days} days ago"

    def get_is_verified(self, obj):
        return getattr(obj.user, "is_verified", False)

    def get_is_premium(self, obj):
        return getattr(obj.user, "is_premium", False)
