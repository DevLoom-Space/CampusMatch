import uuid
import logging
from datetime import timedelta

from django.db import transaction
from django.utils.decorators import method_decorator
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import BoostPurchase, PaymentTransaction, SubscriptionPlan
from .serializers import InitiateSubscriptionSerializer
from .services.intasend_service import IntaSendClient
from .services.payments import (
    parse_webhook_json,
    extract_signature,
    process_intasend_webhook,
    verify_webhook_signature,
)

BASE_BOOST_PRICE = 149
BOOST_DURATION_MINUTES = 30
MAX_BOOSTS_PER_24H = 2

SUBSCRIPTION_PRICE_MAP = {
    False: {
        "3d": 119,
        "7d": 219,
        "30d": 799,
    },
    True: {
        "3d": 79,
        "7d": 149,
        "30d": 499,
    },
}

logger = logging.getLogger(__name__)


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

    @staticmethod
    def _resolve_subscription_amount(user, plan_code: str, fallback_amount: int) -> int:
        price_map = SUBSCRIPTION_PRICE_MAP[bool(getattr(user, "is_verified", False))]
        return int(price_map.get(plan_code, fallback_amount))

    def post(self, request):
        serializer = InitiateSubscriptionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        plan_code = serializer.validated_data["plan_code"]
        phone_number = IntaSendClient.format_phone_number(
            serializer.validated_data["phone_number"]
        )
        if not phone_number:
            raise ValidationError(
                {"phone_number": "Enter a valid M-Pesa phone number."}
            )

        plan = SubscriptionPlan.objects.filter(code=plan_code, is_active=True).first()
        if not plan:
            raise ValidationError("Invalid or inactive plan.")

        amount = self._resolve_subscription_amount(request.user, plan.code, plan.amount)

        tx_ref = f"mpesa_{uuid.uuid4().hex}"

        transaction_record = PaymentTransaction.objects.create(
            user=request.user,
            tx_ref=tx_ref,
            provider="intasend",
            amount=amount,
            currency="KES",
            status=PaymentTransaction.STATUS_PENDING,
            plan=plan,
            phone_number=phone_number,
        )

        try:
            intasend = IntaSendClient()
            response = intasend.initiate_stk_push(
                amount=amount,
                phone_number=phone_number,
                account_reference=tx_ref,
                transaction_desc=plan.name,
            )
        except Exception as error:
            transaction_record.status = PaymentTransaction.STATUS_FAILED
            transaction_record.save(update_fields=["status"])
            logger.exception("Payment initiation failed for tx_ref=%s", tx_ref)
            raise ValidationError({"payment": str(error)})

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

        state = (response.response_code or "").strip().upper()
        if state in {"FAILED", "FAIL", "CANCELLED", "CANCELED", "DECLINED", "EXPIRED"}:
            transaction_record.status = PaymentTransaction.STATUS_FAILED
            transaction_record.save(update_fields=["status"])
            raise ValidationError(
                {
                    "payment": (
                        response.response_description
                        or response.customer_message
                        or "Failed to initiate STK push."
                    )
                }
            )

        return Response(
            {
                "message": response.customer_message or "STK push sent successfully.",
                "phone_number": phone_number,
                "merchant_request_id": response.merchant_request_id,
                "checkout_request_id": response.checkout_request_id,
                "checkout_link": response.checkout_link,
                "tx_ref": tx_ref,
            }
        )


class IntaSendWebhookView(APIView):
    permission_classes = [AllowAny]

    @method_decorator(csrf_exempt)
    def dispatch(self, *args, **kwargs):
        return super().dispatch(*args, **kwargs)

    def post(self, request):
        raw_body = request.body or b""
        request_headers = {str(k): str(v) for k, v in request.headers.items()}

        signature = extract_signature(request_headers)
        if not verify_webhook_signature(raw_body, signature):
            logger.warning(
                "Rejected IntaSend webhook due to invalid signature content_length=%s",
                len(raw_body),
            )
            return Response({"detail": "Unauthorized"}, status=401)

        try:
            payload = parse_webhook_json(raw_body)
        except Exception:
            logger.exception(
                "Invalid IntaSend webhook JSON content_length=%s",
                len(raw_body),
            )
            return Response({"detail": "Invalid payload"}, status=400)

        try:
            process_intasend_webhook(
                payload=payload,
                request_headers=request_headers,
                raw_body=raw_body,
            )
        except ValueError as error:
            logger.error("Invalid IntaSend webhook payload: %s", error)
            return Response({"detail": "Invalid payload"}, status=400)
        except Exception:
            # Signature is valid, so return 200 to avoid hot retry loops while we keep logs for debugging.
            logger.exception("Failed while processing IntaSend webhook")
            return Response({"ok": True}, status=200)

        return Response({"ok": True}, status=200)
