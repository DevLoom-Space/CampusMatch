from django.shortcuts import get_object_or_404
from django.conf import settings

from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from payments.utils import has_active_premium

from .models import Notification, UserBlock
from .push_serializers import (
    DeleteExpoPushTokenSerializer,
    SaveExpoPushTokenSerializer,
)
from .serializers import (
    BlockedUserSerializer,
    BlockUserSerializer,
    ConfirmPasswordResetSerializer,
    ChangePasswordSerializer,
    ConfirmSchoolEmailCodeSerializer,
    FeedbackSubmissionSerializer,
    GoogleAuthSerializer,
    LoginSerializer,
    MeSerializer,
    NotificationSerializer,
    PrivacySettingsSerializer,
    RegisterSerializer,
    RequestPasswordResetSerializer,
    ToggleIncognitoSerializer,
    VerifyPasswordResetCodeSerializer,
    VerifySchoolEmailSerializer,
)
from .throttles import (
    PasswordResetConfirmEmailThrottle,
    PasswordResetConfirmIPThrottle,
    PasswordResetRequestEmailThrottle,
    PasswordResetRequestIPThrottle,
    PasswordResetVerifyEmailThrottle,
    PasswordResetVerifyIPThrottle,
    VerifyEmailRequestUserThrottle,
    VerifyEmailRequestIPThrottle,
    VerifyEmailConfirmUserThrottle,
    VerifyEmailConfirmIPThrottle,
)


class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        payload = serializer.data
        verification_payload = serializer.context.get("verification_payload")
        if verification_payload:
            payload = {
                **payload,
                "verification_sent": True,
                "verification_email": verification_payload.get("school_email"),
                "expires_in_seconds": verification_payload.get("expires_in_seconds"),
                "resend_after_seconds": verification_payload.get(
                    "resend_after_seconds"
                ),
                "delivery_mode": verification_payload.get("delivery_mode"),
            }
            if settings.DEBUG and "console.EmailBackend" in settings.EMAIL_BACKEND:
                payload["debug_code"] = verification_payload.get("debug_code")
        else:
            payload = {
                **payload,
                "verification_sent": False,
                "verification_email": user.email,
            }

        return Response(payload, status=status.HTTP_201_CREATED)


class LoginView(generics.GenericAPIView):
    serializer_class = LoginSerializer
    permission_classes = [AllowAny]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(serializer.validated_data)


class GoogleAuthView(generics.GenericAPIView):
    serializer_class = GoogleAuthSerializer
    permission_classes = [AllowAny]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(serializer.validated_data)


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(MeSerializer(request.user).data)


class VerifySchoolEmailView(generics.GenericAPIView):
    serializer_class = VerifySchoolEmailSerializer
    permission_classes = [IsAuthenticated]
    throttle_classes = [VerifyEmailRequestUserThrottle, VerifyEmailRequestIPThrottle]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        payload = serializer.save()
        return Response(
            {
                "message": "Verification code sent.",
                "school_email": payload["school_email"],
                "expires_in_seconds": payload["expires_in_seconds"],
                "resend_after_seconds": payload.get("resend_after_seconds", 30),
                "delivery_mode": payload.get("delivery_mode", "email"),
                **(
                    {"debug_code": payload.get("debug_code")}
                    if settings.DEBUG
                    and "console.EmailBackend" in settings.EMAIL_BACKEND
                    else {}
                ),
            },
            status=status.HTTP_200_OK,
        )


class ConfirmSchoolEmailCodeView(generics.GenericAPIView):
    serializer_class = ConfirmSchoolEmailCodeSerializer
    permission_classes = [IsAuthenticated]
    throttle_classes = [VerifyEmailConfirmUserThrottle, VerifyEmailConfirmIPThrottle]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(
            {
                "message": "Verified successfully.",
                "campus": user.campus.short_code if user.campus else None,
                "campus_email": user.campus_email,
                "is_email_verified": user.is_email_verified,
                "is_verified": user.is_verified,
            },
            status=status.HTTP_200_OK,
        )


class RequestPasswordResetView(generics.GenericAPIView):
    serializer_class = RequestPasswordResetSerializer
    permission_classes = [AllowAny]
    throttle_classes = [
        PasswordResetRequestEmailThrottle,
        PasswordResetRequestIPThrottle,
    ]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = serializer.save()
        return Response(
            {
                "message": "If an account matches that email, we sent a reset code.",
                "email": payload["email"],
                "expires_in_seconds": payload["expires_in_seconds"],
                "resend_after_seconds": payload["resend_after_seconds"],
                "delivery_mode": payload["delivery_mode"],
                **(
                    {"debug_code": payload.get("debug_code")}
                    if settings.DEBUG
                    and "console.EmailBackend" in settings.EMAIL_BACKEND
                    else {}
                ),
            },
            status=status.HTTP_200_OK,
        )


class VerifyPasswordResetCodeView(generics.GenericAPIView):
    serializer_class = VerifyPasswordResetCodeSerializer
    permission_classes = [AllowAny]
    throttle_classes = [
        PasswordResetVerifyEmailThrottle,
        PasswordResetVerifyIPThrottle,
    ]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = serializer.save()
        return Response(
            {
                "message": "Password reset code verified.",
                "email": payload["email"],
                "reset_token": payload["reset_token"],
            },
            status=status.HTTP_200_OK,
        )


class ConfirmPasswordResetView(generics.GenericAPIView):
    serializer_class = ConfirmPasswordResetSerializer
    permission_classes = [AllowAny]
    throttle_classes = [
        PasswordResetConfirmEmailThrottle,
        PasswordResetConfirmIPThrottle,
    ]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(
            {
                "message": "Password updated successfully.",
            },
            status=status.HTTP_200_OK,
        )


class ChangePasswordView(generics.GenericAPIView):
    serializer_class = ChangePasswordSerializer
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(
            {"message": "Password updated successfully."},
            status=status.HTTP_200_OK,
        )


class BlockedUserListCreateView(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        blocked_users = UserBlock.objects.filter(blocker=request.user).select_related(
            "blocked_user",
            "blocked_user__profile",
        )
        serializer = BlockedUserSerializer(blocked_users, many=True)
        return Response({"results": serializer.data}, status=status.HTTP_200_OK)

    def post(self, request, *args, **kwargs):
        serializer = BlockUserSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        user_block = serializer.save()
        payload = BlockedUserSerializer(user_block).data
        return Response(payload, status=status.HTTP_201_CREATED)


class BlockedUserDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, block_id):
        user_block = get_object_or_404(
            UserBlock,
            id=block_id,
            blocker=request.user,
        )
        user_block.delete()
        return Response({"unblocked": True}, status=status.HTTP_200_OK)


class PrivacySettingsView(generics.GenericAPIView):
    serializer_class = PrivacySettingsSerializer
    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        serializer = self.get_serializer(request.user)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def patch(self, request, *args, **kwargs):
        serializer = self.get_serializer(
            request.user,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_200_OK)


class FeedbackSubmissionCreateView(generics.GenericAPIView):
    serializer_class = FeedbackSubmissionSerializer
    permission_classes = [IsAuthenticated]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        feedback_submission = serializer.save()
        return Response(
            {
                "message": "Thanks! Your feedback has been sent.",
                "id": str(feedback_submission.id),
                "status": feedback_submission.status,
            },
            status=status.HTTP_201_CREATED,
        )


class SaveExpoPushTokenView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = SaveExpoPushTokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        from .models import ExpoPushDevice

        token = serializer.validated_data["expo_push_token"].strip()
        device, _ = ExpoPushDevice.objects.update_or_create(
            token=token,
            defaults={
                "user": request.user,
                "device_id": serializer.validated_data.get("device_id", "").strip(),
                "platform": serializer.validated_data.get("platform", "android").strip().lower(),
                "is_active": True,
            },
        )
        user = request.user
        user.expo_push_token = token
        user.notifications_enabled = True
        user.save(update_fields=["expo_push_token", "notifications_enabled"])

        return Response({"saved": True, "device_id": str(device.id)})


class DeleteExpoPushTokenView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request):
        from .models import ExpoPushDevice

        serializer = DeleteExpoPushTokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        token = serializer.validated_data["expo_push_token"].strip()
        deleted, _ = ExpoPushDevice.objects.filter(
            user=request.user,
            token=token,
        ).delete()
        if request.user.expo_push_token == token:
            request.user.expo_push_token = ""
            request.user.save(update_fields=["expo_push_token"])
        return Response({"removed": bool(deleted)})


class ToggleIncognitoView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user

        # Optional: only premium can use incognito
        if not has_active_premium(user):
            raise PermissionDenied("Premium subscription required for Incognito Mode.")

        serializer = ToggleIncognitoSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        user.is_incognito = serializer.validated_data["is_incognito"]
        user.save(update_fields=["is_incognito"])

        return Response({"is_incognito": user.is_incognito})


class ListNotificationsView(APIView):
    permission_classes = [IsAuthenticated]

    def _can_view_profile_likes(self, user):
        from django.utils import timezone

        now = timezone.now()
        premium_ok = bool(
            user.is_premium
            and user.subscription_ends_at
            and user.subscription_ends_at > now
        )
        unlock_ok = bool(
            user.who_liked_unlock_until and user.who_liked_unlock_until > now
        )
        return premium_ok or unlock_ok

    def _basic_like_teaser(self, like_count, campus_hint=None):
        if like_count <= 1 and campus_hint:
            return f"👀 Someone from {campus_hint} liked your profile"
        if like_count <= 1:
            return "👀 Someone noticed you"

        variants = [
            f"👀 This and {like_count - 1} others liked your profile. Tap to see who.",
            "👀 You have been getting noticed lately",
            "👀 Your profile is catching attention",
            "Unlock likes and see who is into you",
        ]
        return variants[like_count % len(variants)]

    def get(self, request):
        notifs = Notification.objects.filter(recipient=request.user).select_related(
            "actor"
        )[:50]
        unread_count = Notification.objects.filter(
            recipient=request.user, is_read=False
        ).count()
        serializer = NotificationSerializer(
            notifs, many=True, context={"request": request}
        )
        results = list(serializer.data)

        if not self._can_view_profile_likes(request.user):
            like_results = [
                item
                for item in results
                if item.get("notification_type") in ("profile_like", "liked_you")
            ]
            if like_results:
                latest = like_results[0]
                like_count = len(like_results)
                unread_like_exists = any(
                    not item.get("is_read", True) for item in like_results
                )
                campus_hint = latest.get("actor_campus")

                aggregated_like = {
                    "id": "profile_like_aggregate",
                    "notification_type": "profile_like",
                    "is_read": not unread_like_exists,
                    "created_at": latest.get("created_at"),
                    "actor_id": None,
                    "actor_name": None,
                    "actor_avatar": None,
                    "actor_campus": campus_hint,
                    "metadata": {
                        "teaser": self._basic_like_teaser(like_count, campus_hint),
                    },
                    "status_id": None,
                    "status_owner_id": None,
                    "liker_user_id": None,
                    "notification_payload": {
                        "type": "profile_like",
                        "targetUserId": str(request.user.id),
                        "likerUserId": None,
                        "likerCampus": campus_hint,
                        "likerAvatar": None,
                        "isPremiumViewable": False,
                        "isAggregated": True,
                        "aggregatedLikeCount": like_count,
                    },
                }

                non_like_results = [
                    item
                    for item in results
                    if item.get("notification_type")
                    not in ("profile_like", "liked_you")
                ]
                results = [aggregated_like, *non_like_results]

        return Response({"results": results, "unread_count": unread_count})


class MarkNotificationsReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        from services import mark_notifications_read_for_user

        notification_ids = mark_notifications_read_for_user(request.user)
        return Response(
            {
                "marked_read": True,
                "notification_ids": notification_ids,
                "read_count": len(notification_ids),
            }
        )


class DeleteNotificationView(APIView):
    """DELETE /api/accounts/notifications/<id>/ — Remove a single notification."""

    permission_classes = [IsAuthenticated]

    def delete(self, request, notification_id):
        notification = get_object_or_404(
            Notification, id=notification_id, recipient=request.user
        )
        notification.delete()
        from services import broadcast_notification_deleted

        broadcast_notification_deleted(request.user, str(notification_id))
        return Response({"deleted": True}, status=status.HTTP_200_OK)


class ClearAllNotificationsView(APIView):
    """DELETE /api/accounts/notifications/ — Remove all notifications for the user."""

    permission_classes = [IsAuthenticated]

    def delete(self, request):
        deleted_count, _ = Notification.objects.filter(recipient=request.user).delete()
        if deleted_count:
            from services import broadcast_notifications_cleared

            broadcast_notifications_cleared(request.user)
        return Response({"deleted_count": deleted_count}, status=status.HTTP_200_OK)


class NotificationUnreadCountView(APIView):
    """GET /api/accounts/notifications/unread-count/ — Get unread notification count badge."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        from services import get_unread_count

        unread_count = get_unread_count(request.user)
        return Response({"unread_count": unread_count}, status=status.HTTP_200_OK)


class MarkSingleNotificationReadView(APIView):
    """POST /api/accounts/notifications/<id>/mark-read/ — Mark single notification as read."""

    permission_classes = [IsAuthenticated]

    def post(self, request, notification_id):
        from services import mark_notification_read

        notification = get_object_or_404(
            Notification, id=notification_id, recipient=request.user
        )
        mark_notification_read(notification)
        return Response(
            {
                "marked_read": True,
                "notification_id": str(notification.id),
                "is_read": notification.is_read,
            },
            status=status.HTTP_200_OK,
        )
