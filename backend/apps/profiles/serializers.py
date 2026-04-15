from rest_framework import serializers
from .models import Profile
from .models import Photo
from .media import get_primary_photo_url, get_valid_media_url

from accounts.usernames import suggest_usernames, validate_username_value
from accounts.models import User


class ProfileSerializer(serializers.ModelSerializer):
    user_id = serializers.SerializerMethodField()
    username = serializers.CharField(source="user.username", required=False)
    display_handle = serializers.SerializerMethodField()
    photos = serializers.SerializerMethodField()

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
            "looking_for_gender",
            "major",
            "year_of_study",
            "interests",
            "hobbies",
            "height_cm",
            "avatar_image_url",
            "cover_image_url",
            "photos",
            "last_active_at",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")

    def get_user_id(self, obj):
        return str(obj.user_id)

    def get_display_handle(self, obj):
        return f"@{obj.user.username}" if getattr(obj.user, "username", None) else None

    def get_photos(self, obj):
        photos = []
        for photo in obj.photos.all():
            valid_image_url = get_valid_media_url(photo.image_url)
            if not valid_image_url:
                continue
            photos.append(
                {
                    "id": str(photo.id),
                    "image_url": valid_image_url,
                    "is_primary": photo.is_primary,
                    "created_at": photo.created_at,
                }
            )

        if photos:
            return photos

        avatar_url = get_primary_photo_url(obj)
        if not avatar_url:
            return []

        return [
            {
                "id": f"avatar-fallback-{obj.id}",
                "image_url": avatar_url,
                "is_primary": True,
                "created_at": obj.updated_at,
            }
        ]

    def validate_username(self, value):
        normalized = validate_username_value(value)
        user = getattr(self.instance, "user", None)
        if User.objects.filter(username__iexact=normalized).exclude(
            id=getattr(user, "id", None)
        ).exists():
            raise serializers.ValidationError("That username is already taken.")
        return normalized

    def validate_gender(self, value):
        normalized = str(value or "").strip().lower()
        if not normalized:
            return ""
        if normalized not in {"male", "female"}:
            raise serializers.ValidationError("Select either male or female.")
        return normalized

    def validate(self, attrs):
        profile = self.instance
        if not profile:
            return attrs

        required_fields = (
            "full_name",
            "date_of_birth",
            "year_of_study",
            "major",
            "interests",
            "hobbies",
            "height_cm",
        )

        resulting_values = {
            field: attrs.get(field, getattr(profile, field, None))
            for field in required_fields
        }

        has_required_profile_details = bool(
            str(resulting_values.get("full_name") or "").strip()
            and resulting_values.get("date_of_birth")
            and str(resulting_values.get("year_of_study") or "").strip()
            and str(resulting_values.get("major") or "").strip()
            and str(resulting_values.get("interests") or "").strip()
            and str(resulting_values.get("hobbies") or "").strip()
            and resulting_values.get("height_cm")
        )

        if not has_required_profile_details:
            return attrs

        has_photo = (
            profile.photos.exists()
            or bool(attrs.get("avatar_image_url"))
            or bool(getattr(profile, "avatar_image_url", ""))
        )
        if not has_photo:
            raise serializers.ValidationError(
                {"detail": "Add a profile photo to continue."}
            )

        return attrs

    def update(self, instance, validated_data):
        user_data = validated_data.pop("user", {})
        username = user_data.get("username")

        if username is not None and instance.user.username != username:
            instance.user.username = username
            instance.user.save(update_fields=["username"])

        updated_instance = super().update(instance, validated_data)

        avatar_url = (validated_data.get("avatar_image_url") or "").strip()
        if avatar_url:
            primary_photo = (
                updated_instance.photos.filter(is_primary=True).first()
                or updated_instance.photos.first()
            )
            if primary_photo:
                if primary_photo.image_url != avatar_url:
                    primary_photo.image_url = avatar_url
                    primary_photo.save(update_fields=["image_url"])
            else:
                Photo.objects.create(
                    profile=updated_instance,
                    image_url=avatar_url,
                    is_primary=True,
                )

        return updated_instance

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["avatar_image_url"] = get_primary_photo_url(instance)
        return data


class UsernameAvailabilitySerializer(serializers.Serializer):
    username = serializers.CharField(max_length=24)

    def validate_username(self, value):
        return validate_username_value(value)

    def get_payload(self):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        current_user_id = user.id if getattr(user, "is_authenticated", False) else None
        normalized = self.validated_data["username"]
        current_username = (
            getattr(user, "username", None).lower()
            if getattr(user, "is_authenticated", False) and getattr(user, "username", None)
            else None
        )
        taken_by_other = User.objects.filter(username__iexact=normalized)
        if current_user_id:
            taken_by_other = taken_by_other.exclude(id=current_user_id)

        available = not taken_by_other.exists()
        suggestions = []
        if not available:
            full_name = None
            email = None
            phone = None
            if getattr(user, "is_authenticated", False):
                full_name = getattr(getattr(user, "profile", None), "full_name", None)
                email = getattr(user, "email", None)
                phone = getattr(user, "phone", None)

            suggestions = suggest_usernames(
                User,
                desired_username=normalized,
                full_name=full_name,
                email=email,
                phone=phone,
                exclude_user_id=current_user_id,
            )

        return {
            "username": normalized,
            "display_handle": f"@{normalized}",
            "available": available,
            "is_current_user": bool(current_username and current_username == normalized),
            "suggestions": suggestions,
        }


class PhotoSerializer(serializers.ModelSerializer):
    class Meta:
        model = Photo
        fields = (
            "id",
            "image_url",
            "is_primary",
            "created_at",
        )
        read_only_fields = ("id", "created_at")
