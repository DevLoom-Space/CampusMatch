import hashlib
import hmac
import json
import logging
from datetime import timedelta
from typing import Any

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from services.email_service import send_notification_email

from ..models import PaymentTransaction

logger = logging.getLogger(__name__)

STATUS_PENDING = "PENDING"
STATUS_SUCCESS = "SUCCESS"
STATUS_FAILED = "FAILED"

_SUCCESS_STATES = {"COMPLETE", "COMPLETED", "SUCCESS", "SUCCEEDED", "PAID"}
_FAILED_STATES = {"FAILED", "FAIL", "CANCELLED", "CANCELED", "DECLINED", "EXPIRED"}
_SIGNATURE_HEADERS = (
    "X-IntaSend-Signature",
    "X-INTASEND-SIGNATURE",
    "X-Signature",
    "Signature",
)


def _first_non_empty(*values: Any) -> Any:
    for value in values:
        if value is None:
            continue
        if isinstance(value, str) and not value.strip():
            continue
        return value
    return None


def _as_dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _safe_int(value: Any) -> int | None:
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return None


def _masked_headers(headers: dict[str, str]) -> dict[str, str]:
    masked: dict[str, str] = {}
    for key, value in headers.items():
        safe_key = str(key)
        safe_value = str(value)
        if "authorization" in safe_key.lower() or "token" in safe_key.lower():
            masked[safe_key] = "***"
            continue
        masked[safe_key] = safe_value[:200]
    return masked


def _normalize_signature(signature: str | None) -> str:
    value = (signature or "").strip()
    if not value:
        return ""
    if "=" in value:
        return value.split("=", 1)[1].strip()
    return value


def parse_webhook_json(raw_body: bytes) -> dict[str, Any]:
    decoded = raw_body.decode("utf-8")
    data = json.loads(decoded)
    if not isinstance(data, dict):
        raise ValueError("Webhook payload must be a JSON object")
    return data


def extract_signature(headers: dict[str, str]) -> str | None:
    for header_name in _SIGNATURE_HEADERS:
        header_value = headers.get(header_name)
        if header_value:
            return header_value
    return None


def verify_webhook_signature(raw_body: bytes, signature: str | None) -> bool:
    secret = getattr(settings, "INTASEND_SECRET_KEY", None)
    if not secret:
        logger.error("INTASEND_SECRET_KEY missing; refusing webhook")
        return False

    expected = hmac.new(
        key=str(secret).encode("utf-8"),
        msg=raw_body,
        digestmod=hashlib.sha256,
    ).hexdigest()
    provided = _normalize_signature(signature)
    if not provided:
        return False

    return hmac.compare_digest(expected, provided)


def _map_external_status(value: str | None) -> str:
    normalized = str(value or "").strip().upper()
    if normalized in _SUCCESS_STATES:
        return STATUS_SUCCESS
    if normalized in _FAILED_STATES:
        return STATUS_FAILED
    return STATUS_PENDING


def _send_subscription_email(transaction_record: PaymentTransaction):
    plan = transaction_record.plan
    user = transaction_record.user
    if not plan or not user:
        return

    email_address = getattr(user, "email", None)
    if not email_address:
        return

    subject = "Your CampusMatch subscription is active"
    body_lines = [
        f"Hi {getattr(user, 'username', None) or 'there'},",
        "",
        f"Your CampusMatch Premium subscription is now active for {plan.duration_days} days.",
        f"Plan: {plan.name}",
        f"Amount: KES {transaction_record.amount}",
    ]
    if transaction_record.mpesa_receipt_number:
        body_lines.append(f"M-Pesa receipt: {transaction_record.mpesa_receipt_number}")

    try:
        send_notification_email(
            user,
            subject=subject,
            heading="Your CampusMatch Premium plan is active",
            message="\n".join(body_lines[2:]),
            recipient_email=email_address,
        )
    except Exception:
        logger.exception(
            "Failed to send subscription activation email user_id=%s tx_id=%s",
            getattr(user, "id", None),
            transaction_record.id,
        )


def _activate_subscription_if_needed(transaction_record: PaymentTransaction):
    if not transaction_record.plan or not transaction_record.user:
        return

    user = transaction_record.user
    plan = transaction_record.plan
    now = timezone.now()

    base = (
        user.subscription_ends_at
        if user.subscription_ends_at and user.subscription_ends_at > now
        else now
    )
    user.is_premium = True
    user.subscription_ends_at = base + timedelta(days=plan.duration_days)
    user.save(update_fields=["is_premium", "subscription_ends_at"])

    _send_subscription_email(transaction_record)


def process_intasend_webhook(
    *,
    payload: dict[str, Any],
    request_headers: dict[str, str],
    raw_body: bytes,
) -> dict[str, Any]:
    payload_data = _as_dict(payload)
    invoice = _as_dict(payload_data.get("invoice"))

    transaction_id = _first_non_empty(
        payload_data.get("invoice_id"),
        invoice.get("invoice_id"),
        payload_data.get("id"),
        invoice.get("id"),
        payload_data.get("checkout_request_id"),
        payload_data.get("checkout_id"),
    )
    tx_ref = _first_non_empty(
        payload_data.get("api_ref"),
        invoice.get("api_ref"),
        payload_data.get("merchant_request_id"),
        payload_data.get("tx_ref"),
    )

    if not transaction_id and not tx_ref:
        raise ValueError("Webhook missing transaction identifiers")

    external_status = _first_non_empty(
        payload_data.get("state"),
        payload_data.get("status"),
        invoice.get("state"),
        invoice.get("status"),
    )
    mapped_status = _map_external_status(str(external_status or ""))

    amount = _safe_int(
        _first_non_empty(
            payload_data.get("amount"),
            invoice.get("amount"),
            payload_data.get("value"),
        )
    )
    phone_number = _first_non_empty(
        payload_data.get("phone_number"),
        invoice.get("phone_number"),
        payload_data.get("msisdn"),
        invoice.get("msisdn"),
    )
    mpesa_reference = _first_non_empty(
        payload_data.get("mpesa_reference"),
        payload_data.get("tracking_id"),
        payload_data.get("receipt_number"),
        invoice.get("mpesa_reference"),
        invoice.get("tracking_id"),
        invoice.get("receipt_number"),
    )

    checkout_request_id = _first_non_empty(
        payload_data.get("checkout_request_id"),
        payload_data.get("checkout_id"),
        payload_data.get("invoice_id"),
        invoice.get("invoice_id"),
    )
    merchant_request_id = _first_non_empty(
        payload_data.get("merchant_request_id"),
        payload_data.get("api_ref"),
        invoice.get("api_ref"),
    )

    with transaction.atomic():
        txn = None
        if transaction_id:
            txn = (
                PaymentTransaction.objects.select_for_update()
                .filter(transaction_id=str(transaction_id))
                .select_related("plan", "user")
                .first()
            )

        if txn and txn.status in {STATUS_SUCCESS, STATUS_FAILED}:
            logger.info(
                "Webhook idempotent hit transaction_id=%s status=%s",
                txn.transaction_id,
                txn.status,
            )
            return {
                "ok": True,
                "idempotent": True,
                "transaction_id": txn.transaction_id,
                "status": txn.status,
            }

        if not txn:
            txn = (
                PaymentTransaction.objects.select_for_update()
                .filter(tx_ref=str(tx_ref))
                .select_related("plan", "user")
                .first()
                if tx_ref
                else None
            )
        if not txn and checkout_request_id:
            txn = (
                PaymentTransaction.objects.select_for_update()
                .filter(checkout_request_id=str(checkout_request_id))
                .select_related("plan", "user")
                .first()
            )

        is_created = False
        if not txn:
            logger.warning(
                "Webhook transaction not found transaction_id=%s tx_ref=%s",
                transaction_id,
                tx_ref,
            )
            return {
                "ok": True,
                "idempotent": False,
                "transaction_id": str(transaction_id or ""),
                "status": STATUS_PENDING,
                "ignored": True,
            }

        txn.raw_payload = payload_data
        txn.callback_payload = payload_data

        if transaction_id:
            txn.transaction_id = str(transaction_id)
        if tx_ref:
            txn.tx_ref = str(tx_ref)
        if phone_number:
            txn.phone_number = str(phone_number)
        if merchant_request_id:
            txn.merchant_request_id = str(merchant_request_id)
        if checkout_request_id:
            txn.checkout_request_id = str(checkout_request_id)

        if mapped_status == STATUS_PENDING:
            txn.status = STATUS_PENDING
        elif mapped_status == STATUS_FAILED:
            txn.status = STATUS_FAILED
        else:
            if amount is not None and txn.amount and amount != txn.amount:
                txn.status = STATUS_FAILED
                logger.warning(
                    "Webhook amount mismatch tx_ref=%s expected=%s got=%s",
                    txn.tx_ref,
                    txn.amount,
                    amount,
                )
            else:
                previously_success = txn.status == STATUS_SUCCESS
                txn.status = STATUS_SUCCESS
                txn.verified_at = timezone.now()
                if mpesa_reference:
                    txn.mpesa_receipt_number = str(mpesa_reference)

                if not previously_success:
                    _activate_subscription_if_needed(txn)

        try:
            txn.save()
        except IntegrityError:
            existing = (
                PaymentTransaction.objects.filter(transaction_id=str(transaction_id))
                .select_related("plan", "user")
                .first()
            )
            if existing:
                return {
                    "ok": True,
                    "idempotent": True,
                    "transaction_id": existing.transaction_id,
                    "status": existing.status,
                }
            raise

    logger.info(
        "Webhook processed tx_ref=%s transaction_id=%s status=%s created=%s headers=%s body_size=%s",
        txn.tx_ref,
        txn.transaction_id,
        txn.status,
        is_created,
        _masked_headers(request_headers),
        len(raw_body),
    )

    return {
        "ok": True,
        "idempotent": False,
        "transaction_id": txn.transaction_id,
        "status": txn.status,
    }


def process_intasend_webhook_event(
    *,
    payload: dict[str, Any],
    request_headers: dict[str, str],
    raw_body: bytes,
) -> dict[str, Any]:
    # Single entrypoint to keep future Celery offloading simple:
    # a task can call this function with the same payload signature.
    return process_intasend_webhook(
        payload=payload,
        request_headers=request_headers,
        raw_body=raw_body,
    )
