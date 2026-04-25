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
        resp = requests.post(EXPO_PUSH_URL, json=payload, timeout=15)
        if resp.status_code >= 400:
            logger.warning(
                "Expo push error status=%s body=%s",
                resp.status_code,
                (resp.text or "")[:300],
            )
            return {
                "ok": False,
                "error": f"http_{resp.status_code}",
                "status_code": resp.status_code,
                "response": resp.text,
            }

        payload = {}
        try:
            payload = resp.json()
        except Exception:
            payload = {}

        errors = payload.get("errors") if isinstance(payload, dict) else None
        if errors:
            return {
                "ok": False,
                "error": str(errors),
                "status_code": resp.status_code,
                "response": payload,
            }

        return {
            "ok": True,
            "error": "",
            "status_code": resp.status_code,
            "response": payload,
        }
    except Exception as e:
        logger.warning("Expo push exception error=%s", str(e))
        return {"ok": False, "error": str(e), "status_code": None}
