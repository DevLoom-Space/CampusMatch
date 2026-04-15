from datetime import timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from matches.models import Match
from .models import Message, MessageReaction


User = get_user_model()


class ChatReplyReactionTests(APITestCase):
    def setUp(self):
        self.user1 = User.objects.create_user(
            email="reply_sender@example.com",
            password="password123",
        )
        self.user2 = User.objects.create_user(
            email="reply_receiver@example.com",
            password="password123",
        )

        # Give both premium so send constraints do not block tests.
        for user in (self.user1, self.user2):
            user.is_premium = True
            user.subscription_ends_at = timezone.now() + timedelta(days=7)
            user.save(update_fields=["is_premium", "subscription_ends_at"])

        user_ids = sorted([str(self.user1.id), str(self.user2.id)])
        self.match = Match.objects.create(
            user1_id=user_ids[0],
            user2_id=user_ids[1],
            is_active=True,
        )

    def test_send_reply_message_persists_reply_to(self):
        original = Message.objects.create(
            match=self.match,
            sender=self.user2,
            content="Original message",
            message_type="text",
        )

        self.client.force_authenticate(self.user1)
        response = self.client.post(
            f"/api/chat/{self.match.id}/messages/send/",
            {
                "content": "Reply body",
                "message_type": "text",
                "reply_to_id": str(original.id),
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["reply_to"]["id"], str(original.id))
        created = Message.objects.get(id=response.data["id"])
        self.assertEqual(created.reply_to_id, original.id)

    def test_set_and_remove_reaction(self):
        message = Message.objects.create(
            match=self.match,
            sender=self.user2,
            content="Hello",
            message_type="text",
        )

        self.client.force_authenticate(self.user1)
        set_response = self.client.post(
            f"/api/chat/messages/{message.id}/reaction/",
            {"emoji": "❤️"},
            format="json",
        )

        self.assertEqual(set_response.status_code, 200)
        self.assertEqual(
            MessageReaction.objects.filter(message=message, user=self.user1).count(),
            1,
        )

        delete_response = self.client.delete(
            f"/api/chat/messages/{message.id}/reaction/"
        )
        self.assertEqual(delete_response.status_code, 204)
        self.assertFalse(
            MessageReaction.objects.filter(message=message, user=self.user1).exists()
        )

    def test_posting_same_reaction_toggles_it_off(self):
        message = Message.objects.create(
            match=self.match,
            sender=self.user2,
            content="Toggle me",
            message_type="text",
        )

        self.client.force_authenticate(self.user1)
        first = self.client.post(
            f"/api/chat/messages/{message.id}/reaction/",
            {"emoji": "❤️"},
            format="json",
        )
        self.assertEqual(first.status_code, 200)
        self.assertFalse(first.data.get("removed"))
        self.assertTrue(
            MessageReaction.objects.filter(message=message, user=self.user1).exists()
        )

        second = self.client.post(
            f"/api/chat/messages/{message.id}/reaction/",
            {"emoji": "❤️"},
            format="json",
        )
        self.assertEqual(second.status_code, 200)
        self.assertTrue(second.data.get("removed"))
        self.assertFalse(
            MessageReaction.objects.filter(message=message, user=self.user1).exists()
        )

    def test_posting_different_reaction_replaces_existing_one(self):
        message = Message.objects.create(
            match=self.match,
            sender=self.user2,
            content="Replace me",
            message_type="text",
        )

        self.client.force_authenticate(self.user1)
        self.client.post(
            f"/api/chat/messages/{message.id}/reaction/",
            {"emoji": "👍"},
            format="json",
        )
        replace_response = self.client.post(
            f"/api/chat/messages/{message.id}/reaction/",
            {"emoji": "😂"},
            format="json",
        )

        self.assertEqual(replace_response.status_code, 200)
        self.assertFalse(replace_response.data.get("removed"))

        reaction = MessageReaction.objects.get(message=message, user=self.user1)
        self.assertEqual(reaction.emoji, "😂")


class MessageDeletionTests(APITestCase):
    def setUp(self):
        self.user1 = User.objects.create_user(
            email="delete_sender@example.com",
            password="password123",
        )
        self.user2 = User.objects.create_user(
            email="delete_receiver@example.com",
            password="password123",
        )

        user_ids = sorted([str(self.user1.id), str(self.user2.id)])
        self.match = Match.objects.create(
            user1_id=user_ids[0],
            user2_id=user_ids[1],
            is_active=True,
        )

    def test_sender_can_delete_message_for_everyone_and_wipe_payload(self):
        message = Message.objects.create(
            match=self.match,
            sender=self.user1,
            content="Sensitive message",
            message_type="audio",
            file_url="https://example.com/audio.m4a",
            file_name="audio.m4a",
            file_size=1024,
            audio_duration=1200,
        )

        self.client.force_authenticate(self.user1)
        response = self.client.post(
            f"/api/chat/{self.match.id}/messages/{message.id}/delete/",
            {"mode": "everyone"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["deleted"])

        message.refresh_from_db()
        self.assertTrue(message.deleted_for_everyone)
        self.assertEqual(message.content, "")
        self.assertIsNone(message.file_url)
        self.assertEqual(message.file_name, "")
        self.assertIsNone(message.file_size)
        self.assertIsNone(message.audio_duration)


class PremiumChatToolsAccessTests(APITestCase):
    def setUp(self):
        self.premium_user = User.objects.create_user(
            email="premium_tools@example.com",
            password="password123",
        )
        self.premium_user.is_premium = True
        self.premium_user.subscription_ends_at = timezone.now() + timedelta(days=7)
        self.premium_user.save(update_fields=["is_premium", "subscription_ends_at"])

        self.basic_user = User.objects.create_user(
            email="basic_tools@example.com",
            password="password123",
        )

        user_ids = sorted([str(self.premium_user.id), str(self.basic_user.id)])
        self.match = Match.objects.create(
            user1_id=user_ids[0],
            user2_id=user_ids[1],
            is_active=True,
        )

    def test_non_premium_user_cannot_send_voice_note(self):
        self.client.force_authenticate(self.basic_user)
        response = self.client.post(
            f"/api/chat/{self.match.id}/messages/send/",
            {
                "content": "voice note",
                "message_type": "audio",
                "file_url": "https://example.com/audio.m4a",
                "file_name": "audio.m4a",
                "audio_duration": 1200,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    def test_call_invite_requires_both_users_to_have_premium(self):
        self.client.force_authenticate(self.premium_user)
        response = self.client.post(
            f"/api/chat/{self.match.id}/call/",
            {
                "action": "invite",
                "call_type": "voice",
                "call_id": "test-call-123",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    def test_call_offer_accepts_payload_for_premium_users(self):
        self.basic_user.is_premium = True
        self.basic_user.subscription_ends_at = timezone.now() + timedelta(days=7)
        self.basic_user.save(update_fields=["is_premium", "subscription_ends_at"])

        self.client.force_authenticate(self.premium_user)
        response = self.client.post(
            f"/api/chat/{self.match.id}/call/",
            {
                "action": "offer",
                "call_type": "video",
                "call_id": "test-call-456",
                "payload": {
                    "type": "offer",
                    "sdp": "v=0\r\no=- 0 0 IN IP4 127.0.0.1",
                },
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["action"], "offer")
        self.assertEqual(response.data["payload"]["type"], "offer")
