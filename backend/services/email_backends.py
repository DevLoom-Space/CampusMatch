import base64
import os

from django.core.exceptions import ImproperlyConfigured
from django.core.mail.backends.base import BaseEmailBackend
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build


GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send"


class GmailAPIEmailBackend(BaseEmailBackend):
    """
    Django email backend using the Gmail API over HTTPS.
    OAuth credentials are supplied through environment variables.
    """

    def send_messages(self, email_messages):
        if not email_messages:
            return 0

        client_id = os.getenv("GMAIL_CLIENT_ID", "").strip()
        client_secret = os.getenv("GMAIL_CLIENT_SECRET", "").strip()
        refresh_token = os.getenv("GMAIL_REFRESH_TOKEN", "").strip()

        if not all((client_id, client_secret, refresh_token)):
            raise ImproperlyConfigured(
                "Gmail API requires GMAIL_CLIENT_ID, "
                "GMAIL_CLIENT_SECRET and GMAIL_REFRESH_TOKEN."
            )

        credentials = Credentials(
            token=None,
            refresh_token=refresh_token,
            token_uri=os.getenv(
                "GMAIL_TOKEN_URI",
                "https://oauth2.googleapis.com/token",
            ),
            client_id=client_id,
            client_secret=client_secret,
            scopes=[GMAIL_SEND_SCOPE],
        )

        service = build(
            "gmail",
            "v1",
            credentials=credentials,
            cache_discovery=False,
        )

        sent_count = 0

        for email_message in email_messages:
            try:
                mime_message = email_message.message()
                raw_message = base64.urlsafe_b64encode(
                    mime_message.as_bytes()
                ).decode("ascii")

                service.users().messages().send(
                    userId="me",
                    body={"raw": raw_message},
                ).execute()

                sent_count += 1

            except Exception:
                if not self.fail_silently:
                    raise

        return sent_count
