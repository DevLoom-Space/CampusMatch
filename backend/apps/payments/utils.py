from django.utils import timezone


def has_active_premium(user) -> bool:
    if not user or not user.is_authenticated:
        return False
    now = timezone.now()
    return bool(user.is_premium and user.subscription_ends_at and user.subscription_ends_at > now)