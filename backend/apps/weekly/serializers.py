from rest_framework import serializers
from accounts.privacy import can_view_last_seen, get_matched_user_ids
from .models import WeeklyDrop, WeeklyDropPick
from profiles.models import Profile
from profiles.media import get_primary_photo_url
from django.utils import timezone


class WeeklyPickProfileSerializer(serializers.ModelSerializer):
    user_id = serializers.CharField(read_only=True)
    username = serializers.CharField(source="user.username", read_only=True)
    display_handle = serializers.CharField(
        source="user.username", read_only=True, allow_null=True
    )
    campus = serializers.CharField(source="user.campus.short_code", read_only=True)
    primary_photo = serializers.SerializerMethodField()
    last_active_status = serializers.SerializerMethodField()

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
            "major",
            "year_of_study",
            "campus",
            "primary_photo",
            "last_active_status",
        )

    def get_primary_photo(self, obj):
        return get_primary_photo_url(obj)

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


class WeeklyDropResponseSerializer(serializers.Serializer):
    drop_id = serializers.UUIDField()
    starts_at = serializers.DateTimeField()
    ends_at = serializers.DateTimeField()
    results = serializers.ListField()
