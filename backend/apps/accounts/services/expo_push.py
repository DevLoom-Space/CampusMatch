import requests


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
        return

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
        # We don't crash app if Expo fails
        if resp.status_code >= 400:
            print("Expo push error:", resp.status_code, resp.text)
    except Exception as e:
        print("Expo push exception:", str(e))
