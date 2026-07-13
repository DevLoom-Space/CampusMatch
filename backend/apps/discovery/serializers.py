from django.utils import timezone
from django.core.cache import cache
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
    user_id = serializers.CharField(read_only=True)
    username = serializers.CharField(source="user.username", read_only=True)
    display_handle = serializers.CharField(
        source="user.username", read_only=True, allow_null=True
    )
    campus = serializers.CharField(source="user.campus.short_code", read_only=True)
    primary_photo = serializers.SerializerMethodField()
    age = serializers.SerializerMethodField()
    distance_km = serializers.SerializerMethodField()
    last_active_status = serializers.SerializerMethodField()
    follows_me = serializers.SerializerMethodField()
    is_following = serializers.SerializerMethodField()
    is_verified = serializers.BooleanField(
        source="user.is_verified", read_only=True, default=False
    )
    is_premium = serializers.BooleanField(
        source="user.is_premium", read_only=True, default=False
    )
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

    def get_primary_photo(self, obj):
        return get_primary_photo_url(obj)

    def get_campus(self, obj):
        try:
            return obj.user.campus.short_code if obj.user and obj.user.campus else None
        except Exception:
            return None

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
        if (
            matched_user_ids is None
            and viewer
            and getattr(viewer, "is_authenticated", False)
        ):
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
    user_id = serializers.CharField(read_only=True)
    username = serializers.CharField(source="user.username", read_only=True)
    display_handle = serializers.CharField(
        source="user.username", read_only=True, allow_null=True
    )
    display_name = serializers.SerializerMethodField()
    campus = serializers.CharField(source="user.campus.short_code", read_only=True)
    campus_name = serializers.CharField(
        source="user.campus.name", read_only=True, allow_null=True
    )
    primary_photo = serializers.SerializerMethodField()
    follows_me = serializers.SerializerMethodField()
    is_following = serializers.SerializerMethodField()
    is_matched = serializers.SerializerMethodField()
    is_verified = serializers.BooleanField(
        source="user.is_verified", read_only=True, default=False
    )
    is_premium = serializers.BooleanField(
        source="user.is_premium", read_only=True, default=False
    )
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

    def get_display_name(self, obj):
        name = (obj.full_name or "").strip()
        if name:
            return name
        return getattr(obj.user, "username", None) or "CampusMatch Member"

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


class PublicProfileSerializer(serializers.ModelSerializer):
    user_id = serializers.CharField(read_only=True)
    username = serializers.CharField(source="user.username", read_only=True)
    display_handle = serializers.CharField(
        source="user.username", read_only=True, allow_null=True
    )
    campus = serializers.SerializerMethodField()
    primary_photo = serializers.SerializerMethodField()
    cover_image_url = serializers.CharField(read_only=True)
    photos = serializers.SerializerMethodField()
    followers_count = serializers.SerializerMethodField()
    following_count = serializers.SerializerMethodField()
    mutual_count = serializers.SerializerMethodField()
    mutuals = serializers.SerializerMethodField()
    photos_count = serializers.SerializerMethodField()
    posts_count = serializers.SerializerMethodField()
    age = serializers.SerializerMethodField()
    distance_km = serializers.SerializerMethodField()
    last_active_status = serializers.SerializerMethodField()
    is_verified = serializers.BooleanField(
        source="user.is_verified", read_only=True, default=False
    )
    is_premium = serializers.BooleanField(
        source="user.is_premium", read_only=True, default=False
    )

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
            "mutual_count",
            "mutuals",
            "photos_count",
            "posts_count",
            "distance_km",
            "last_active_status",
            "is_verified",
            "is_premium",
        )

    def get_primary_photo(self, obj):
        return get_primary_photo_url(obj)

    def get_campus(self, obj):
        try:
            return obj.user.campus.short_code if obj.user and obj.user.campus else None
        except Exception:
            return None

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
        annotated = getattr(obj, "followers_count", None) or getattr(
            obj, "followers_count_annotated", None
        )
        if annotated is not None:
            try:
                return int(annotated)
            except Exception:
                pass
        return Follow.objects.filter(following=obj.user).count()

    def get_following_count(self, obj):
        annotated = getattr(obj, "following_count", None) or getattr(
            obj, "following_count_annotated", None
        )
        if annotated is not None:
            try:
                return int(annotated)
            except Exception:
                pass
        return Follow.objects.filter(follower=obj.user).count()

    def _get_mutual_connections_queryset(self, obj):
        request = self.context.get("request")
        viewer = getattr(request, "user", None)
        if not viewer or not getattr(viewer, "is_authenticated", False):
            return Follow.objects.none()

        cache_key = "_mutual_connections_queryset"
        cached = self.context.get(cache_key)
        if cached is not None:
            cached_user_id = self.context.get("_mutual_connections_user_id")
            if cached_user_id == str(obj.user_id):
                return cached

        viewer_following_ids = Follow.objects.filter(follower=viewer).values_list(
            "following_id", flat=True
        )
        queryset = (
            Follow.objects.filter(
                following=obj.user, follower_id__in=viewer_following_ids
            )
            .select_related("follower", "follower__profile")
            .order_by("-created_at")
        )
        self.context[cache_key] = queryset
        self.context["_mutual_connections_user_id"] = str(obj.user_id)
        return queryset

    def _mutuals_cache_key(self, obj):
        request = self.context.get("request")
        viewer = getattr(request, "user", None)
        if not viewer or not getattr(viewer, "is_authenticated", False):
            return None
        # Include version in cache key so cache invalidation via version bump works
        target_version = cache.get(f"mutuals:v:{str(obj.user_id)}") or 0
        viewer_version = cache.get(f"mutuals:v:{str(viewer.id)}") or 0
        return f"public_profile:mutuals:{str(obj.user_id)}:{str(viewer.id)}:v{target_version}:{viewer_version}"

    def get_mutual_count(self, obj):
        cache_key = self._mutuals_cache_key(obj)
        if cache_key:
            cached = cache.get(cache_key)
            if cached is not None and isinstance(cached, dict) and "count" in cached:
                return cached.get("count", 0)

        count = self._get_mutual_connections_queryset(obj).count()
        if cache_key:
            # store count; mutuals list may be set by get_mutuals
            cache.set(cache_key, {"count": count, "mutuals": None}, 30)
        return count

    def get_mutuals(self, obj):
        cache_key = self._mutuals_cache_key(obj)
        if cache_key:
            cached = cache.get(cache_key)
            if (
                cached is not None
                and isinstance(cached, dict)
                and cached.get("mutuals") is not None
            ):
                return cached.get("mutuals")

        mutuals = []
        for follow in self._get_mutual_connections_queryset(obj)[:3]:
            follower = follow.follower
            profile = getattr(follower, "profile", None)
            mutuals.append(
                {
                    "id": str(follower.id),
                    "username": follower.username,
                    "full_name": (profile.full_name if profile else None)
                    or follower.username
                    or "CampusMatch Member",
                    "avatar": get_primary_photo_url(profile) if profile else None,
                }
            )

        if cache_key:
            cache.set(cache_key, {"count": len(mutuals), "mutuals": mutuals}, 30)

        return mutuals

    def get_photos_count(self, obj):
        annotated = getattr(obj, "photos_count", None) or getattr(
            obj, "photos_count_annotated", None
        )
        if annotated is not None:
            try:
                return int(annotated)
            except Exception:
                pass
        count = obj.photos.count()
        if count:
            return count
        return 1 if get_primary_photo_url(obj) else 0

    def get_posts_count(self, obj):
        annotated = getattr(obj, "posts_count", None) or getattr(
            obj, "posts_count_annotated", None
        )
        if annotated is not None:
            try:
                return int(annotated)
            except Exception:
                pass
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
        if (
            matched_user_ids is None
            and viewer
            and getattr(viewer, "is_authenticated", False)
        ):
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
