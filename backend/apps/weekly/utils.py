from django.utils import timezone
from .models import WeeklyDrop


def get_active_drop_for_user(user):
    if not user.campus:
        return None

    now = timezone.now()
    return WeeklyDrop.objects.filter(
        campus=user.campus,
        starts_at__lte=now,
        ends_at__gte=now
    ).order_by("-starts_at").first()