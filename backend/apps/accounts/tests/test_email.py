from django.test import TestCase, override_settings
from django.contrib.auth import get_user_model
from django.core import mail

from services import email_service


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class AccountsEmailTests(TestCase):
    def test_send_verification_email_queues_message(self):
        User = get_user_model()
        user = User.objects.create_user(email="acct1@example.com", username="acct1")

        mail.outbox = []
        email_service.send_verification_email(
            user, code="555555", recipient_email=user.email
        )

        self.assertEqual(len(mail.outbox), 1)
        msg = mail.outbox[0]
        self.assertIn("Your CampusMatch verification code", msg.subject)
