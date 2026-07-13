from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db.models import Count, Q, Sum
from django.utils import timezone
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from payments.models import BoostPurchase, PaymentTransaction
from referrals.models import Referral
from chat.models import Message
from matches.models import Match
from campuses.models import Campus

User = get_user_model()


class AnalyticsOverviewView(APIView):
    """
    Admin-only analytics overview.
    """

    permission_classes = [IsAdminUser]

    @staticmethod
    def _range_start(days):
        return timezone.now() - timedelta(days=days)

    def get(self, request):
        now = timezone.now()

        # -------------------
        # Users
        # -------------------
        total_users = User.objects.count()
        new_7d = User.objects.filter(date_joined__gte=self._range_start(7)).count()
        new_30d = User.objects.filter(date_joined__gte=self._range_start(30)).count()

        verified_users = User.objects.filter(is_verified=True).count()

        premium_active = User.objects.filter(
            is_premium=True, subscription_ends_at__gt=now
        ).count()

        verified_rate = (verified_users / total_users * 100) if total_users else 0
        premium_rate_of_verified = (
            (premium_active / verified_users * 100) if verified_users else 0
        )

        # -------------------
        # Revenue (KES)
        # -------------------
        boost_rev_7d = (
            BoostPurchase.objects.filter(purchased_at__gte=self._range_start(7)).aggregate(
                s=Sum("amount")
            )["s"]
            or 0
        )

        boost_rev_30d = (
            BoostPurchase.objects.filter(purchased_at__gte=self._range_start(30)).aggregate(
                s=Sum("amount")
            )["s"]
            or 0
        )

        subs_rev_7d = (
            PaymentTransaction.objects.filter(
                status=PaymentTransaction.STATUS_SUCCESS,
                created_at__gte=self._range_start(7),
            ).aggregate(s=Sum("amount"))["s"]
            or 0
        )

        subs_rev_30d = (
            PaymentTransaction.objects.filter(
                status=PaymentTransaction.STATUS_SUCCESS,
                created_at__gte=self._range_start(30),
            ).aggregate(s=Sum("amount"))["s"]
            or 0
        )

        # -------------------
        # Engagement
        # -------------------
        matches_7d = Match.objects.filter(created_at__gte=self._range_start(7)).count()
        matches_30d = Match.objects.filter(created_at__gte=self._range_start(30)).count()

        messages_7d = Message.objects.filter(created_at__gte=self._range_start(7)).count()
        messages_30d = Message.objects.filter(created_at__gte=self._range_start(30)).count()

        referrals_7d = Referral.objects.filter(created_at__gte=self._range_start(7)).count()
        referrals_30d = Referral.objects.filter(
            created_at__gte=self._range_start(30)
        ).count()

        # -------------------
        # Top campuses + conversion by campus
        # -------------------
        campuses = (
            Campus.objects.filter(is_active=True)
            .annotate(
                users_total=Count("students", distinct=True),
                users_verified=Count(
                    "students", filter=Q(students__is_verified=True), distinct=True
                ),
                premium_active=Count(
                    "students",
                    filter=Q(
                        students__is_premium=True,
                        students__subscription_ends_at__gt=now,
                    ),
                    distinct=True,
                ),
            )
            .order_by("-users_total")[:10]
        )

        campus_rows = []
        for c in campuses:
            verified_rate_c = (
                (c.users_verified / c.users_total * 100) if c.users_total else 0
            )
            premium_rate_c = (
                (c.premium_active / c.users_verified * 100) if c.users_verified else 0
            )

            campus_rows.append(
                {
                    "campus": c.short_code,
                    "name": c.name,
                    "users_total": c.users_total,
                    "users_verified": c.users_verified,
                    "verified_rate_percent": round(verified_rate_c, 2),
                    "premium_active": c.premium_active,
                    "premium_rate_of_verified_percent": round(premium_rate_c, 2),
                }
            )

        return Response(
            {
                "users": {
                    "total": total_users,
                    "new_7d": new_7d,
                    "new_30d": new_30d,
                    "verified_total": verified_users,
                    "premium_active": premium_active,
                    "verified_rate_percent": round(verified_rate, 2),
                    "premium_rate_of_verified_percent": round(
                        premium_rate_of_verified, 2
                    ),
                },
                "revenue_kes": {
                    "boosts_7d": boost_rev_7d,
                    "boosts_30d": boost_rev_30d,
                    "subscriptions_7d": subs_rev_7d,
                    "subscriptions_30d": subs_rev_30d,
                    "total_7d": boost_rev_7d + subs_rev_7d,
                    "total_30d": boost_rev_30d + subs_rev_30d,
                },
                "engagement": {
                    "matches_7d": matches_7d,
                    "matches_30d": matches_30d,
                    "messages_7d": messages_7d,
                    "messages_30d": messages_30d,
                    "referrals_7d": referrals_7d,
                    "referrals_30d": referrals_30d,
                },
                "top_campuses": campus_rows,
            }
        )
