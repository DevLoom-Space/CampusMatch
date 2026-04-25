from django.contrib import admin
from .models import BoostPurchase, SubscriptionPlan, PaymentTransaction


@admin.register(BoostPurchase)
class BoostPurchaseAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "amount",
        "is_premium_discount_applied",
        "purchased_at",
        "expires_at",
    )
    search_fields = ("user__email", "user__phone")


@admin.register(SubscriptionPlan)
class SubscriptionPlanAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "amount", "duration_days", "is_active")
    list_filter = ("is_active",)
    search_fields = ("code", "name")


@admin.register(PaymentTransaction)
class PaymentTransactionAdmin(admin.ModelAdmin):
    list_display = (
        "transaction_id",
        "tx_ref",
        "user",
        "amount",
        "currency",
        "status",
        "provider",
        "created_at",
        "updated_at",
        "verified_at",
    )
    list_filter = ("status", "provider")
    search_fields = (
        "tx_ref",
        "user__email",
        "user__phone",
        "phone_number",
        "transaction_id",
        "merchant_request_id",
        "checkout_request_id",
    )
