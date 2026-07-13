from datetime import timedelta
from urllib.parse import quote

import secrets
import string

from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Referral, ReferralCode
from .serializers import ApplyReferralSerializer, MyReferralSerializer


TARGET = 3
REWARD_HOURS = 24
REFERRAL_DEEP_LINK_BASE = "campusmatch://signup"


class ReferralCodeService:
    @staticmethod
    def generate_referral_code(length: int = 10):
        alphabet = string.ascii_uppercase + string.digits
        return "".join(secrets.choice(alphabet) for _ in range(length))

    @classmethod
    def get_or_create_for_user(cls, user):
        existing = ReferralCode.objects.filter(user=user).first()
        if existing:
            return existing

        code = cls.generate_referral_code()
        while ReferralCode.objects.filter(code=code).exists():
            code = cls.generate_referral_code()

        return ReferralCode.objects.create(user=user, code=code)


class MyReferralView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        ref_code = ReferralCodeService.get_or_create_for_user(user)
        code = ref_code.code

        referrals_count = Referral.objects.filter(referrer=user).count()
        needed = max(0, TARGET - referrals_count)
        share_url = f"{REFERRAL_DEEP_LINK_BASE}?ref={quote(code)}"

        unlocked = bool(user.is_premium) or bool(
            user.who_liked_unlock_until and user.who_liked_unlock_until > timezone.now()
        )

        share_message = (
            f"Bring your campus circle onto CampusMatch with me. "
            f"Use my referral code {code} when you sign up, or jump in here: {share_url}"
        )

        payload = {
            "code": code,
            "referrals_count": referrals_count,
            "who_liked_unlocked": unlocked,
            "who_liked_unlock_until": user.who_liked_unlock_until,
            "target_referrals": TARGET,
            "needed_for_reward": needed,
            "reward_hours": REWARD_HOURS,
            "share_message": share_message,
            "share_url": share_url,
        }

        return Response(MyReferralSerializer(payload).data)


class ApplyReferralCodeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user

        # already referred?
        if hasattr(user, "referred_by"):
            raise ValidationError("Referral code already applied to this account.")

        serializer = ApplyReferralSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        code = serializer.validated_data["code"].strip().upper()

        referrer_code = ReferralCode.objects.filter(code=code).select_related("user").first()
        if not referrer_code:
            raise ValidationError("Invalid referral code.")

        if referrer_code.user_id == user.id:
            raise ValidationError("You cannot use your own referral code.")

        _, created = Referral.objects.get_or_create(
            referrer=referrer_code.user,
            referred_user=user,
        )

        if not created:
            return Response({"applied": True, "message": "Referral already linked."})

        # reward after 3 referrals
        ref_count = Referral.objects.filter(referrer=referrer_code.user).count()
        if ref_count >= 3:
            referrer = referrer_code.user
            referrer.who_liked_unlock_until = timezone.now() + timedelta(hours=24)
            referrer.save(update_fields=["who_liked_unlock_until"])

        return Response({"applied": True})
