"""
Integration Test: Real-Time Notification System
Tests the complete flow from backend signal to frontend WebSocket delivery
"""

from django.test import TransactionTestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
from discovery.models import Like
from matches.models import Match
from accounts.models import Notification

User = get_user_model()


class NotificationSignalIntegrationTest(TransactionTestCase):
    """Test that signals correctly create notifications."""

    def setUp(self):
        self.user1 = User.objects.create_user(
            email="user1@example.com", password="testpass123", username="user1"
        )
        self.user2 = User.objects.create_user(
            email="user2@example.com", password="testpass123", username="user2"
        )

    def test_profile_like_creates_notification(self):
        """Test that liking a profile creates a notification."""
        # User2 likes User1's profile
        like = Like.objects.create(from_user=self.user2, to_user=self.user1)

        # Check notification was created
        notification = Notification.objects.filter(
            recipient=self.user1, actor=self.user2, notification_type="profile_like"
        ).first()

        self.assertIsNotNone(notification)
        self.assertEqual(notification.is_read, False)
        self.assertEqual(notification.metadata.get("profile_id"), str(self.user1.id))

    def test_match_creates_dual_notifications(self):
        """Test that creating a match creates notifications for both users."""
        # Create match
        user_ids = sorted([str(self.user1.id), str(self.user2.id)])
        match = Match.objects.create(
            user1_id=user_ids[0],
            user2_id=user_ids[1],
            is_active=True,
        )

        # Check both users got notifications
        notif1 = Notification.objects.filter(
            recipient=self.user1, notification_type="new_match"
        ).first()
        notif2 = Notification.objects.filter(
            recipient=self.user2, notification_type="new_match"
        ).first()

        self.assertIsNotNone(notif1)
        self.assertIsNotNone(notif2)
        self.assertEqual(notif1.actor, self.user2)
        self.assertEqual(notif2.actor, self.user1)

    def test_mark_notification_read(self):
        """Test marking a notification as read."""
        from services import mark_notification_read

        # Create notification
        notification = Notification.objects.create(
            recipient=self.user1,
            actor=self.user2,
            notification_type="message",
            metadata={"match_id": "uuid-123"},
            is_read=False,
        )

        # Mark as read
        mark_notification_read(notification)

        # Verify
        notification.refresh_from_db()
        self.assertEqual(notification.is_read, True)

    def test_get_unread_count(self):
        """Test getting unread notification count."""
        from services import get_unread_count

        # Create 3 unread notifications
        for i in range(3):
            Notification.objects.create(
                recipient=self.user1,
                actor=self.user2,
                notification_type="message",
                is_read=False,
            )

        # Create 1 read notification
        Notification.objects.create(
            recipient=self.user1,
            actor=self.user2,
            notification_type="message",
            is_read=True,
        )

        # Get count
        count = get_unread_count(self.user1)
        self.assertEqual(count, 3)

    def test_notification_types_coverage(self):
        """Test that all notification types can be created."""
        from services import (
            create_notification,
            create_like_notification,
            create_match_notification,
            create_follow_notification,
            create_system_notification,
        )

        # Test each helper function
        notif_types = []

        # Like notification
        n1 = create_like_notification(
            recipient=self.user1,
            actor=self.user2,
            like_type="profile",
            target_id=str(self.user1.id),
        )
        notif_types.append(("profile_like", n1.notification_type))

        # Match notification
        n2 = create_match_notification(recipient=self.user1, actor=self.user2)
        notif_types.append(("new_match", n2.notification_type))

        # Follow notification
        n3 = create_follow_notification(recipient=self.user1, actor=self.user2)
        notif_types.append(("started_following", n3.notification_type))

        # System notification
        n4 = create_system_notification(
            recipient=self.user1, title="Test", message="Test message"
        )
        notif_types.append(("system_alert", n4.notification_type))

        # Generic notification
        n5 = create_notification(
            recipient=self.user1,
            actor=self.user2,
            notification_type="test_type",
            metadata={"test": "data"},
        )
        notif_types.append(("test_type", n5.notification_type))

        # Verify all were created correctly
        for expected_type, actual_type in notif_types:
            self.assertEqual(expected_type, actual_type)

        # Verify count
        count = Notification.objects.filter(recipient=self.user1).count()
        self.assertEqual(count, 5)

    def test_message_notification_tracks_push_delivery(self):
        from unittest.mock import patch

        from services import create_message_notification

        self.user1.notifications_enabled = True
        self.user1.expo_push_token = "ExponentPushToken[test-token]"
        self.user1.save(update_fields=["notifications_enabled", "expo_push_token"])

        with patch(
            "services.notification_service.send_expo_push",
            return_value={"ok": True, "error": "", "status_code": 200},
        ):
            notification = create_message_notification(
                recipient=self.user1,
                actor=self.user2,
                match_id="match-123",
                message_id="msg-123",
                preview="hello",
            )

        notification.refresh_from_db()
        self.assertEqual(notification.delivery_channels, ["in_app", "push"])
        self.assertTrue(notification.is_sent_push)
        self.assertEqual(notification.push_attempts, 1)

    def test_match_notification_dedupes_by_delivery_key(self):
        from unittest.mock import patch

        from services import create_match_notification

        self.user1.notifications_enabled = True
        self.user1.expo_push_token = "ExponentPushToken[test-token]"
        self.user1.save(update_fields=["notifications_enabled", "expo_push_token"])

        with patch(
            "services.notification_service.send_expo_push",
            return_value={"ok": True, "error": "", "status_code": 200},
        ), patch(
            "services.notification_service.send_notification_email",
            return_value={"recipient_email": "user1@example.com", "subject": "test"},
        ):
            first = create_match_notification(
                recipient=self.user1,
                actor=self.user2,
                match_id="match-xyz",
            )
            second = create_match_notification(
                recipient=self.user1,
                actor=self.user2,
                match_id="match-xyz",
            )

        self.assertEqual(first.id, second.id)
        self.assertEqual(
            Notification.objects.filter(
                recipient=self.user1,
                notification_type="new_match",
                delivery_key=f"match:match-xyz:{self.user2.id}",
            ).count(),
            1,
        )


class NotificationAPITest(APITestCase):
    """Test notification API endpoints."""

    def setUp(self):
        self.user1 = User.objects.create_user(
            email="user1@example.com", password="testpass123", username="user1"
        )
        self.user2 = User.objects.create_user(
            email="user2@example.com", password="testpass123", username="user2"
        )
        self.client.force_authenticate(user=self.user1)

    def test_list_notifications_endpoint(self):
        """Test GET /api/auth/notifications/"""
        # Create test notifications
        for i in range(3):
            Notification.objects.create(
                recipient=self.user1,
                actor=self.user2,
                notification_type="message",
                is_read=(i > 1),  # First 2 are unread
                metadata={"test": i},
            )

        # Get notifications
        response = self.client.get("/api/auth/notifications/")
        self.assertEqual(response.status_code, 200)

        data = response.json()
        self.assertEqual(len(data["results"]), 3)
        self.assertEqual(data["unread_count"], 2)

    def test_get_unread_count_endpoint(self):
        """Test GET /api/auth/notifications/unread-count/"""
        # Create unread notifications
        for i in range(5):
            Notification.objects.create(
                recipient=self.user1,
                actor=self.user2,
                notification_type="message",
                is_read=False,
            )

        response = self.client.get("/api/auth/notifications/unread-count/")
        self.assertEqual(response.status_code, 200)

        data = response.json()
        self.assertEqual(data["unread_count"], 5)

    def test_mark_all_notifications_read(self):
        """Test POST /api/auth/notifications/mark-read/"""
        # Create unread notifications
        for i in range(3):
            Notification.objects.create(
                recipient=self.user1,
                actor=self.user2,
                notification_type="message",
                is_read=False,
            )

        # Mark all as read
        response = self.client.post("/api/auth/notifications/mark-read/")
        self.assertEqual(response.status_code, 200)

        # Verify all are read
        unread_count = Notification.objects.filter(
            recipient=self.user1, is_read=False
        ).count()
        self.assertEqual(unread_count, 0)

    def test_mark_single_notification_read(self):
        """Test POST /api/auth/notifications/{id}/mark-read/"""
        # Create notifications
        notif1 = Notification.objects.create(
            recipient=self.user1,
            actor=self.user2,
            notification_type="message",
            is_read=False,
        )
        notif2 = Notification.objects.create(
            recipient=self.user1,
            actor=self.user2,
            notification_type="message",
            is_read=False,
        )

        # Mark only one as read
        response = self.client.post(f"/api/auth/notifications/{notif1.id}/mark-read/")
        self.assertEqual(response.status_code, 200)

        # Verify only one is read
        notif1.refresh_from_db()
        notif2.refresh_from_db()
        self.assertTrue(notif1.is_read)
        self.assertFalse(notif2.is_read)

    def test_delete_notification(self):
        """Test DELETE /api/auth/notifications/{id}/"""
        notif = Notification.objects.create(
            recipient=self.user1, actor=self.user2, notification_type="message"
        )

        response = self.client.delete(f"/api/auth/notifications/{notif.id}/")
        self.assertEqual(response.status_code, 200)

        # Verify deleted
        exists = Notification.objects.filter(id=notif.id).exists()
        self.assertFalse(exists)

    def test_delete_all_notifications(self):
        """Test DELETE /api/auth/notifications/"""
        # Create notifications
        for i in range(3):
            Notification.objects.create(
                recipient=self.user1, actor=self.user2, notification_type="message"
            )

        response = self.client.delete("/api/auth/notifications/clear-all/")
        self.assertEqual(response.status_code, 200)

        # Verify all deleted
        count = Notification.objects.filter(recipient=self.user1).count()
        self.assertEqual(count, 0)

    def test_cannot_access_other_users_notifications(self):
        """Test that users can't access other users' notifications."""
        notif = Notification.objects.create(
            recipient=self.user2, actor=self.user1, notification_type="message"
        )

        # Try to mark as read as different user
        response = self.client.post(f"/api/auth/notifications/{notif.id}/mark-read/")
        self.assertEqual(response.status_code, 404)


class NotificationAuthenticationTest(APITestCase):
    """Test authentication requirements for notification endpoints."""

    def setUp(self):
        self.user = User.objects.create_user(
            email="user@example.com", password="testpass123"
        )

    def test_unauthenticated_cannot_access_notifications(self):
        """Test that unauthenticated users can't access notifications."""
        response = self.client.get("/api/auth/notifications/")
        self.assertEqual(response.status_code, 401)

    def test_authenticated_can_access(self):
        """Test that authenticated users can access notifications."""
        self.client.force_authenticate(user=self.user)
        response = self.client.get("/api/auth/notifications/")
        self.assertEqual(response.status_code, 200)


if __name__ == "__main__":
    import django
    from django.conf import settings
    from django.test.utils import get_runner

    if not settings.configured:
        settings.configure(
            DEBUG=True,
            DATABASES={"default": {"ENGINE": "django.db.backends.sqlite3"}},
        )
        django.setup()

    TestRunner = get_runner(settings)
    test_runner = TestRunner()
    failures = test_runner.run_tests(["__main__"])
