import logging

import requests


logger = logging.getLogger(__name__)


EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


def send_expo_push(
    token: str,
    title: str | None = None,
    body: str | None = None,
    data: dict | None = None,
    category_id: str | None = None,
    channel_id: str | None = None,
):
    """
    Sends a push notification via Expo.
    Token: ExponentPushToken[...]
    """
    if not token:
        return {"ok": False, "error": "missing_token", "status_code": None}

    payload = {
        "to": token,
        "sound": "default",
        "priority": "high",
        "body": body or "",
        "data": data or {},
    }

    if title:
        payload["title"] = title

    if category_id:
        payload["categoryId"] = category_id
    if channel_id:
        payload["channelId"] = channel_id

    try:
        resp = requests.post(EXPO_PUSH_URL, json=payload, timeout=10)
        if resp.status_code >= 400:
            logger.warning(
                "Expo push request failed status=%s",
                resp.status_code,
            )
            return {
                "ok": False,
                "error": f"http_{resp.status_code}",
                "status_code": resp.status_code,
            }

        try:
            response_payload = resp.json()
        except ValueError:
            return {
                "ok": False,
                "error": "invalid_expo_response",
                "status_code": resp.status_code,
            }

        ticket = {}
        if isinstance(response_payload, dict):
            ticket = (response_payload.get("data") or {}) if isinstance(
                response_payload.get("data"), dict
            ) else {}
            errors = response_payload.get("errors")
        else:
            errors = None
        if errors or ticket.get("status") == "error":
            error_code = str(ticket.get("details", {}).get("error") or "")
            return {
                "ok": False,
                "error": error_code or str(errors or "expo_ticket_error"),
                "status_code": resp.status_code,
                "invalid_token": error_code == "DeviceNotRegistered",
            }

        return {
            "ok": True,
            "error": "",
            "status_code": resp.status_code,
            "ticket_id": ticket.get("id"),
        }
    except requests.RequestException as exc:
        logger.warning("Expo push request exception type=%s", type(exc).__name__)
        return {"ok": False, "error": "request_failed", "status_code": None}
