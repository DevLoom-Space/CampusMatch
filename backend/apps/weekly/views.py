from django.utils import timezone
from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.exceptions import PermissionDenied

from .models import WeeklyDrop, WeeklyDropPick
from .serializers import WeeklyPickProfileSerializer
from profiles.models import Profile


class CurrentWeeklyDropView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        if not user.is_verified or not user.campus:
            raise PermissionDenied("Verify your campus email to access weekly matches.")

        now = timezone.now()

        drop = WeeklyDrop.objects.filter(
            campus=user.campus,
            starts_at__lte=now,
            ends_at__gte=now
        ).order_by("-starts_at").first()

        if not drop:
            return Response({
                "active": False,
                "message": "No active weekly match drop right now.",
                "count": 0,
                "next": None,
                "previous": None,
                "results": [],
            })

        picks = WeeklyDropPick.objects.filter(
            drop=drop,
            user=user
        ).select_related("picked_user").order_by("rank")

        profiles = Profile.objects.filter(
            user__in=[p.picked_user for p in picks]
        ).select_related("user")

        profile_map = {str(p.user_id): p for p in profiles}

        results = []
        for pick in picks:
            prof = profile_map.get(str(pick.picked_user_id))
            if not prof:
                continue

            profile_data = WeeklyPickProfileSerializer(
                prof,
                context={"request": request},
            ).data
            profile_data["rank"] = pick.rank
            profile_data["action"] = pick.action
            profile_data["acted_at"] = pick.acted_at

            results.append(profile_data)

        return Response({
            "active": True,
            "drop_id": str(drop.id),
            "starts_at": drop.starts_at,
            "ends_at": drop.ends_at,
            "count": len(results),
            "next": None,
            "previous": None,
            "results": results,
        })
