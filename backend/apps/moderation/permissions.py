from django.utils import timezone
from rest_framework.permissions import BasePermission
from .models import UserBan


class NotBanned(BasePermission):
    message = "Your account has been restricted."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return True  # let IsAuthenticated handle auth

        ban = UserBan.objects.filter(user=user, is_active=True).first()
        if not ban:
            return True

        # Permanent ban
        if ban.expires_at is None:
            return False

        # Temporary ban expired
        if ban.expires_at <= timezone.now():
            ban.is_active = False
            ban.save(update_fields=["is_active"])
            return True

        return False