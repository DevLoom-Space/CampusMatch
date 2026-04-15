from django.utils import timezone
from rest_framework.permissions import BasePermission


class HasActivePremium(BasePermission):
    """
    Allows only users with active premium subscription.
    """
    message = "Premium subscription required."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False

        now = timezone.now()
        return bool(
            user.is_premium and user.subscription_ends_at and user.subscription_ends_at > now
        )


class CanSeeWhoLiked(BasePermission):
    """
    Premium OR referral unlock window.
    """
    message = "Upgrade to Premium to see who liked you."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False

        now = timezone.now()

        premium_ok = bool(user.is_premium and user.subscription_ends_at and user.subscription_ends_at > now)
        unlock_ok = bool(user.who_liked_unlock_until and user.who_liked_unlock_until > now)

        return premium_ok or unlock_ok