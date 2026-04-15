from datetime import timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import Notification
from matches.models import Match
from discovery.models import Follow
from .models import Message, MessageRequest


User = get_user_model()


class MessageRequestFlowTests(APITestCase):
    def setUp(self):
        self.premium_sender = User.objects.create_user(
            email="premium_sender@example.com",
            password="password123",
        )
        self.premium_sender.is_premium = True
        self.premium_sender.subscription_ends_at = timezone.now() + timedelta(days=7)
        self.premium_sender.save(update_fields=["is_premium", "subscription_ends_at"])

        self.recipient = User.objects.create_user(
            email="recipient@example.com",
            password="password123",
        )
        self.non_premium_sender = User.objects.create_user(
            email="basic_sender@example.com",
            password="password123",
        )

    def test_premium_user_can_start_message_request(self):
        self.client.force_authenticate(self.premium_sender)

        response = self.client.post(
            f"/api/chat/requests/start/{self.recipient.id}/",
            {"content": "Hey, let's chat", "message_type": "text"},
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(MessageRequest.objects.count(), 1)
        request_obj = MessageRequest.objects.first()
        self.assertEqual(request_obj.sender_id, self.premium_sender.id)
        self.assertEqual(request_obj.recipient_id, self.recipient.id)
        self.assertEqual(request_obj.status, MessageRequest.STATUS_PENDING)
        notification = Notification.objects.filter(
            recipient=self.recipient,
            actor=self.premium_sender,
            notification_type="message_request",
        ).first()
        self.assertIsNotNone(notification)
        self.assertEqual(notification.metadata.get("request_id"), str(request_obj.id))

    def test_non_premium_user_cannot_start_message_request(self):
        self.client.force_authenticate(self.non_premium_sender)

        response = self.client.post(
            f"/api/chat/requests/start/{self.recipient.id}/",
            {"content": "Hey", "message_type": "text"},
            format="json",
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(MessageRequest.objects.count(), 0)

    def test_duplicate_pending_request_is_blocked(self):
        self.client.force_authenticate(self.premium_sender)

        first = self.client.post(
            f"/api/chat/requests/start/{self.recipient.id}/",
            {"content": "First", "message_type": "text"},
            format="json",
        )
        second = self.client.post(
            f"/api/chat/requests/start/{self.recipient.id}/",
            {"content": "Second", "message_type": "text"},
            format="json",
        )

        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 409)
        self.assertEqual(MessageRequest.objects.count(), 1)

    def test_existing_incoming_request_is_returned_instead_of_creating_duplicate(self):
        incoming_request = MessageRequest.objects.create(
            sender=self.recipient,
            recipient=self.premium_sender,
            content="Reply to me",
            message_type="text",
        )
        self.client.force_authenticate(self.premium_sender)

        response = self.client.post(
            f"/api/chat/requests/start/{self.recipient.id}/",
            {"content": "Hey back", "message_type": "text"},
            format="json",
        )

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["action"], "review_incoming_request")
        self.assertEqual(
            response.data["incoming_request_id"],
            str(incoming_request.id),
        )
        self.assertEqual(
            MessageRequest.objects.filter(status=MessageRequest.STATUS_PENDING).count(),
            1,
        )

    def test_mutual_follow_opens_direct_chat_instead_of_creating_request(self):
        Follow.objects.create(follower=self.premium_sender, following=self.recipient)
        Follow.objects.create(follower=self.recipient, following=self.premium_sender)
        self.client.force_authenticate(self.premium_sender)

        response = self.client.post(
            f"/api/chat/requests/start/{self.recipient.id}/",
            {"content": "Let's skip the request step", "message_type": "text"},
            format="json",
        )

        self.assertIn(response.status_code, {200, 201})
        self.assertEqual(response.data["flow"], "direct_chat")
        self.assertTrue(
            Match.objects.filter(id=response.data["match_id"], is_active=True).exists()
        )
        self.assertEqual(MessageRequest.objects.count(), 0)
        self.assertEqual(
            Message.objects.filter(match_id=response.data["match_id"]).count(),
            1,
        )

    def test_approve_request_creates_match_and_first_message(self):
        request_obj = MessageRequest.objects.create(
            sender=self.premium_sender,
            recipient=self.recipient,
            content="Hello there",
            message_type="text",
        )
        self.client.force_authenticate(self.recipient)

        response = self.client.post(
            f"/api/chat/requests/{request_obj.id}/approve/",
            {},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data.get("approved"))

        request_obj.refresh_from_db()
        self.assertEqual(request_obj.status, MessageRequest.STATUS_APPROVED)
        self.assertIsNotNone(request_obj.match_id)

        match = Match.objects.get(id=request_obj.match_id)
        self.assertTrue(match.is_active)

        self.assertEqual(Message.objects.filter(match=match).count(), 1)
        delivered = Message.objects.filter(match=match).first()
        self.assertEqual(delivered.content, "Hello there")
        self.assertEqual(delivered.sender_id, self.premium_sender.id)
        self.assertTrue(delivered.is_read)
        self.assertIsNotNone(delivered.read_at)
        self.assertIsNotNone(delivered.delivered_at)
        sender_notification = Notification.objects.filter(
            recipient=self.premium_sender,
            actor=self.recipient,
            notification_type="new_match",
        ).first()
        self.assertIsNotNone(sender_notification)
        self.assertEqual(sender_notification.metadata.get("match_id"), str(match.id))

    def test_approving_request_resolves_other_pending_requests_for_same_pair(self):
        request_obj = MessageRequest.objects.create(
            sender=self.premium_sender,
            recipient=self.recipient,
            content="Hello there",
            message_type="text",
        )
        reverse_request = MessageRequest.objects.create(
            sender=self.recipient,
            recipient=self.premium_sender,
            content="Crossed wires",
            message_type="text",
        )
        self.client.force_authenticate(self.recipient)

        response = self.client.post(
            f"/api/chat/requests/{request_obj.id}/approve/",
            {},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        reverse_request.refresh_from_db()
        self.assertEqual(reverse_request.status, MessageRequest.STATUS_REJECTED)
        self.assertIsNotNone(reverse_request.responded_at)

    def test_reject_request_marks_rejected_without_match(self):
        request_obj = MessageRequest.objects.create(
            sender=self.premium_sender,
            recipient=self.recipient,
            content="Hello there",
            message_type="text",
        )
        self.client.force_authenticate(self.recipient)

        response = self.client.post(
            f"/api/chat/requests/{request_obj.id}/reject/",
            {},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data.get("rejected"))

        request_obj.refresh_from_db()
        self.assertEqual(request_obj.status, MessageRequest.STATUS_REJECTED)
        self.assertIsNone(request_obj.match_id)


class ConversationStartFlowTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="starter@example.com",
            password="password123",
        )
        self.match_user = User.objects.create_user(
            email="matched@example.com",
            password="password123",
        )
        self.mutual_user = User.objects.create_user(
            email="mutual@example.com",
            password="password123",
        )

        self.active_match = Match.objects.create(
            user1_id=min(str(self.user.id), str(self.match_user.id)),
            user2_id=max(str(self.user.id), str(self.match_user.id)),
            is_active=True,
        )

        Follow.objects.create(follower=self.user, following=self.mutual_user)
        Follow.objects.create(follower=self.mutual_user, following=self.user)

    def test_eligible_connections_contains_matches_and_mutual_follows(self):
        self.client.force_authenticate(self.user)

        response = self.client.get("/api/chat/eligible/")

        self.assertEqual(response.status_code, 200)
        results = response.data.get("results", [])
        by_id = {entry["user_id"]: entry for entry in results}

        self.assertIn(str(self.match_user.id), by_id)
        self.assertEqual(by_id[str(self.match_user.id)]["connection_type"], "match")
        self.assertEqual(
            by_id[str(self.match_user.id)]["existing_match_id"],
            str(self.active_match.id),
        )

        self.assertIn(str(self.mutual_user.id), by_id)
        self.assertEqual(
            by_id[str(self.mutual_user.id)]["connection_type"], "mutual_follow"
        )

    def test_start_chat_reuses_existing_match(self):
        self.client.force_authenticate(self.user)

        response = self.client.post(
            f"/api/chat/start/{self.match_user.id}/", {}, format="json"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["match_id"], str(self.active_match.id))
        self.assertFalse(response.data["created"])

    def test_start_chat_creates_match_for_mutual_follow(self):
        self.client.force_authenticate(self.user)

        response = self.client.post(
            f"/api/chat/start/{self.mutual_user.id}/", {}, format="json"
        )

        self.assertEqual(response.status_code, 201)
        self.assertTrue(response.data["created"])
        self.assertTrue(
            Match.objects.filter(id=response.data["match_id"], is_active=True).exists()
        )


class MessageNotificationFlowTests(APITestCase):
    def setUp(self):
        self.sender = User.objects.create_user(
            email="sender@example.com",
            password="password123",
        )
        self.sender.is_premium = True
        self.sender.subscription_ends_at = timezone.now() + timedelta(days=7)
        self.sender.save(update_fields=["is_premium", "subscription_ends_at"])

        self.recipient = User.objects.create_user(
            email="recipient_chat@example.com",
            password="password123",
        )

        ordered_ids = sorted([str(self.sender.id), str(self.recipient.id)])
        self.match = Match.objects.create(
            user1_id=ordered_ids[0],
            user2_id=ordered_ids[1],
            is_active=True,
        )

    def test_send_message_creates_in_app_notification_for_recipient(self):
        self.client.force_authenticate(self.sender)

        response = self.client.post(
            f"/api/chat/{self.match.id}/messages/send/",
            {"content": "Hello from chat", "message_type": "text"},
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        notification = Notification.objects.filter(
            recipient=self.recipient,
            actor=self.sender,
            notification_type="message",
        ).first()
        self.assertIsNotNone(notification)
        self.assertEqual(notification.metadata.get("match_id"), str(self.match.id))
        self.assertEqual(notification.metadata.get("message_id"), response.data["id"])


class ChatUnreadSummaryTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="unread_owner@example.com",
            password="password123",
        )
        self.other = User.objects.create_user(
            email="unread_sender@example.com",
            password="password123",
        )
        ordered_ids = sorted([str(self.user.id), str(self.other.id)])
        self.match = Match.objects.create(
            user1_id=ordered_ids[0],
            user2_id=ordered_ids[1],
            is_active=True,
        )

    def test_unread_summary_returns_messages_and_pending_requests(self):
        Message.objects.create(
            match=self.match,
            sender=self.other,
            content="Unread one",
            message_type="text",
            is_read=False,
        )
        Message.objects.create(
            match=self.match,
            sender=self.other,
            content="Unread two",
            message_type="text",
            is_read=False,
        )
        Message.objects.create(
            match=self.match,
            sender=self.user,
            content="My own message",
            message_type="text",
            is_read=False,
        )
        MessageRequest.objects.create(
            sender=self.other,
            recipient=self.user,
            content="Request pending",
            message_type="text",
        )

        self.client.force_authenticate(self.user)
        response = self.client.get("/api/chat/unread-summary/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["user_id"], str(self.user.id))
        self.assertEqual(response.data["chat_unread_count"], 2)
        self.assertEqual(response.data["message_request_unread_count"], 1)
        self.assertEqual(response.data["total_unread_count"], 3)
        self.assertEqual(
            response.data["unread_by_match_id"][str(self.match.id)],
            2,
        )

    def test_unread_summary_is_user_scoped(self):
        Message.objects.create(
            match=self.match,
            sender=self.other,
            content="Unread for me",
            message_type="text",
            is_read=False,
        )
        MessageRequest.objects.create(
            sender=self.other,
            recipient=self.user,
            content="Pending for me",
            message_type="text",
        )

        self.client.force_authenticate(self.other)
        response = self.client.get("/api/chat/unread-summary/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["user_id"], str(self.other.id))
        self.assertEqual(response.data["chat_unread_count"], 0)
        self.assertEqual(response.data["message_request_unread_count"], 0)
        self.assertEqual(response.data["total_unread_count"], 0)
