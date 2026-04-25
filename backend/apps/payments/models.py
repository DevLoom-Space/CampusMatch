import uuid
from datetime import timedelta

from django.db import models
from django.conf import settings
from django.utils import timezone


class BoostPurchase(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="boost_purchases",
    )

    amount = models.PositiveIntegerField()  # store in KES
    is_premium_discount_applied = models.BooleanField(default=False)

    purchased_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()

    class Meta:
        ordering = ["-purchased_at"]

    def __str__(self):
        return f"Boost({self.user_id}) {self.amount}"

    @staticmethod
    def default_expires_at():
        return timezone.now() + timedelta(minutes=30)


class SubscriptionPlan(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    code = models.CharField(max_length=30, unique=True)  # monthly, semester
    name = models.CharField(max_length=50)
    amount = models.PositiveIntegerField()  # KES
    duration_days = models.PositiveIntegerField()  # e.g. 30 or 120
    is_active = models.BooleanField(default=True)

    def __str__(self):
        return f"{self.name} ({self.amount} KES)"


class PaymentTransaction(models.Model):
    STATUS_PENDING = "PENDING"
    STATUS_SUCCESS = "SUCCESS"
    STATUS_FAILED = "FAILED"

    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending"),
        (STATUS_SUCCESS, "Success"),
        (STATUS_FAILED, "Failed"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="transactions"
    )
    tx_ref = models.CharField(max_length=100, unique=True)
    provider = models.CharField(max_length=30, default="intasend")

    amount = models.PositiveIntegerField()
    currency = models.CharField(max_length=10, default="KES")

    phone_number = models.CharField(max_length=20, null=True, blank=True)
    transaction_id = models.CharField(
        max_length=120,
        null=True,
        blank=True,
        unique=True,
        db_index=True,
    )
    merchant_request_id = models.CharField(max_length=100, null=True, blank=True)
    checkout_request_id = models.CharField(max_length=100, null=True, blank=True)
    mpesa_receipt_number = models.CharField(max_length=100, null=True, blank=True)
    callback_payload = models.JSONField(default=dict, blank=True)
    raw_payload = models.JSONField(default=dict, blank=True)

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default=STATUS_PENDING,
    )

    plan = models.ForeignKey(
        SubscriptionPlan, on_delete=models.SET_NULL, null=True, blank=True
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    verified_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"{self.tx_ref} ({self.status})"
