from datetime import timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import Notification
from discovery.models import Follow
from posts.models import Comment, CommentLike, Post, PostLike
from profiles.models import Photo, Profile


User = get_user_model()


class PostReactionAndCommentTests(APITestCase):
    def setUp(self):
        self.author = User.objects.create_user(
            email="author@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.author, full_name="Author One")

        self.viewer = User.objects.create_user(
            email="viewer@example.com",
            password="password123",
        )
        self.viewer_profile = Profile.objects.create(
            user=self.viewer, full_name="Viewer Two"
        )
        Photo.objects.create(
            profile=self.viewer_profile,
            image_url="https://example.com/viewer.jpg",
            is_primary=True,
        )

        self.post = Post.objects.create(
            author=self.author,
            caption="Campus vibes",
        )

    def test_default_like_endpoint_toggles_love_reaction(self):
        self.client.force_authenticate(self.viewer)

        first_response = self.client.post(
            f"/api/posts/{self.post.id}/like/",
            {},
            format="json",
        )
        self.assertEqual(first_response.status_code, 201)
        self.assertEqual(first_response.data["reaction_type"], PostLike.REACTION_LOVE)
        self.assertEqual(first_response.data["likes_count"], 1)
        self.assertEqual(first_response.data["my_reaction"], PostLike.REACTION_LOVE)
        self.assertEqual(
            PostLike.objects.filter(post=self.post, user=self.viewer).count(), 1
        )

        second_response = self.client.post(
            f"/api/posts/{self.post.id}/like/",
            {},
            format="json",
        )
        self.assertEqual(second_response.status_code, 200)
        self.assertTrue(second_response.data["removed"])
        self.assertIsNone(second_response.data["reaction_type"])
        self.assertEqual(second_response.data["likes_count"], 0)
        self.assertEqual(
            PostLike.objects.filter(post=self.post, user=self.viewer).count(), 0
        )

    def test_posting_different_reaction_replaces_existing_one(self):
        self.client.force_authenticate(self.viewer)

        self.client.post(
            f"/api/posts/{self.post.id}/like/",
            {"reaction_type": PostLike.REACTION_FIRE},
            format="json",
        )
        response = self.client.post(
            f"/api/posts/{self.post.id}/like/",
            {"reaction_type": PostLike.REACTION_LAUGH},
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["reaction_type"], PostLike.REACTION_LAUGH)
        self.assertEqual(
            PostLike.objects.filter(post=self.post, user=self.viewer).count(),
            1,
        )
        self.assertEqual(
            PostLike.objects.get(post=self.post, user=self.viewer).reaction_type,
            PostLike.REACTION_LAUGH,
        )
        self.assertEqual(
            response.data["reaction_counts"],
            [{"reaction": PostLike.REACTION_LAUGH, "count": 1}],
        )

    def test_comment_response_includes_author_avatar(self):
        self.client.force_authenticate(self.viewer)

        response = self.client.post(
            f"/api/posts/{self.post.id}/comment/",
            {"text": "This is lovely"},
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(Comment.objects.filter(post=self.post).count(), 1)
        self.assertEqual(response.data["author_name"], "Viewer Two")
        self.assertEqual(
            response.data["author_photo"], "https://example.com/viewer.jpg"
        )
        self.assertEqual(response.data["likes_count"], 0)
        self.assertFalse(response.data["is_liked"])

    def test_comment_like_endpoint_toggles_state(self):
        self.client.force_authenticate(self.viewer)
        comment = Comment.objects.create(
            post=self.post,
            author=self.author,
            text="Nice take",
        )

        first_response = self.client.post(
            f"/api/posts/{self.post.id}/comment_like/",
            {"comment_id": str(comment.id)},
            format="json",
        )
        self.assertEqual(first_response.status_code, 201)
        self.assertFalse(first_response.data["removed"])
        self.assertEqual(first_response.data["comment"]["likes_count"], 1)
        self.assertTrue(first_response.data["comment"]["is_liked"])
        self.assertEqual(
            CommentLike.objects.filter(comment=comment, user=self.viewer).count(),
            1,
        )

        second_response = self.client.post(
            f"/api/posts/{self.post.id}/comment_like/",
            {"comment_id": str(comment.id)},
            format="json",
        )
        self.assertEqual(second_response.status_code, 200)
        self.assertTrue(second_response.data["removed"])
        self.assertEqual(second_response.data["comment"]["likes_count"], 0)
        self.assertFalse(second_response.data["comment"]["is_liked"])
        self.assertEqual(
            CommentLike.objects.filter(comment=comment, user=self.viewer).count(),
            0,
        )

    def test_comment_creates_notification_for_post_author(self):
        self.client.force_authenticate(self.viewer)

        response = self.client.post(
            f"/api/posts/{self.post.id}/comment/",
            {"text": "This is properly wired now"},
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        notification = Notification.objects.filter(
            recipient=self.author,
            actor=self.viewer,
            notification_type="post_comment",
        ).first()
        self.assertIsNotNone(notification)
        self.assertEqual(notification.metadata.get("post_id"), str(self.post.id))
        self.assertEqual(notification.metadata.get("comment_id"), response.data["id"])
        self.assertEqual(
            notification.metadata.get("preview"),
            "This is properly wired now",
        )

        self.client.force_authenticate(self.author)
        notifications_response = self.client.get("/api/auth/notifications/")
        self.assertEqual(notifications_response.status_code, 200)
        post_comment_rows = [
            item
            for item in notifications_response.data["results"]
            if item["notification_type"] == "post_comment"
        ]
        self.assertEqual(len(post_comment_rows), 1)
        self.assertEqual(
            post_comment_rows[0]["notification_payload"]["postId"],
            str(self.post.id),
        )
        self.assertEqual(
            post_comment_rows[0]["notification_payload"]["commentId"],
            response.data["id"],
        )

    def test_comment_like_creates_notification_for_comment_author(self):
        comment = Comment.objects.create(
            post=self.post,
            author=self.author,
            text="Nice take",
        )

        self.client.force_authenticate(self.viewer)
        response = self.client.post(
            f"/api/posts/{self.post.id}/comment_like/",
            {"comment_id": str(comment.id)},
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        notification = Notification.objects.filter(
            recipient=self.author,
            actor=self.viewer,
            notification_type="comment_like",
        ).first()
        self.assertIsNotNone(notification)
        self.assertEqual(notification.metadata.get("post_id"), str(self.post.id))
        self.assertEqual(notification.metadata.get("comment_id"), str(comment.id))
        self.assertEqual(notification.metadata.get("preview"), "Nice take")

        self.client.force_authenticate(self.author)
        notifications_response = self.client.get("/api/auth/notifications/")
        self.assertEqual(notifications_response.status_code, 200)
        comment_like_rows = [
            item
            for item in notifications_response.data["results"]
            if item["notification_type"] == "comment_like"
        ]
        self.assertEqual(len(comment_like_rows), 1)
        self.assertEqual(
            comment_like_rows[0]["notification_payload"]["postId"],
            str(self.post.id),
        )
        self.assertEqual(
            comment_like_rows[0]["notification_payload"]["commentId"],
            str(comment.id),
        )


class HomeFeedPostOptionsTests(APITestCase):
    def setUp(self):
        self.viewer = User.objects.create_user(
            email="viewer_feed_options@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.viewer, full_name="Viewer")

        self.author_a = User.objects.create_user(
            email="author_a@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.author_a, full_name="Author A")

        self.author_b = User.objects.create_user(
            email="author_b@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.author_b, full_name="Author B")

        Follow.objects.create(follower=self.viewer, following=self.author_a)
        Follow.objects.create(follower=self.viewer, following=self.author_b)

        self.post_a = Post.objects.create(author=self.author_a, caption="A post")
        self.post_b = Post.objects.create(author=self.author_b, caption="B post")

        self.client.force_authenticate(self.viewer)

    def test_mute_author_hides_posts_from_home_feed(self):
        before = self.client.get("/api/posts/feed/home/")
        self.assertEqual(before.status_code, 200)
        before_ids = {row["id"] for row in before.data["results"]}
        self.assertIn(str(self.post_a.id), before_ids)

        mute_response = self.client.post(f"/api/posts/{self.post_a.id}/mute_author/")
        self.assertEqual(mute_response.status_code, 200)
        self.assertTrue(mute_response.data["muted"])

        after = self.client.get("/api/posts/feed/home/")
        self.assertEqual(after.status_code, 200)
        after_ids = {row["id"] for row in after.data["results"]}
        self.assertNotIn(str(self.post_a.id), after_ids)

    def test_see_fewer_deprioritizes_author_in_home_feed(self):
        response = self.client.post(f"/api/posts/{self.post_b.id}/see_fewer/")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["seen_fewer"])

        feed = self.client.get("/api/posts/feed/home/")
        self.assertEqual(feed.status_code, 200)
        results = feed.data["results"]
        self.assertGreaterEqual(len(results), 2)
        self.assertEqual(str(results[0]["author_id"]), str(self.author_a.id))

    def test_cannot_set_feed_preference_on_own_post(self):
        own_post = Post.objects.create(author=self.viewer, caption="my own")

        response = self.client.post(f"/api/posts/{own_post.id}/mute_author/")
        self.assertEqual(response.status_code, 403)


class MyPostsPermissionsTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            email="owner_myposts@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.owner, full_name="Owner User")

        self.other = User.objects.create_user(
            email="other_myposts@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.other, full_name="Other User")

        self.owner_post = Post.objects.create(author=self.owner, caption="Owner post")
        self.other_post = Post.objects.create(author=self.other, caption="Other post")

        self.client.force_authenticate(self.owner)

    def test_my_posts_endpoint_returns_only_current_user_posts(self):
        response = self.client.get("/api/posts/my-posts/")
        self.assertEqual(response.status_code, 200)
        results = response.data.get("results", [])
        ids = {row["id"] for row in results}

        self.assertIn(str(self.owner_post.id), ids)
        self.assertNotIn(str(self.other_post.id), ids)

    def test_owner_can_edit_caption_within_15_minutes(self):
        response = self.client.patch(
            f"/api/posts/{self.owner_post.id}/",
            {"caption": "Updated quickly"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.owner_post.refresh_from_db()
        self.assertEqual(self.owner_post.caption, "Updated quickly")

    def test_owner_cannot_edit_caption_after_15_minutes(self):
        Post.objects.filter(id=self.owner_post.id).update(
            created_at=timezone.now() - timedelta(minutes=16)
        )

        response = self.client.patch(
            f"/api/posts/{self.owner_post.id}/",
            {"caption": "Too late"},
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    def test_non_owner_cannot_edit_post(self):
        self.client.force_authenticate(self.other)

        response = self.client.patch(
            f"/api/posts/{self.owner_post.id}/",
            {"caption": "Nope"},
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    def test_update_rejects_non_caption_fields(self):
        response = self.client.patch(
            f"/api/posts/{self.owner_post.id}/",
            {"caption": "Still fine", "video_url": "https://example.com/video.mp4"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
