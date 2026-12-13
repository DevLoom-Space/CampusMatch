import io
import tempfile
from datetime import timedelta
from unittest.mock import patch

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.core.management import call_command
from django.db.models import Q
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from accounts.management.commands.seed_demo_data import (
    DEMO_BATCH,
    DEMO_STORAGE_PREFIX,
    PREMIUM_TEST_EMAIL,
)
from accounts.management.commands.seed_demo_social_activity import (
    CHAT_EXCHANGES,
    POST_AUTHOR_COUNT,
    POST_LIKE_ACTOR_COUNT,
    POSTS_PER_AUTHOR,
    STORY_AUTHOR_COUNT,
    _record_id,
)
from accounts.models import Notification, User
from chat.models import Message, MessageReaction
from discovery.models import Follow, Like
from matches.models import Match
from posts.models import Comment, Post, PostLike, PostPhoto
from profiles.models import Photo, Profile
from stories.models import Story, StoryAudience, StoryLike, StoryView

OTHER_BATCH = "unrelated_demo_batch"


class SeedDemoSocialActivityCommandTests(TestCase):
    def setUp(self):
        self.media_dir = tempfile.TemporaryDirectory()
        self.media_settings = override_settings(MEDIA_ROOT=self.media_dir.name)
        self.media_settings.enable()
        self.addCleanup(self.media_settings.disable)
        self.addCleanup(self.media_dir.cleanup)

        self.premium = User.objects.create_user(
            email=PREMIUM_TEST_EMAIL,
            password="unchanged-test-password",
            is_premium=True,
            subscription_ends_at=timezone.now() + timedelta(days=30),
        )
        Profile.objects.create(user=self.premium, full_name="Premium Test Account")

        self.demo_users = []
        self.portrait_urls = {}
        for index in range(25):
            user = User.objects.create_user(
                email=f"demo.{index:03d}@demo.campusmatch.test",
                password=None,
                is_demo_seed=True,
                demo_seed_batch=DEMO_BATCH,
                is_verified=False,
                is_premium=False,
            )
            Profile.objects.create(
                user=user,
                full_name=f"Demo Person {index:03d}",
                bio="Fictional demo profile.",
            )
            media_name = f"{DEMO_STORAGE_PREFIX}test-{index:03d}.jpg"
            default_storage.save(media_name, ContentFile(self._jpeg_bytes(index)))
            portrait_url = default_storage.url(media_name)
            Photo.objects.create(
                profile=user.profile,
                image_url=portrait_url,
                is_primary=True,
            )
            self.demo_users.append(user)
            self.portrait_urls[user.pk] = portrait_url

        self.other_batch_user = User.objects.create_user(
            email="other.001@demo.campusmatch.test",
            password=None,
            is_demo_seed=True,
            demo_seed_batch=OTHER_BATCH,
        )
        Profile.objects.create(user=self.other_batch_user, full_name="Other Demo")

    def _jpeg_bytes(self, seed):
        image = Image.new(
            "RGB",
            (512, 512),
            (seed % 255, (seed * 7) % 255, (seed * 17) % 255),
        )
        output = io.BytesIO()
        image.save(output, format="JPEG", quality=88)
        return output.getvalue()

    def _run_seed(self, *args):
        output = io.StringIO()
        call_command("seed_demo_social_activity", *args, stdout=output)
        return output.getvalue()

    def _create_match(self, other, active=True):
        user1_id, user2_id = sorted((str(self.premium.pk), str(other.pk)))
        return Match.objects.create(
            user1_id=user1_id,
            user2_id=user2_id,
            is_active=active,
        )

    def _seeded_post_ids(self):
        return {
            _record_id("post", user.pk, slot)
            for user in self.demo_users[:POST_AUTHOR_COUNT]
            for slot in range(POSTS_PER_AUTHOR)
        }

    def _seeded_story_ids(self):
        return {_record_id("story", user.pk, 0) for user in self.demo_users}

    def test_seed_is_idempotent_batch_scoped_and_reuses_stored_portraits(self):
        incoming_like_ids = []
        for user in self.demo_users[:8]:
            incoming_like_ids.append(
                Like.objects.create(from_user=user, to_user=self.premium).pk
            )
        premium_password = self.premium.password
        premium_expiry = self.premium.subscription_ends_at

        first_output = self._run_seed()
        self.assertIn("Posts created: 40.", first_output)
        self.assertIn("Stories created: 25", first_output)
        self.assertIn("Eligible conversations/messages created: 0/0.", first_output)
        self.assertEqual(
            Post.objects.filter(id__in=self._seeded_post_ids()).count(), 40
        )
        self.assertEqual(
            PostPhoto.objects.filter(post_id__in=self._seeded_post_ids()).count(), 40
        )
        self.assertEqual(
            Comment.objects.filter(post_id__in=self._seeded_post_ids()).count(), 80
        )
        self.assertEqual(
            PostLike.objects.filter(post_id__in=self._seeded_post_ids()).count(), 200
        )
        self.assertEqual(
            Story.objects.filter(id__in=self._seeded_story_ids()).count(), 25
        )
        self.assertEqual(
            StoryView.objects.filter(story_id__in=self._seeded_story_ids()).count(), 75
        )
        self.assertEqual(
            StoryLike.objects.filter(story_id__in=self._seeded_story_ids()).count(), 25
        )
        self.assertEqual(
            Notification.objects.filter(
                notification_type="post_like",
                delivery_key__startswith="post_like:",
            ).count(),
            200,
        )
        self.assertEqual(
            Notification.objects.filter(
                notification_type="story_liked",
                delivery_key__startswith="story_liked:",
            ).count(),
            25,
        )
        self.assertEqual(
            Notification.objects.filter(
                notification_type="started_following",
                delivery_key__startswith="follow:",
            ).count(),
            POST_AUTHOR_COUNT,
        )

        batch_posts = Post.objects.filter(
            author__is_demo_seed=True,
            author__demo_seed_batch=DEMO_BATCH,
        )
        self.assertEqual(batch_posts.count(), 40)
        self.assertFalse(Post.objects.filter(author=self.premium).exists())
        self.assertFalse(Post.objects.filter(author=self.other_batch_user).exists())
        self.assertFalse(Story.objects.filter(author=self.other_batch_user).exists())
        self.assertEqual(
            set(
                PostPhoto.objects.filter(post__in=batch_posts).values_list(
                    "image_url", flat=True
                )
            ),
            {
                self.portrait_urls[user.pk]
                for user in self.demo_users[:POST_AUTHOR_COUNT]
            },
        )
        self.assertEqual(
            Follow.objects.filter(
                follower=self.premium,
                following__in=self.demo_users[:POST_AUTHOR_COUNT],
            ).count(),
            POST_AUTHOR_COUNT,
        )
        self.assertEqual(
            set(Like.objects.filter(to_user=self.premium).values_list("id", flat=True)),
            set(incoming_like_ids),
        )
        self.assertFalse(
            Match.objects.filter(Q(user1=self.premium) | Q(user2=self.premium)).exists()
        )

        second_output = self._run_seed()
        self.assertIn("Posts created: 0.", second_output)
        self.assertIn("Post photos created: 0.", second_output)
        self.assertIn("Stories created: 0", second_output)
        self.assertEqual(
            Post.objects.filter(id__in=self._seeded_post_ids()).count(), 40
        )
        self.assertEqual(
            Story.objects.filter(id__in=self._seeded_story_ids()).count(), 25
        )
        self.assertEqual(
            Notification.objects.filter(metadata__demo_seed_batch=DEMO_BATCH).count(),
            POST_AUTHOR_COUNT * POSTS_PER_AUTHOR * POST_LIKE_ACTOR_COUNT
            + STORY_AUTHOR_COUNT
            + POST_AUTHOR_COUNT,
        )
        self.premium.refresh_from_db()
        self.assertEqual(self.premium.password, premium_password)
        self.assertEqual(self.premium.subscription_ends_at, premium_expiry)

    def test_seeded_posts_are_returned_by_the_real_home_feed_endpoint(self):
        self._run_seed()
        client = APIClient()
        client.force_authenticate(self.premium)

        response = client.get("/api/posts/feed/home/?page_size=50")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 40)
        self.assertEqual(len(response.data["results"]), 40)
        self.assertEqual(
            {row["id"] for row in response.data["results"]},
            {str(post_id) for post_id in self._seeded_post_ids()},
        )

    def test_existing_reverse_follow_does_not_create_a_mutual_follow_or_match(self):
        Follow.objects.create(
            follower=self.demo_users[0],
            following=self.premium,
        )
        match_count = Match.objects.count()

        output = self._run_seed()

        self.assertFalse(
            Follow.objects.filter(
                follower=self.premium,
                following=self.demo_users[0],
            ).exists()
        )
        self.assertEqual(Match.objects.count(), match_count)
        self.assertFalse(Post.objects.filter(author=self.demo_users[0]).exists())
        self.assertIn("Feed relationships established: 20.", output)

    def test_active_stories_are_visible_and_do_not_create_premium_views(self):
        self._run_seed()
        client = APIClient()
        client.force_authenticate(self.premium)

        response = client.get("/api/stories/active/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), STORY_AUTHOR_COUNT)
        self.assertTrue(
            all(
                story.expires_at > timezone.now() + timedelta(hours=23)
                for story in Story.objects.filter(id__in=self._seeded_story_ids())
            )
        )
        self.assertFalse(
            StoryView.objects.filter(
                story_id__in=self._seeded_story_ids(),
                viewer=self.premium,
            ).exists()
        )
        self.assertFalse(
            StoryLike.objects.filter(
                story_id__in=self._seeded_story_ids(),
                user=self.premium,
            ).exists()
        )
        self.assertEqual(
            {row["id"] for row in response.data},
            {
                str(story_id)
                for story_id in self._seeded_story_ids()
                if Story.objects.filter(id=story_id).exists()
            },
        )

    def test_expired_seeded_stories_are_refreshed_without_duplicates(self):
        self._run_seed()
        story = Story.objects.get(id=_record_id("story", self.demo_users[0].pk, 0))
        story.expires_at = timezone.now() - timedelta(minutes=1)
        story.save(update_fields=["expires_at"])

        self._run_seed()

        story.refresh_from_db()
        self.assertEqual(Story.objects.filter(pk=story.pk).count(), 1)
        self.assertGreater(
            story.expires_at,
            timezone.now() + timedelta(hours=23),
        )

    def test_rerun_repairs_story_audience_and_cached_counters(self):
        self._run_seed()
        story = Story.objects.get(id=_record_id("story", self.demo_users[0].pk, 0))
        view = StoryView.objects.filter(story=story).first()
        StoryAudience.objects.filter(story=story, viewer_id=view.viewer_id).delete()
        Story.objects.filter(pk=story.pk).update(
            likes_count_cached=0,
            replies_count_cached=0,
            audience_count_cached=0,
        )

        self._run_seed()

        story.refresh_from_db()
        self.assertTrue(
            StoryAudience.objects.filter(
                story=story,
                viewer_id=view.viewer_id,
                has_viewed=True,
            ).exists()
        )
        self.assertEqual(story.likes_count_cached, 1)
        self.assertEqual(story.replies_count_cached, 0)
        self.assertEqual(story.audience_count_cached, 3)
        self.assertEqual(StoryView.objects.filter(story=story).count(), 3)
        self.assertEqual(StoryLike.objects.filter(story=story).count(), 1)

    def test_seeding_creates_only_in_app_notifications_without_push_delivery(self):
        with (
            patch("services.create_like_notification") as create_like_notification,
            patch("services.create_follow_notification") as create_follow_notification,
            patch(
                "services.notification_service.send_notification"
            ) as send_notification,
            patch(
                "services.notification_service._deliver_push_for_notification"
            ) as deliver_push,
        ):
            self._run_seed()

        create_like_notification.assert_not_called()
        create_follow_notification.assert_not_called()
        send_notification.assert_not_called()
        deliver_push.assert_not_called()
        seeded_notifications = Notification.objects.filter(
            metadata__demo_seed_batch=DEMO_BATCH
        )
        self.assertTrue(seeded_notifications.exists())
        self.assertTrue(
            all(
                notification.delivery_channels == [Notification.CHANNEL_IN_APP]
                for notification in seeded_notifications
            )
        )

    def test_chat_messages_require_an_existing_active_eligible_match(self):
        demo_sender = self.demo_users[20]
        demo_sender.is_premium = True
        demo_sender.subscription_ends_at = timezone.now() + timedelta(days=7)
        demo_sender.save(update_fields=["is_premium", "subscription_ends_at"])
        match = self._create_match(demo_sender, active=True)
        match_count = Match.objects.count()

        output = self._run_seed()

        messages = list(Message.objects.filter(match=match).order_by("created_at"))
        self.assertEqual(len(messages), len(CHAT_EXCHANGES))
        self.assertEqual(
            [message.sender_id for message in messages],
            [demo_sender.pk, self.premium.pk, demo_sender.pk],
        )
        self.assertEqual(
            [message.content for message in messages],
            list(CHAT_EXCHANGES),
        )
        self.assertEqual(
            [message.created_at for message in messages],
            sorted(message.created_at for message in messages),
        )
        self.assertEqual(Match.objects.count(), match_count)
        match.refresh_from_db()
        self.assertTrue(match.is_active)
        self.assertIn("Eligible conversations/messages created: 1/3.", output)

    def test_inactive_and_unauthorized_matches_are_not_changed_or_messaged(self):
        inactive_demo = self.demo_users[0]
        inactive_match = self._create_match(inactive_demo, active=False)
        unauthorized_demo = self.demo_users[1]
        unauthorized_match = self._create_match(unauthorized_demo, active=True)
        match_count = Match.objects.count()

        output = self._run_seed()

        self.assertEqual(Message.objects.count(), 0)
        self.assertEqual(Match.objects.count(), match_count)
        inactive_match.refresh_from_db()
        unauthorized_match.refresh_from_db()
        self.assertFalse(inactive_match.is_active)
        self.assertTrue(unauthorized_match.is_active)
        self.assertIn(
            "Basic non-verified chat requires both users to follow each other.", output
        )

    def test_chat_exchange_respects_existing_three_message_tier_cap(self):
        demo_sender = self.demo_users[20]
        demo_sender.is_verified = True
        demo_sender.save(update_fields=["is_verified"])
        self.premium.is_verified = True
        self.premium.save(update_fields=["is_verified"])
        match = self._create_match(demo_sender, active=True)
        for content in ("Existing message one", "Existing message two"):
            Message.objects.create(
                match=match,
                sender=demo_sender,
                content=content,
            )

        output = self._run_seed()

        self.assertEqual(Message.objects.filter(match=match).count(), 2)
        self.assertIn(
            "Basic verified accounts are limited to 3 messages per match.",
            output,
        )

    def test_premium_fields_and_incoming_likes_are_unchanged(self):
        incoming_like_ids = {
            Like.objects.create(from_user=user, to_user=self.premium).pk
            for user in self.demo_users[:8]
        }
        account_before = {
            "password": self.premium.password,
            "email": self.premium.email,
            "is_premium": self.premium.is_premium,
            "subscription_ends_at": self.premium.subscription_ends_at,
            "is_verified": self.premium.is_verified,
            "campus_id": self.premium.campus_id,
            "campus_email": self.premium.campus_email,
        }

        self._run_seed()

        self.premium.refresh_from_db()
        self.assertEqual(
            {
                "password": self.premium.password,
                "email": self.premium.email,
                "is_premium": self.premium.is_premium,
                "subscription_ends_at": self.premium.subscription_ends_at,
                "is_verified": self.premium.is_verified,
                "campus_id": self.premium.campus_id,
                "campus_email": self.premium.campus_email,
            },
            account_before,
        )
        self.assertEqual(
            set(Like.objects.filter(to_user=self.premium).values_list("id", flat=True)),
            incoming_like_ids,
        )
        self.assertFalse(
            Match.objects.filter(Q(user1=self.premium) | Q(user2=self.premium)).exists()
        )

    def test_cleanup_removes_only_owned_records_and_retains_user_activity(self):
        demo_sender = self.demo_users[20]
        demo_sender.is_premium = True
        demo_sender.subscription_ends_at = timezone.now() + timedelta(days=7)
        demo_sender.save(update_fields=["is_premium", "subscription_ends_at"])
        match = self._create_match(demo_sender, active=True)
        incoming_like = Like.objects.create(
            from_user=self.demo_users[0], to_user=self.premium
        )
        self._run_seed()

        retained_post = Post.objects.get(
            id=_record_id("post", self.demo_users[0].pk, 0)
        )
        PostLike.objects.create(
            post=retained_post,
            user=self.premium,
            reaction_type=PostLike.REACTION_LOVE,
        )
        retained_story = Story.objects.get(
            id=_record_id("story", self.demo_users[0].pk, 0)
        )
        StoryView.objects.create(story=retained_story, viewer=self.premium)
        seeded_message = Message.objects.get(id=_record_id("chat_message", match.pk, 0))
        seeded_message.is_read = True
        seeded_message.read_at = timezone.now()
        seeded_message.save(update_fields=["is_read", "read_at"])
        MessageReaction.objects.create(
            message=seeded_message,
            user=self.premium,
            emoji="❤️",
        )

        unrelated_post = Post.objects.create(
            author=self.demo_users[0],
            caption="Created outside the social seeder.",
        )
        unrelated_story = Story.objects.create(
            author=self.demo_users[1],
            image_url=self.portrait_urls[self.demo_users[1].pk],
            caption="Created outside the social seeder.",
            expires_at=timezone.now() + timedelta(hours=24),
        )
        other_batch_post = Post.objects.create(
            author=self.other_batch_user,
            caption="Another demo batch.",
        )
        existing_match_count = Match.objects.count()

        output = self._run_seed("--remove-demo-social")

        self.assertIn(
            "Retained for non-demo activity or unverified content: "
            "1 posts, 1 stories, 1 messages",
            output,
        )
        self.assertTrue(Post.objects.filter(pk=retained_post.pk).exists())
        self.assertTrue(Story.objects.filter(pk=retained_story.pk).exists())
        self.assertTrue(Message.objects.filter(pk=seeded_message.pk).exists())
        self.assertTrue(Message.objects.get(pk=seeded_message.pk).is_read)
        self.assertTrue(Post.objects.filter(pk=unrelated_post.pk).exists())
        self.assertTrue(Story.objects.filter(pk=unrelated_story.pk).exists())
        self.assertTrue(Post.objects.filter(pk=other_batch_post.pk).exists())
        self.assertFalse(
            Post.objects.filter(id__in=self._seeded_post_ids())
            .exclude(pk=retained_post.pk)
            .exists()
        )
        self.assertFalse(
            Story.objects.filter(id__in=self._seeded_story_ids())
            .exclude(pk=retained_story.pk)
            .exists()
        )
        self.assertEqual(Match.objects.count(), existing_match_count)
        self.assertTrue(Match.objects.get(pk=match.pk).is_active)
        self.assertTrue(Like.objects.filter(pk=incoming_like.pk).exists())
        self.assertTrue(
            Follow.objects.filter(
                id=_record_id("feed_follow", self.premium.pk, retained_post.author_id)
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=retained_post.author,
                notification_type="post_like",
                metadata__demo_seed_batch=DEMO_BATCH,
            ).exists()
        )

    def test_edited_seeded_post_is_retained_during_cleanup(self):
        self._run_seed()
        post = Post.objects.get(id=_record_id("post", self.demo_users[0].pk, 0))
        post.caption = "A genuine edit to the demo post."
        post.save(update_fields=["caption"])
        photo = PostPhoto.objects.get(post=post)
        photo.image_url = self.portrait_urls[self.demo_users[20].pk]
        photo.save(update_fields=["image_url"])

        self._run_seed("--remove-demo-social")

        post.refresh_from_db()
        photo.refresh_from_db()
        self.assertEqual(post.caption, "A genuine edit to the demo post.")
        self.assertEqual(photo.image_url, self.portrait_urls[self.demo_users[20].pk])
        self.assertTrue(Post.objects.filter(pk=post.pk).exists())
        self.assertTrue(
            Notification.objects.filter(
                metadata__demo_seed_target_id=str(post.pk),
                metadata__demo_seed_batch=DEMO_BATCH,
            ).exists()
        )

    def test_edited_seeded_story_is_retained_during_cleanup(self):
        self._run_seed()
        story = Story.objects.get(id=_record_id("story", self.demo_users[0].pk, 0))
        story.caption = "A genuine edit to the demo story."
        story.image_url = self.portrait_urls[self.demo_users[20].pk]
        story.save(update_fields=["caption", "image_url"])

        self._run_seed("--remove-demo-social")

        story.refresh_from_db()
        self.assertEqual(story.caption, "A genuine edit to the demo story.")
        self.assertEqual(story.image_url, self.portrait_urls[self.demo_users[20].pk])
        self.assertTrue(Story.objects.filter(pk=story.pk).exists())
        self.assertTrue(
            Notification.objects.filter(
                metadata__demo_seed_target_id=str(story.pk),
                metadata__demo_seed_batch=DEMO_BATCH,
            ).exists()
        )

    def test_rerun_does_not_overwrite_edited_post_or_story_content(self):
        self._run_seed()
        post = Post.objects.get(id=_record_id("post", self.demo_users[0].pk, 0))
        story = Story.objects.get(id=_record_id("story", self.demo_users[0].pk, 0))
        post.caption = "Keep this post edit."
        post.save(update_fields=["caption"])
        story.caption = "Keep this story edit."
        story.save(update_fields=["caption"])

        self._run_seed()

        post.refresh_from_db()
        story.refresh_from_db()
        self.assertEqual(post.caption, "Keep this post edit.")
        self.assertEqual(story.caption, "Keep this story edit.")

    def test_cleanup_preserves_messages_referenced_by_notifications(self):
        demo_sender = self.demo_users[20]
        demo_sender.is_premium = True
        demo_sender.subscription_ends_at = timezone.now() + timedelta(days=7)
        demo_sender.save(update_fields=["is_premium", "subscription_ends_at"])
        match = self._create_match(demo_sender, active=True)
        self._run_seed()
        message = Message.objects.get(id=_record_id("chat_message", match.pk, 0))
        notification = Notification.objects.create(
            recipient=self.premium,
            actor=demo_sender,
            notification_type="message",
            delivery_key=f"genuine-message:{message.pk}",
            metadata={"match_id": str(match.pk), "message_id": str(message.pk)},
        )

        self._run_seed("--remove-demo-social")

        self.assertTrue(Message.objects.filter(pk=message.pk).exists())
        self.assertTrue(Notification.objects.filter(pk=notification.pk).exists())
        self.assertFalse(
            Message.objects.filter(match=match).exclude(pk=message.pk).exists()
        )

    def test_cleanup_preserves_genuine_notifications_and_referenced_content(self):
        self._run_seed()
        post = Post.objects.get(id=_record_id("post", self.demo_users[0].pk, 0))
        story = Story.objects.get(id=_record_id("story", self.demo_users[1].pk, 0))
        genuine_post_notification = Notification.objects.create(
            recipient=post.author,
            actor=self.premium,
            notification_type="post_comment",
            delivery_key=f"genuine-post:{post.pk}",
            metadata={"post_id": str(post.pk), "source": "genuine"},
        )
        genuine_story_notification = Notification.objects.create(
            recipient=story.author,
            actor=self.premium,
            notification_type="story_liked",
            delivery_key=f"genuine-story:{story.pk}",
            metadata={"story_id": str(story.pk), "source": "genuine"},
        )

        self._run_seed("--remove-demo-social")

        self.assertTrue(Post.objects.filter(pk=post.pk).exists())
        self.assertTrue(Story.objects.filter(pk=story.pk).exists())
        self.assertTrue(
            Notification.objects.filter(pk=genuine_post_notification.pk).exists()
        )
        self.assertTrue(
            Notification.objects.filter(pk=genuine_story_notification.pk).exists()
        )

    def test_cleanup_removes_owned_notifications_after_demo_actor_deletion(self):
        self._run_seed()
        post = Post.objects.get(id=_record_id("post", self.demo_users[0].pk, 0))
        like = PostLike.objects.filter(post=post).select_related("user").first()
        notification = Notification.objects.get(
            recipient=post.author,
            delivery_key=f"post_like:{post.pk}:{like.user_id}",
        )
        like.user.delete()
        notification.refresh_from_db()
        self.assertIsNone(notification.actor_id)

        self._run_seed("--remove-demo-social")

        self.assertFalse(Notification.objects.filter(pk=notification.pk).exists())
        self.assertFalse(Post.objects.filter(pk=post.pk).exists())

    def test_cleanup_removes_all_owned_content_and_is_idempotent(self):
        self._run_seed()

        first_output = self._run_seed("--remove-demo-social")
        second_output = self._run_seed("--remove-demo-social")

        self.assertIn("40 posts", first_output)
        self.assertIn("25 stories", first_output)
        self.assertEqual(Post.objects.filter(id__in=self._seeded_post_ids()).count(), 0)
        self.assertEqual(
            Story.objects.filter(id__in=self._seeded_story_ids()).count(), 0
        )
        self.assertEqual(Follow.objects.filter(follower=self.premium).count(), 0)
        self.assertEqual(
            Notification.objects.filter(
                notification_type__in=[
                    "post_like",
                    "story_liked",
                    "started_following",
                ]
            ).count(),
            0,
        )
        self.assertIn("0 posts", second_output)
        self.assertIn("0 stories", second_output)
