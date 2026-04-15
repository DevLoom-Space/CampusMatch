import uuid
from datetime import timedelta

from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import BoostPurchase, PaymentTransaction, SubscriptionPlan
from .serializers import InitiateSubscriptionSerializer
from .services.daraja import DarajaClient, format_phone_number


BASE_BOOST_PRICE = 149
BOOST_DURATION_MINUTES = 30
MAX_BOOSTS_PER_24H = 2


def _send_subscription_email(user, plan: SubscriptionPlan, receipt: str | None = None):
    email_address = getattr(user, "email", None)
    if not email_address:
        return

    subject = "Your CampusMatch subscription is active"
    body_lines = [
        f"Hi {getattr(user, 'username', None) or 'there'},",
        "",
        f"Your CampusMatch Premium subscription is now active for {plan.duration_days} days.",
        f"Plan: {plan.name}",
        f"Amount: KES {plan.amount}",
    ]
    if receipt:
        body_lines.append(f"M-Pesa receipt: {receipt}")
    body_lines.extend(
        [
            "",
            "Enjoy the upgrade.",
            "CampusMatch",
        ]
    )

    try:
        send_mail(
            subject=subject,
            message="\n".join(body_lines),
            from_email=getattr(settings, "DEFAULT_FROM_EMAIL", None),
            recipient_list=[email_address],
            fail_silently=True,
        )
    except Exception:
        pass


def _activate_subscription(transaction_record: PaymentTransaction):
    plan = transaction_record.plan
    user = transaction_record.user
    now = timezone.now()

    base = (
        user.subscription_ends_at
        if user.subscription_ends_at and user.subscription_ends_at > now
        else now
    )
    user.is_premium = True
    user.subscription_ends_at = base + timedelta(days=plan.duration_days)
    user.save(update_fields=["is_premium", "subscription_ends_at"])

    _send_subscription_email(
        user, plan, receipt=transaction_record.mpesa_receipt_number
    )


class PurchaseBoostView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        now = timezone.now()

        with transaction.atomic():
            twenty_four_hours_ago = now - timedelta(hours=24)
            recent_boosts = BoostPurchase.objects.filter(
                user=user, purchased_at__gte=twenty_four_hours_ago
            ).count()

            if recent_boosts >= MAX_BOOSTS_PER_24H:
                raise ValidationError("Maximum 2 boosts per 24 hours reached.")

            if user.is_premium:
                amount = int(BASE_BOOST_PRICE * 0.9)
                discount_applied = True
            else:
                amount = BASE_BOOST_PRICE
                discount_applied = False

            expires_at = now + timedelta(minutes=BOOST_DURATION_MINUTES)

            BoostPurchase.objects.create(
                user=user,
                amount=amount,
                is_premium_discount_applied=discount_applied,
                expires_at=expires_at,
            )

            user.boost_ends_at = expires_at
            user.save(update_fields=["boost_ends_at"])

        return Response(
            {
                "boost_active": True,
                "expires_at": expires_at,
                "amount_charged": amount,
                "discount_applied": discount_applied,
            }
        )


class InitiateSubscriptionPaymentView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = InitiateSubscriptionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        plan_code = serializer.validated_data["plan_code"]
        phone_number = format_phone_number(serializer.validated_data["phone_number"])
        if not phone_number:
            raise ValidationError(
                {"phone_number": "Enter a valid M-Pesa phone number."}
            )

        plan = SubscriptionPlan.objects.filter(code=plan_code, is_active=True).first()
        if not plan:
            raise ValidationError("Invalid or inactive plan.")

        tx_ref = f"mpesa_{uuid.uuid4().hex}"

        transaction_record = PaymentTransaction.objects.create(
            user=request.user,
            tx_ref=tx_ref,
            provider="daraja",
            amount=plan.amount,
            currency="KES",
            status="pending",
            plan=plan,
            phone_number=phone_number,
        )

        try:
            daraja = DarajaClient()
            response = daraja.initiate_stk_push(
                amount=plan.amount,
                phone_number=phone_number,
                account_reference=tx_ref,
                transaction_desc=plan.name,
            )
        except Exception as error:
            transaction_record.status = "failed"
            transaction_record.save(update_fields=["status"])
            raise ValidationError({"daraja": str(error)})

        transaction_record.merchant_request_id = response.merchant_request_id
        transaction_record.checkout_request_id = response.checkout_request_id
        transaction_record.callback_payload = response.raw
        transaction_record.save(
            update_fields=[
                "merchant_request_id",
                "checkout_request_id",
                "callback_payload",
            ]
        )

        if response.response_code != "0":
            transaction_record.status = "failed"
            transaction_record.save(update_fields=["status"])
            raise ValidationError(
                {
                    "daraja": response.response_description
                    or response.customer_message
                    or "Failed to initiate STK push."
                }
            )

        return Response(
            {
                "message": response.customer_message or "STK push sent successfully.",
                "phone_number": phone_number,
                "merchant_request_id": response.merchant_request_id,
                "checkout_request_id": response.checkout_request_id,
                "tx_ref": tx_ref,
            }
        )


class DarajaStkCallbackView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        payload = request.data or {}
        body = payload.get("Body") or {}
        stk_callback = body.get("stkCallback") or {}
        merchant_request_id = stk_callback.get("MerchantRequestID")
        checkout_request_id = stk_callback.get("CheckoutRequestID")
        result_code = stk_callback.get("ResultCode")
        result_desc = stk_callback.get("ResultDesc")
        callback_items = stk_callback.get("CallbackMetadata", {}).get("Item", [])

        if not checkout_request_id and not merchant_request_id:
            return Response({"ok": True}, status=200)

        txn = (
            PaymentTransaction.objects.filter(checkout_request_id=checkout_request_id)
            .select_related("plan", "user")
            .first()
            or PaymentTransaction.objects.filter(
                merchant_request_id=merchant_request_id
            )
            .select_related("plan", "user")
            .first()
        )
        if not txn:
            return Response({"ok": True}, status=200)

        txn.callback_payload = payload

        if result_code != 0:
            txn.status = "failed"
            txn.save(update_fields=["status", "callback_payload"])
            return Response({"ok": True}, status=200)

        metadata = {}
        for item in callback_items:
            name = item.get("Name")
            value = item.get("Value")
            if name:
                metadata[name] = value

        receipt_number = metadata.get("MpesaReceiptNumber")
        amount = metadata.get("Amount")

        if amount is not None and int(float(amount)) != txn.amount:
            txn.status = "failed"
            txn.save(update_fields=["status", "callback_payload"])
            return Response({"ok": True}, status=200)

        with transaction.atomic():
            txn = (
                PaymentTransaction.objects.select_for_update()
                .filter(id=txn.id)
                .select_related("plan", "user")
                .first()
            )

            if txn.status == "success":
                return Response({"ok": True}, status=200)

            txn.status = "success"
            txn.verified_at = timezone.now()
            txn.mpesa_receipt_number = receipt_number
            txn.callback_payload = payload
            txn.save(
                update_fields=[
                    "status",
                    "verified_at",
                    "mpesa_receipt_number",
                    "callback_payload",
                ]
            )

            _activate_subscription(txn)

        return Response({"ok": True}, status=200)
