from rest_framework import generics
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.exceptions import ValidationError
from django.core.files.storage import default_storage
from django.utils.text import get_valid_filename


from .models import Profile
from .serializers import ProfileSerializer, UsernameAvailabilitySerializer

from .models import Photo
from .serializers import PhotoSerializer
from .media import get_primary_photo_url
from utils.upload_validation import validate_profile_image_upload


class MyProfileView(generics.RetrieveUpdateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProfileSerializer

    def get_object(self):
        profile, created = Profile.objects.get_or_create(user=self.request.user)
        primary_photo_url = get_primary_photo_url(profile)
        if primary_photo_url and not profile.avatar_image_url:
            profile.avatar_image_url = primary_photo_url
            profile.save(update_fields=["avatar_image_url"])
        return profile


class UsernameAvailabilityView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        serializer = UsernameAvailabilitySerializer(
            data=request.query_params,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        return Response(serializer.get_payload(), status=status.HTTP_200_OK)


class MyPhotoListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = PhotoSerializer

    def get_queryset(self):
        return Photo.objects.filter(profile__user=self.request.user)

    def perform_create(self, serializer):
        profile, _ = Profile.objects.get_or_create(user=self.request.user)

        if serializer.validated_data.get("is_primary", False):
            # Unset existing primary photos
            Photo.objects.filter(profile=profile, is_primary=True).update(
                is_primary=False
            )

        photo = serializer.save(profile=profile)

        if photo.image_url and (photo.is_primary or not profile.avatar_image_url):
            profile.avatar_image_url = photo.image_url
            profile.save(update_fields=["avatar_image_url"])


class ProfilePhotoUploadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        uploaded_file = request.FILES.get("file")
        if not uploaded_file:
            return Response(
                {"error": "No file provided."}, status=status.HTTP_400_BAD_REQUEST
            )

        validate_profile_image_upload(uploaded_file)

        safe_name = get_valid_filename(uploaded_file.name or "profile-media")
        saved_path = default_storage.save(
            f"profile_uploads/{request.user.id}/{safe_name}", uploaded_file
        )
        file_url = request.build_absolute_uri(default_storage.url(saved_path))

        return Response(
            {
                "url": file_url,
                "name": uploaded_file.name,
                "size": getattr(uploaded_file, "size", None),
                "content_type": getattr(uploaded_file, "content_type", None),
            }
        )


class SkipProfileNudgeView(APIView):
    """Mark profile as incomplete and schedule a nudge 24 hours later."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        from django.utils import timezone
        from datetime import timedelta

        profile, _ = Profile.objects.get_or_create(user=request.user)
        # mark incomplete
        profile.is_complete = False
        profile.save(update_fields=["is_complete"])

        # schedule nudge 24 hours from now
        send_at = timezone.now() + timedelta(hours=24)
        from .models import ProfileNudge

        ProfileNudge.objects.create(profile=profile, send_at=send_at)

        return Response(
            {"ok": True, "scheduled_at": send_at.isoformat()}, status=status.HTTP_200_OK
        )
