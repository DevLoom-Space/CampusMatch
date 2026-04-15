import base64
from dataclasses import dataclass
from datetime import datetime
from typing import Any

import requests
from django.conf import settings


def _normalize_environment(value: str | None) -> str:
    return (value or "sandbox").strip().lower()


def format_phone_number(phone_number: str) -> str:
    digits = "".join(ch for ch in phone_number if ch.isdigit())

    if digits.startswith("0") and len(digits) == 10:
        return f"254{digits[1:]}"

    if digits.startswith("7") and len(digits) == 9:
        return f"254{digits}"

    if digits.startswith("254") and len(digits) == 12:
        return digits

    return digits


@dataclass(frozen=True)
class DarajaStkResponse:
    merchant_request_id: str | None
    checkout_request_id: str | None
    response_code: str | None
    response_description: str | None
    customer_message: str | None
    raw: dict[str, Any]


class DarajaClient:
    def __init__(self):
        self.consumer_key = getattr(settings, "DARAJA_CONSUMER_KEY", None)
        self.consumer_secret = getattr(settings, "DARAJA_CONSUMER_SECRET", None)
        self.business_short_code = getattr(settings, "DARAJA_BUSINESS_SHORT_CODE", None)
        self.passkey = getattr(settings, "DARAJA_PASSKEY", None)
        self.callback_url = getattr(settings, "DARAJA_CALLBACK_URL", None)
        self.environment = _normalize_environment(
            getattr(settings, "DARAJA_ENVIRONMENT", "sandbox")
        )

        if not self.consumer_key:
            raise RuntimeError("DARAJA_CONSUMER_KEY is missing")
        if not self.consumer_secret:
            raise RuntimeError("DARAJA_CONSUMER_SECRET is missing")
        if not self.business_short_code:
            raise RuntimeError("DARAJA_BUSINESS_SHORT_CODE is missing")
        if not self.passkey:
            raise RuntimeError("DARAJA_PASSKEY is missing")
        if not self.callback_url:
            raise RuntimeError("DARAJA_CALLBACK_URL is missing")

    @property
    def base_url(self) -> str:
        if self.environment == "production":
            return "https://api.safaricom.co.ke"
        return "https://sandbox.safaricom.co.ke"

    def _token_url(self) -> str:
        return f"{self.base_url}/oauth/v1/generate?grant_type=client_credentials"

    def _stk_url(self) -> str:
        return f"{self.base_url}/mpesa/stkpush/v1/processrequest"

    def _auth_header(self) -> dict[str, str]:
        return {"Content-Type": "application/json"}

    def get_access_token(self) -> str:
        response = requests.get(
            self._token_url(),
            auth=(self.consumer_key, self.consumer_secret),
            headers=self._auth_header(),
            timeout=30,
        )
        response.raise_for_status()
        data = response.json() or {}
        token = data.get("access_token")
        if not token:
            raise RuntimeError("Daraja access token missing from response")
        return token

    def _stk_password(self, timestamp: str) -> str:
        raw_value = f"{self.business_short_code}{self.passkey}{timestamp}"
        return base64.b64encode(raw_value.encode("utf-8")).decode("utf-8")

    def _timestamp(self) -> str:
        return datetime.now().strftime("%Y%m%d%H%M%S")

    def initiate_stk_push(
        self,
        *,
        amount: int,
        phone_number: str,
        account_reference: str,
        transaction_desc: str,
    ) -> DarajaStkResponse:
        token = self.get_access_token()
        timestamp = self._timestamp()
        normalized_phone = format_phone_number(phone_number)

        payload = {
            "BusinessShortCode": self.business_short_code,
            "Password": self._stk_password(timestamp),
            "Timestamp": timestamp,
            "TransactionType": "CustomerPayBillOnline",
            "Amount": int(amount),
            "PartyA": normalized_phone,
            "PartyB": self.business_short_code,
            "PhoneNumber": normalized_phone,
            "CallBackURL": self.callback_url,
            "AccountReference": account_reference,
            "TransactionDesc": transaction_desc,
        }

        response = requests.post(
            self._stk_url(),
            json=payload,
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
            },
            timeout=30,
        )
        response.raise_for_status()
        data = response.json() or {}
        return DarajaStkResponse(
            merchant_request_id=data.get("MerchantRequestID"),
            checkout_request_id=data.get("CheckoutRequestID"),
            response_code=data.get("ResponseCode"),
            response_description=data.get("ResponseDescription"),
            customer_message=data.get("CustomerMessage"),
            raw=data,
        )
