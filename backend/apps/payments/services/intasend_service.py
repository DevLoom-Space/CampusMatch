from dataclasses import dataclass
import logging
from typing import Any
from urllib.parse import urlparse

import requests
from django.conf import settings

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class IntaSendStkResponse:
    merchant_request_id: str | None
    checkout_request_id: str | None
    response_code: str | None
    response_description: str | None
    customer_message: str | None
    checkout_link: str | None
    raw: dict[str, Any]


class IntaSendClient:
    def __init__(self):
        self.publishable_key = getattr(settings, "INTASEND_PUBLISHABLE_KEY", None)
        self.secret_key = getattr(settings, "INTASEND_SECRET_KEY", None)
        self.test = bool(getattr(settings, "INTASEND_TEST", True))
        self.callback_url = getattr(settings, "INTASEND_CALLBACK_URL", None)

        if not self.publishable_key:
            raise RuntimeError("INTASEND_PUBLISHABLE_KEY is missing")
        if not self.secret_key:
            raise RuntimeError("INTASEND_SECRET_KEY is missing")
        if self.test and (
            "_live_" in str(self.publishable_key).lower()
            or "_live_" in str(self.secret_key).lower()
        ):
            raise RuntimeError(
                "INTASEND_TEST=true but live keys are configured. Set INTASEND_TEST=false or use test keys."
            )
        if (not self.test) and (
            "_test_" in str(self.publishable_key).lower()
            or "_test_" in str(self.secret_key).lower()
        ):
            raise RuntimeError(
                "INTASEND_TEST=false but test keys are configured. Set INTASEND_TEST=true or use live keys."
            )
        if not self.callback_url:
            raise RuntimeError("INTASEND_CALLBACK_URL is missing")
        parsed = urlparse(str(self.callback_url))
        if parsed.scheme.lower() != "https" or not parsed.netloc:
            raise RuntimeError(
                "INTASEND_CALLBACK_URL must be a valid HTTPS URL (ngrok/production)"
            )

    @staticmethod
    def format_phone_number(phone_number: str) -> str:
        digits = "".join(ch for ch in phone_number if ch.isdigit())

        if digits.startswith("0") and len(digits) == 10:
            return f"254{digits[1:]}"

        if digits.startswith("7") and len(digits) == 9:
            return f"254{digits}"

        if digits.startswith("1") and len(digits) == 9:
            return f"254{digits}"

        if digits.startswith("254") and len(digits) == 12:
            return digits

        return digits

    @staticmethod
    def _as_dict(value: Any) -> dict[str, Any]:
        return value if isinstance(value, dict) else {}

    @staticmethod
    def _first_non_empty(*values: Any) -> Any:
        for value in values:
            if value is None:
                continue
            if isinstance(value, str) and not value.strip():
                continue
            return value
        return None

    @property
    def base_url(self) -> str:
        if self.test:
            return "https://sandbox.intasend.com/api/v1"
        return "https://payment.intasend.com/api/v1"

    def _stk_url(self) -> str:
        return f"{self.base_url}/payment/mpesa-stk-push/"

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self.secret_key}",
            "INTASEND_PUBLIC_API_KEY": str(self.publishable_key),
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

    def initiate_stk_push(
        self,
        *,
        amount: int,
        phone_number: str,
        account_reference: str,
        transaction_desc: str,
    ) -> IntaSendStkResponse:
        normalized_phone = self.format_phone_number(phone_number)
        if len(normalized_phone) != 12 or not (
            normalized_phone.startswith("2547") or normalized_phone.startswith("2541")
        ):
            raise RuntimeError(
                "Invalid phone format. Expected 2547XXXXXXXX or 2541XXXXXXXX for M-Pesa STK push."
            )

        amount_value = int(amount)
        if amount_value <= 0:
            raise RuntimeError("Amount must be a positive integer.")

        reference = str(account_reference or "").strip()
        if not reference:
            raise RuntimeError("Reference (account_reference) is required.")

        narrative = str(transaction_desc or "").strip() or "CampusMatch payment"

        payload = {
            "public_key": str(self.publishable_key),
            "currency": "KES",
            "method": "M-PESA",
            "amount": amount_value,
            "phone_number": normalized_phone,
            "api_ref": reference,
            "reference": reference,
            "narrative": narrative,
            "callback_url": str(self.callback_url),
        }

        logger.info(
            "IntaSend STK request payload phone=%s amount=%s currency=KES reference=%s callback_url=%s test=%s",
            normalized_phone,
            amount_value,
            reference,
            self.callback_url,
            self.test,
        )

        response = requests.post(
            self._stk_url(),
            json=payload,
            headers=self._headers(),
            timeout=30,
        )

        logger.info("IntaSend STK response status_code=%s", response.status_code)
        logger.info("IntaSend STK response text=%s", (response.text or "")[:2000])

        if response.status_code >= 400:
            raise RuntimeError(
                f"IntaSend STK push failed ({response.status_code}): {(response.text or '')[:500]}"
            )

        try:
            data = response.json() or {}
        except Exception:
            data = {"raw": response.text}

        invoice = self._as_dict(data.get("invoice"))

        state = self._first_non_empty(
            data.get("state"),
            data.get("status"),
            invoice.get("state"),
            invoice.get("status"),
            "PENDING",
        )
        message = self._first_non_empty(
            data.get("message"),
            data.get("description"),
            data.get("detail"),
            "STK push initiated.",
        )

        return IntaSendStkResponse(
            merchant_request_id=str(
                self._first_non_empty(
                    data.get("api_ref"),
                    invoice.get("api_ref"),
                    account_reference,
                )
            ),
            checkout_request_id=(
                str(
                    self._first_non_empty(
                        data.get("invoice_id"),
                        invoice.get("invoice_id"),
                        data.get("id"),
                        invoice.get("id"),
                    )
                )
                if self._first_non_empty(
                    data.get("invoice_id"),
                    invoice.get("invoice_id"),
                    data.get("id"),
                    invoice.get("id"),
                )
                is not None
                else None
            ),
            response_code=str(state) if state is not None else None,
            response_description=str(message) if message is not None else None,
            customer_message=str(message) if message is not None else None,
            checkout_link=(
                str(
                    self._first_non_empty(
                        data.get("checkout_url"),
                        invoice.get("checkout_url"),
                        data.get("url"),
                    )
                )
                if self._first_non_empty(
                    data.get("checkout_url"),
                    invoice.get("checkout_url"),
                    data.get("url"),
                )
                is not None
                else None
            ),
            raw=data,
        )
