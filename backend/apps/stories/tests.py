from datetime import timedelta

from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from chat.models import Message, MessageRequest
from discovery.models import Follow
from matches.models import Match
from profiles.models import Profile

from .models import Story, StoryLike, StoryReply, StoryView


class StoryLikeReplyTests(APITestCase):
    def setUp(self):
        self.author = User.objects.create_user(
            email="author@example.com",
            password="pass12345",
        )
        self.viewer = User.objects.create_user(
            email="viewer@example.com",
            password="pass12345",
        )

        Profile.objects.create(user=self.author, full_name="Story Author")
        Profile.objects.create(user=self.viewer, full_name="Story Viewer")

        self.story = Story.objects.create(
            author=self.author,
            image_url="https://example.com/story.jpg",
            caption="Campus story",
        )

    def test_like_endpoint_toggles_like_and_count(self):
        self.client.force_authenticate(self.viewer)
        like_url = reverse("stories:story-like", args=[self.story.id])

        first = self.client.post(like_url)
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertTrue(first.data["liked"])
        self.assertEqual(first.data["likes_count"], 1)
        self.assertTrue(
            StoryLike.objects.filter(story=self.story, user=self.viewer).exists()
        )

        second = self.client.post(like_url)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertFalse(second.data["liked"])
        self.assertEqual(second.data["likes_count"], 0)
        self.assertFalse(
            StoryLike.objects.filter(story=self.story, user=self.viewer).exists()
        )

    def test_like_endpoint_marks_liker_as_viewer(self):
        self.client.force_authenticate(self.viewer)
        like_url = reverse("stories:story-like", args=[self.story.id])

        response = self.client.post(like_url)

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(
            StoryView.objects.filter(story=self.story, viewer=self.viewer).exists()
        )

    def test_story_serializer_counts_likers_as_viewers(self):
        detail_url = reverse("stories:story-detail", args=[self.story.id])
        StoryLike.objects.create(story=self.story, user=self.viewer)

        self.client.force_authenticate(self.author)
        response = self.client.get(detail_url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["views_count"], 1)

    def test_reply_endpoint_creates_direct_chat_message_when_chat_is_allowed(self):
        Follow.objects.create(follower=self.viewer, following=self.author)
        Follow.objects.create(follower=self.author, following=self.viewer)
        self.client.force_authenticate(self.viewer)
        reply_url = reverse("stories:story-reply", args=[self.story.id])

        response = self.client.post(reply_url, {"text": "Nice one"}, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["flow"], "direct_chat")
        self.assertEqual(response.data["story_reply"]["text"], "Nice one")
        self.assertEqual(
            StoryReply.objects.filter(story=self.story, author=self.viewer).count(), 1
        )
        self.assertTrue(
            Match.objects.filter(id=response.data["match_id"], is_active=True).exists()
        )
        delivered_message = Message.objects.get(id=response.data["message_id"])
        self.assertEqual(delivered_message.story_id, self.story.id)
        self.assertEqual(delivered_message.content, "Nice one")

    def test_reply_endpoint_creates_message_request_for_premium_first_contact(self):
        self.viewer.is_premium = True
        self.viewer.subscription_ends_at = timezone.now() + timedelta(days=7)
        self.viewer.save(update_fields=["is_premium", "subscription_ends_at"])

        self.client.force_authenticate(self.viewer)
        reply_url = reverse("stories:story-reply", args=[self.story.id])

        response = self.client.post(reply_url, {"text": "Can we talk?"}, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["flow"], "request")
        self.assertEqual(
            StoryReply.objects.filter(story=self.story, author=self.viewer).count(), 1
        )
        request_obj = MessageRequest.objects.get(id=response.data["request_id"])
        self.assertEqual(request_obj.story_id, self.story.id)
        self.assertEqual(request_obj.content, "Can we talk?")

    def test_reply_endpoint_blocks_basic_verified_sender_after_message_cap(self):
        self.viewer.is_verified = True
        self.author.is_verified = True
        self.viewer.save(update_fields=["is_verified"])
        self.author.save(update_fields=["is_verified"])

        user_ids = sorted([str(self.viewer.id), str(self.author.id)])
        match = Match.objects.create(
            user1_id=user_ids[0],
            user2_id=user_ids[1],
            is_active=True,
        )
        for index in range(3):
            Message.objects.create(
                match=match,
                sender=self.viewer,
                content=f"Existing {index}",
                message_type="text",
            )

        self.client.force_authenticate(self.viewer)
        reply_url = reverse("stories:story-reply", args=[self.story.id])

        response = self.client.post(reply_url, {"text": "One more"}, format="json")

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response.data["code"], "basic_chat_limit_reached")
        self.assertTrue(response.data["upgrade_required"])
        self.assertEqual(
            StoryReply.objects.filter(story=self.story, author=self.viewer).count(), 0
        )
        self.assertEqual(Message.objects.filter(match=match).count(), 3)

    def test_replies_endpoint_only_allows_story_author(self):
        StoryReply.objects.create(story=self.story, author=self.viewer, text="Hello")
        replies_url = reverse("stories:story-replies", args=[self.story.id])

        self.client.force_authenticate(self.viewer)
        forbidden = self.client.get(replies_url)
        self.assertEqual(forbidden.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(self.author)
        allowed = self.client.get(replies_url)
        self.assertEqual(allowed.status_code, status.HTTP_200_OK)
        self.assertEqual(len(allowed.data), 1)
        self.assertEqual(allowed.data[0]["text"], "Hello")

    def test_author_can_delete_own_story(self):
        delete_url = reverse("stories:story-detail", args=[self.story.id])

        self.client.force_authenticate(self.author)
        response = self.client.delete(delete_url)

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Story.objects.filter(id=self.story.id).exists())

    def test_non_author_cannot_delete_story(self):
        delete_url = reverse("stories:story-detail", args=[self.story.id])

        self.client.force_authenticate(self.viewer)
        response = self.client.delete(delete_url)

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Story.objects.filter(id=self.story.id).exists())

    def test_owner_view_request_does_not_create_story_view(self):
        view_url = reverse("stories:story-view", args=[self.story.id])
        detail_url = reverse("stories:story-detail", args=[self.story.id])

        self.client.force_authenticate(self.author)
        response = self.client.post(view_url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            StoryView.objects.filter(story=self.story, viewer=self.author).count(), 0
        )

        detail = self.client.get(detail_url)
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data["views_count"], 0)
        self.assertFalse(detail.data["viewed_by_me"])

    def test_viewers_endpoint_excludes_story_author(self):
        StoryView.objects.create(story=self.story, viewer=self.author)
        StoryView.objects.create(story=self.story, viewer=self.viewer)
        StoryLike.objects.create(story=self.story, user=self.author)
        StoryLike.objects.create(story=self.story, user=self.viewer)

        viewers_url = reverse("stories:story-viewers", args=[self.story.id])

        self.client.force_authenticate(self.author)
        response = self.client.get(viewers_url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["viewer_id"], str(self.viewer.id))


class StoryPerformanceBudgetTests(APITestCase):
    def setUp(self):
        self.author = User.objects.create_user(
            email="perf-author@example.com",
            password="pass12345",
        )
        self.viewer = User.objects.create_user(
            email="perf-viewer@example.com",
            password="pass12345",
        )
        Profile.objects.create(user=self.author, full_name="Perf Author")
        Profile.objects.create(user=self.viewer, full_name="Perf Viewer")

        self.story = Story.objects.create(
            author=self.author,
            image_url="https://example.com/perf-story.jpg",
            caption="Perf test story",
        )

        for idx in range(12):
            user = User.objects.create_user(
                email=f"perf-batch-{idx}@example.com",
                password="pass12345",
            )
            Profile.objects.create(user=user, full_name=f"Batch {idx}")
            StoryView.objects.create(story=self.story, viewer=user)
            if idx % 2 == 0:
                StoryLike.objects.create(story=self.story, user=user)

    def test_active_stories_query_budget(self):
        self.client.force_authenticate(self.viewer)
        url = reverse("stories:story-active")

        with CaptureQueriesContext(connection) as ctx:
            response = self.client.get(url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertLessEqual(
            len(ctx),
            14,
            msg=f"Active stories query budget exceeded: {len(ctx)} queries",
        )

    def test_story_viewers_query_budget(self):
        self.client.force_authenticate(self.author)
        url = reverse("stories:story-viewers", args=[self.story.id])

        with CaptureQueriesContext(connection) as ctx:
            response = self.client.get(f"{url}?page_size=10")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("results", response.data)
        self.assertLessEqual(
            len(ctx),
            18,
            msg=f"Story viewers query budget exceeded: {len(ctx)} queries",
        )
