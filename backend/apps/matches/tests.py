from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.test import APITestCase

from chat.models import Message
from matches.models import Match
from profiles.models import Profile
from stories.models import Story


def ordered_match_users(a, b):
    """Ensure user1 < user2 to satisfy model constraint."""
    return (a, b) if str(a.id) < str(b.id) else (b, a)


class MyMatchesViewTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            email="me@example.com", password="pass12345"
        )
        self.other = get_user_model().objects.create_user(
            email="other@example.com", password="pass12345"
        )
        self.third = get_user_model().objects.create_user(
            email="third@example.com", password="pass12345"
        )

        Profile.objects.create(user=self.user, full_name="Me")
        Profile.objects.create(user=self.other, full_name="Other")
        Profile.objects.create(user=self.third, full_name="Third")

        self.url = reverse("my_matches")

    def create_match(self, a, b, *, is_active=True):
        u1, u2 = ordered_match_users(a, b)
        return Match.objects.create(user1=u1, user2=u2, is_active=is_active)

    def test_authentication_required_for_my_matches_endpoint(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_lists_only_active_matches_for_authenticated_user(self):
        active_match = self.create_match(self.user, self.other, is_active=True)
        self.create_match(self.user, self.third, is_active=False)
        self.create_match(self.other, self.third, is_active=True)

        self.client.force_authenticate(self.user)
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsInstance(response.data, list)

        returned_ids = {entry["id"] for entry in response.data}
        self.assertSetEqual(returned_ids, {str(active_match.id)})

    def test_other_user_profile_points_to_non_request_user(self):
        self.create_match(self.user, self.other)

        with patch("matches.serializers.is_user_online", return_value=False):
            self.client.force_authenticate(self.user)
            response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        payload = response.data[0]
        other_profile = payload["other_user_profile"]

        self.assertEqual(other_profile["user_id"], str(self.other.id))
        self.assertNotEqual(other_profile["user_id"], str(self.user.id))

    def test_last_message_fields_use_latest_message_metadata(self):
        match = self.create_match(self.user, self.other)
        older = Message.objects.create(
            match=match,
            sender=self.other,
            content="First message",
        )
        newer = Message.objects.create(
            match=match,
            sender=self.user,
            content="Newest message",
        )

        now = timezone.now()
        Message.objects.filter(id=older.id).update(created_at=now - timedelta(minutes=5))
        Message.objects.filter(id=newer.id).update(created_at=now)
        newer.refresh_from_db()

        self.client.force_authenticate(self.user)
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        payload = response.data[0]

        self.assertEqual(payload["last_message"], "Newest message")
        self.assertEqual(payload["last_message_sender_id"], str(self.user.id))
        rendered_time = payload["last_message_time"]
        if isinstance(rendered_time, str):
            rendered_time = parse_datetime(rendered_time)
        self.assertEqual(rendered_time, newer.created_at)

    def test_last_message_prefixes_status_reply_messages(self):
        match = self.create_match(self.user, self.other)
        story = Story.objects.create(
            author=self.other,
            image_url="https://example.com/story.jpg",
            caption="A quiet campus moment",
        )
        Message.objects.create(
            match=match,
            sender=self.other,
            story=story,
            content="That looked so good",
        )

        self.client.force_authenticate(self.user)
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        payload = response.data[0]
        self.assertEqual(payload["last_message"], "Status reply: That looked so good")

    def test_last_message_status_maps_read_and_delivered_flags(self):
        match = self.create_match(self.user, self.other)
        msg = Message.objects.create(
            match=match,
            sender=self.other,
            content="Ping",
        )

        self.client.force_authenticate(self.user)

        # Initial state: sent
        response = self.client.get(self.url)
        payload = response.data[0]
        self.assertEqual(payload["last_message_status"], "sent")
        self.assertIsNone(payload["last_message_delivered_at"])
        self.assertIsNone(payload["last_message_read_at"])

        # Delivered
        delivered_at = timezone.now()
        Message.objects.filter(id=msg.id).update(delivered_at=delivered_at)
        response = self.client.get(self.url)
        payload = response.data[0]
        self.assertEqual(payload["last_message_status"], "delivered")
        self.assertIsNotNone(payload["last_message_delivered_at"])
        self.assertIsNone(payload["last_message_read_at"])

        # Read
        read_at = delivered_at + timedelta(seconds=5)
        Message.objects.filter(id=msg.id).update(is_read=True, read_at=read_at)
        response = self.client.get(self.url)
        payload = response.data[0]
        self.assertEqual(payload["last_message_status"], "read")
        self.assertIsNotNone(payload["last_message_read_at"])

    def test_unread_count_excludes_self_messages(self):
        match = self.create_match(self.user, self.other)
        Message.objects.create(
            match=match,
            sender=self.other,
            content="From other",
            is_read=False,
        )
        Message.objects.create(
            match=match,
            sender=self.user,
            content="From self",
            is_read=False,
        )

        self.client.force_authenticate(self.user)
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        payload = response.data[0]
        self.assertEqual(payload["unread_count"], 1)

    def test_hidden_last_seen_is_redacted_from_other_user_profile(self):
        self.other.last_seen_visibility = "nobody"
        self.other.save(update_fields=["last_seen_visibility"])
        self.other.profile.last_active_at = timezone.now() - timedelta(hours=2)
        self.other.profile.save(update_fields=["last_active_at"])
        self.create_match(self.user, self.other)

        with patch("matches.serializers.is_user_online", return_value=False):
            self.client.force_authenticate(self.user)
            response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        other_profile = response.data[0]["other_user_profile"]
        self.assertFalse(other_profile["last_seen_visible"])
        self.assertIsNone(other_profile["last_seen_at"])
        self.assertIsNone(other_profile["last_seen_status"])
        self.assertIsNone(other_profile["last_active_at"])
        self.assertIsNone(other_profile["last_active_status"])
