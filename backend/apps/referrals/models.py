import uuid
from datetime import timedelta

from django.db import models
from django.conf import settings
from django.utils import timezone


class ReferralCode(models.Model):
    """
    One code per user (referrer).
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="referral_code"
    )

    code = models.CharField(max_length=12, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.code} ({self.user_id})"


class Referral(models.Model):
    """
    One successful referral: referrer -> referred_user
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    referrer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="referrals_made"
    )
    referred_user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="referred_by"
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["referrer", "referred_user"], name="unique_referral_pair"),
        ]

    def __str__(self):
        return f"{self.referrer_id} -> {self.referred_user_id}"