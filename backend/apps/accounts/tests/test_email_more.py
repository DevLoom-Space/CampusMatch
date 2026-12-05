from django.test import TestCase, override_settings
from django.contrib.auth import get_user_model
from django.core import mail

from services import email_service


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class AccountsEmailMoreTests(TestCase):
    def test_send_password_reset_and_welcome_queue_messages(self):
        User = get_user_model()
        user = User.objects.create_user(email="pwuser@example.com", username="pwuser")

        mail.outbox = []

        email_service.send_password_reset_email(
            user, code="RST123", recipient_email=user.email
        )
        email_service.send_welcome_email(user, recipient_email=user.email)

        self.assertEqual(len(mail.outbox), 2)
        subjects = [m.subject for m in mail.outbox]
        self.assertTrue(any("Reset your CampusMatch password" in s for s in subjects))
        self.assertTrue(any("Welcome to CampusMatch" in s for s in subjects))

    def test_password_reset_email_matches_campusmatch_theme(self):
        User = get_user_model()
        user = User.objects.create_user(
            email="theme@example.com",
            username="theme",
            display_name="Theme User",
        )

        email_service.send_password_reset_email(
            user, code="859942", recipient_email=user.email
        )

        msg = mail.outbox[0]
        html = msg.alternatives[0][0]
        self.assertIn("Reset your password", html)
        self.assertIn("859942", html)
        self.assertIn("#0e1730", html)
        self.assertIn("Open CampusMatch", html)
        self.assertIn("Never share this code", html)

    def test_send_notification_email_queues_message(self):
        User = get_user_model()
        user = User.objects.create_user(
            email="noteuser@example.com", username="noteuser"
        )

        mail.outbox = []
        email_service.send_notification_email(
            user,
            subject="Heads up",
            heading="Alert",
            message="You have a new event.",
            recipient_email=user.email,
        )

        self.assertEqual(len(mail.outbox), 1)
        msg = mail.outbox[0]
        self.assertIn("Heads up", msg.subject)
