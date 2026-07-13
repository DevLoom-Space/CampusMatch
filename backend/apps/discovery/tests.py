from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APITestCase, APIRequestFactory

from campuses.models import Campus
from discovery.models import DailySwipe, Follow
from matches.models import Match
from accounts.models import Notification, UserBlock
from profiles.models import Profile, Photo
from discovery.serializers import PublicProfileSerializer

User = get_user_model()


class PremiumLikeFlowTests(APITestCase):
    def setUp(self):
        self.premium_user = User.objects.create_user(
            email="premium_user@example.com",
            password="password123",
        )
        self.premium_user.is_premium = True
        self.premium_user.subscription_ends_at = timezone.now() + timedelta(days=3)
        self.premium_user.save(update_fields=["is_premium", "subscription_ends_at"])

        self.target_user = User.objects.create_user(
            email="target_user@example.com",
            password="password123",
        )

    def test_premium_like_does_not_create_match_without_reverse_like(self):
        self.client.force_authenticate(self.premium_user)

        response = self.client.post(
            f"/api/discovery/like/{self.target_user.id}/",
            {},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data.get("liked"))
        self.assertFalse(response.data.get("match"))
        self.assertTrue(response.data.get("message_request_available"))
        self.assertEqual(Match.objects.count(), 0)

    def test_like_creates_profile_like_notification_for_target(self):
        self.client.force_authenticate(self.premium_user)

        response = self.client.post(
            f"/api/discovery/like/{self.target_user.id}/",
            {},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        notif = (
            Notification.objects.filter(recipient=self.target_user)
            .order_by("-created_at")
            .first()
        )
        self.assertIsNotNone(notif)
        self.assertEqual(notif.notification_type, "profile_like")


class PublicProfileAvatarConsistencyTests(APITestCase):
    def setUp(self):
        self.viewer = User.objects.create_user(
            email="viewer_public_profile@example.com",
            password="password123",
        )
        self.target_user = User.objects.create_user(
            email="target_public_profile@example.com",
            password="password123",
            username="anita.njeri",
        )
        self.target_profile = Profile.objects.create(
            user=self.target_user,
            full_name="Anita Njeri",
            bio="Design systems, campus coffee, and calm playlists.",
        )
        self.primary_photo = Photo.objects.create(
            profile=self.target_profile,
            image_url="https://example.com/photos/anita-primary.jpg",
            is_primary=True,
        )
        self.secondary_photo = Photo.objects.create(
            profile=self.target_profile,
            image_url="https://example.com/photos/anita-secondary.jpg",
            is_primary=False,
        )

    def test_public_profile_returns_primary_photo_and_orders_it_first(self):
        self.client.force_authenticate(self.viewer)

        response = self.client.get(f"/api/discovery/profile/{self.target_user.id}/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["primary_photo"], self.primary_photo.image_url)
        self.assertGreaterEqual(len(response.data["photos"]), 2)
        self.assertEqual(response.data["photos"][0], self.primary_photo.image_url)
        self.assertIn(self.secondary_photo.image_url, response.data["photos"])

    def test_public_profile_hides_last_active_status_when_last_seen_is_private(self):
        self.target_user.last_seen_visibility = "nobody"
        self.target_user.save(update_fields=["last_seen_visibility"])
        self.target_profile.last_active_at = timezone.now() - timedelta(hours=3)
        self.target_profile.save(update_fields=["last_active_at"])

        self.client.force_authenticate(self.viewer)
        response = self.client.get(f"/api/discovery/profile/{self.target_user.id}/")

        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.data["last_active_status"])


class DailySwipeLimitTests(APITestCase):
    def setUp(self):
        self.verified_basic_user = User.objects.create_user(
            email="verified_basic@example.com",
            password="password123",
            is_verified=True,
        )
        self.non_verified_basic_user = User.objects.create_user(
            email="non_verified_basic@example.com",
            password="password123",
            is_verified=False,
        )
        self.target_user = User.objects.create_user(
            email="swipe_target@example.com",
            password="password123",
        )

    def test_verified_basic_user_is_limited_to_30_swipes_per_day(self):
        today = timezone.localdate()
        DailySwipe.objects.create(
            user=self.verified_basic_user,
            date=today,
            swipe_count=30,
        )
        self.client.force_authenticate(self.verified_basic_user)

        response = self.client.post(
            f"/api/discovery/like/{self.target_user.id}/",
            {},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.data["error"],
            "Your 30 swipes per day are used up.",
        )

        feed_response = self.client.get("/api/discovery/feed/")

        self.assertEqual(feed_response.status_code, 200)
        self.assertEqual(feed_response.data["limit"], 30)
        self.assertEqual(feed_response.data["used"], 30)
        self.assertEqual(feed_response.data["remaining"], 0)
        self.assertEqual(feed_response.data["reset_date"], str(today))
        self.assertEqual(
            feed_response.data["message"],
            "Your 30 swipes per day are used up.",
        )

    def test_non_verified_basic_user_has_the_same_30_swipes_per_day_limit(self):
        today = timezone.localdate()
        DailySwipe.objects.create(
            user=self.non_verified_basic_user,
            date=today,
            swipe_count=30,
        )
        self.client.force_authenticate(self.non_verified_basic_user)

        response = self.client.post(
            f"/api/discovery/pass/{self.target_user.id}/",
            {},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.data["error"],
            "Your 30 swipes per day are used up.",
        )

    def test_swipe_limit_resets_with_a_new_localdate_bucket(self):
        yesterday = timezone.localdate() - timedelta(days=1)
        DailySwipe.objects.create(
            user=self.non_verified_basic_user,
            date=yesterday,
            swipe_count=30,
        )
        self.client.force_authenticate(self.non_verified_basic_user)

        response = self.client.post(
            f"/api/discovery/pass/{self.target_user.id}/",
            {},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["passed"])
        self.assertEqual(response.data["swipes_left"], 29)
        self.assertTrue(
            DailySwipe.objects.filter(
                user=self.non_verified_basic_user,
                date=timezone.localdate(),
                swipe_count=1,
            ).exists()
        )


class DiscoveryEligibilityTests(APITestCase):
    def setUp(self):
        self.viewer_campus = Campus.objects.create(
            name="Kenyatta University",
            short_code="KU",
        )
        self.related_campus = Campus.objects.create(
            name="University of Nairobi",
            short_code="UON",
        )
        self.other_campus = Campus.objects.create(
            name="Strathmore University",
            short_code="SU",
        )
        self.viewer = User.objects.create_user(
            email="viewer@example.com",
            password="password123",
            username="viewer.user",
            campus=self.viewer_campus,
        )
        self.viewer_profile = Profile.objects.create(
            user=self.viewer,
            full_name="Viewer User",
            year_of_study="3",
            major="Computer Science",
            avatar_image_url="https://example.com/viewer.jpg",
        )

    def _create_complete_profile(
        self,
        *,
        email: str,
        username: str,
        verified: bool = False,
        campus=None,
        major: str = "Business",
        year_of_study: str = "2",
        last_active_at=None,
    ):
        user = User.objects.create_user(
            email=email,
            password="password123",
            username=username,
            is_verified=verified,
            campus=campus or self.viewer_campus,
        )
        profile = Profile.objects.create(
            user=user,
            full_name="Complete User",
            year_of_study=year_of_study,
            major=major,
            avatar_image_url=f"https://example.com/{username}.jpg",
            last_active_at=last_active_at or timezone.now(),
        )
        return user, profile

    def test_self_excluded_from_discovery_feed(self):
        self.client.force_authenticate(self.viewer)

        response = self.client.get("/api/discovery/feed/")

        self.assertEqual(response.status_code, 200)
        self.assertNotIn(
            str(self.viewer.id), [item["user_id"] for item in response.data["results"]]
        )

    def test_blocked_users_are_excluded_in_both_directions(self):
        blocked_by_me, _ = self._create_complete_profile(
            email="blocked_by_me@example.com",
            username="blocked.me",
        )
        blocked_me, _ = self._create_complete_profile(
            email="blocked_me@example.com",
            username="blocked.them",
        )

        UserBlock.objects.create(blocker=self.viewer, blocked_user=blocked_by_me)
        UserBlock.objects.create(blocker=blocked_me, blocked_user=self.viewer)

        self.client.force_authenticate(self.viewer)
        response = self.client.get("/api/discovery/feed/")

        self.assertEqual(response.status_code, 200)
        result_ids = {item["user_id"] for item in response.data["results"]}
        self.assertNotIn(str(blocked_by_me.id), result_ids)
        self.assertNotIn(str(blocked_me.id), result_ids)

    def test_incomplete_profiles_do_not_appear(self):
        missing_major_user = User.objects.create_user(
            email="missing-major@example.com",
            password="password123",
            username="missing.major",
        )
        Profile.objects.create(
            user=missing_major_user,
            full_name="Missing Major",
            year_of_study="2",
            avatar_image_url="https://example.com/missing-major.jpg",
        )

        missing_year_user = User.objects.create_user(
            email="missing-year@example.com",
            password="password123",
            username="missing.year",
        )
        Profile.objects.create(
            user=missing_year_user,
            full_name="Missing Year",
            major="Engineering",
            avatar_image_url="https://example.com/missing-year.jpg",
        )

        missing_photo_user = User.objects.create_user(
            email="missing-photo@example.com",
            password="password123",
            username="missing.photo",
        )
        Profile.objects.create(
            user=missing_photo_user,
            full_name="Missing Photo",
            year_of_study="1",
            major="Arts",
        )

        self.client.force_authenticate(self.viewer)
        response = self.client.get("/api/discovery/feed/")

        self.assertEqual(response.status_code, 200)
        result_ids = {item["user_id"] for item in response.data["results"]}
        self.assertNotIn(str(missing_major_user.id), result_ids)
        self.assertNotIn(str(missing_year_user.id), result_ids)
        self.assertNotIn(str(missing_photo_user.id), result_ids)

    def test_verified_users_rank_ahead_of_non_verified_users(self):
        verified_user, _ = self._create_complete_profile(
            email="verified@example.com",
            username="verified.user",
            verified=True,
        )
        non_verified_user, _ = self._create_complete_profile(
            email="nonverified@example.com",
            username="nonverified.user",
            verified=False,
        )

        self.client.force_authenticate(self.viewer)
        response = self.client.get("/api/discovery/feed/")

        self.assertEqual(response.status_code, 200)
        result_ids = [item["user_id"] for item in response.data["results"]]
        self.assertIn(str(verified_user.id), result_ids)
        self.assertIn(str(non_verified_user.id), result_ids)
        self.assertLess(
            result_ids.index(str(verified_user.id)),
            result_ids.index(str(non_verified_user.id)),
        )

    def test_non_verified_complete_users_still_appear(self):
        non_verified_user, _ = self._create_complete_profile(
            email="eligible@example.com",
            username="eligible.user",
            verified=False,
        )

        self.client.force_authenticate(self.viewer)
        response = self.client.get("/api/discovery/feed/")

        self.assertEqual(response.status_code, 200)
        result_ids = {item["user_id"] for item in response.data["results"]}
        self.assertIn(str(non_verified_user.id), result_ids)

    def test_same_campus_users_rank_ahead_of_verified_other_campus_users(self):
        same_campus_user, _ = self._create_complete_profile(
            email="same-campus@example.com",
            username="same.campus",
            verified=False,
            campus=self.viewer_campus,
            major="Computer Science",
            year_of_study="3",
        )
        verified_other_campus_user, _ = self._create_complete_profile(
            email="verified-other-campus@example.com",
            username="verified.other",
            verified=True,
            campus=self.other_campus,
            major="Architecture",
            year_of_study="1",
        )

        self.client.force_authenticate(self.viewer)
        response = self.client.get("/api/discovery/feed/")

        self.assertEqual(response.status_code, 200)
        result_ids = [item["user_id"] for item in response.data["results"]]
        self.assertIn(str(same_campus_user.id), result_ids)
        self.assertIn(str(verified_other_campus_user.id), result_ids)
        self.assertLess(
            result_ids.index(str(same_campus_user.id)),
            result_ids.index(str(verified_other_campus_user.id)),
        )

    def test_related_campus_users_rank_ahead_of_unrelated_campuses_for_home_context(
        self,
    ):
        social_anchor = User.objects.create_user(
            email="anchor@example.com",
            password="password123",
            username="social.anchor",
            campus=self.related_campus,
        )
        Follow.objects.create(follower=self.viewer, following=social_anchor)

        related_campus_user, _ = self._create_complete_profile(
            email="related-campus@example.com",
            username="related.campus",
            campus=self.related_campus,
            major="Economics",
            year_of_study="2",
        )
        unrelated_campus_user, _ = self._create_complete_profile(
            email="other-campus@example.com",
            username="other.campus",
            campus=self.other_campus,
            major="Economics",
            year_of_study="2",
        )

        self.client.force_authenticate(self.viewer)
        response = self.client.get("/api/discovery/feed/?context=home_inline")

        self.assertEqual(response.status_code, 200)
        result_ids = [item["user_id"] for item in response.data["results"]]
        self.assertIn(str(related_campus_user.id), result_ids)
        self.assertIn(str(unrelated_campus_user.id), result_ids)
        self.assertLess(
            result_ids.index(str(related_campus_user.id)),
            result_ids.index(str(unrelated_campus_user.id)),
        )


# Additional tests from test_mutuals.py to ensure mutuals serializer behavior
from django.contrib.auth import get_user_model
from rest_framework.test import APIRequestFactory
from profiles.models import Profile
from .serializers import PublicProfileSerializer
from .models import Follow


class MutualsSerializerTest(APITestCase):
    def test_mutuals_count_and_list(self):
        User = get_user_model()
        viewer = User.objects.create_user(
            username="viewer", email="viewer@example.com", password="pass"
        )
        target = User.objects.create_user(
            username="target", email="target@example.com", password="pass"
        )
        mutual = User.objects.create_user(
            username="mutual", email="mutual@example.com", password="pass"
        )

        # create profiles
        Profile.objects.create(user=viewer)
        Profile.objects.create(user=target)
        Profile.objects.create(user=mutual)

        # viewer follows mutual, mutual follows target -> mutual connection for target
        Follow.objects.create(follower=viewer, following=mutual)
        Follow.objects.create(follower=mutual, following=target)

        factory = APIRequestFactory()
        request = factory.get("/")
        request.user = viewer

        profile = target.profile
        serializer = PublicProfileSerializer(profile, context={"request": request})

        self.assertEqual(serializer.get_mutual_count(profile), 1)
        mutuals = serializer.get_mutuals(profile)
        self.assertEqual(len(mutuals), 1)
        self.assertEqual(mutuals[0]["username"], "mutual")


class GetFollowersKnownFilterTest(APITestCase):
    """Test the ?known=1 filter for /discovery/followers/ endpoint."""

    def setUp(self):
        self.viewer = User.objects.create_user(
            username="viewer", email="viewer@example.com", password="pass"
        )
        self.target = User.objects.create_user(
            username="target", email="target@example.com", password="pass"
        )
        self.known_follower = User.objects.create_user(
            username="known_follower", email="known@example.com", password="pass"
        )
        self.unknown_follower = User.objects.create_user(
            username="unknown_follower", email="unknown@example.com", password="pass"
        )

        # Create profiles
        Profile.objects.create(user=self.viewer)
        Profile.objects.create(user=self.target)
        Profile.objects.create(user=self.known_follower)
        Profile.objects.create(user=self.unknown_follower)

        # Setup follows: viewer follows known_follower (but not unknown_follower)
        Follow.objects.create(follower=self.viewer, following=self.known_follower)

        # Both followers follow target
        Follow.objects.create(follower=self.known_follower, following=self.target)
        Follow.objects.create(follower=self.unknown_follower, following=self.target)

    def test_get_followers_without_known_filter_returns_all(self):
        """Without ?known=1, should return all followers."""
        self.client.force_authenticate(self.viewer)
        response = self.client.get(f"/api/discovery/followers/{self.target.id}/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 2)
        follower_ids = {item["user_id"] for item in response.data["results"]}
        self.assertIn(str(self.known_follower.id), follower_ids)
        self.assertIn(str(self.unknown_follower.id), follower_ids)

    def test_get_followers_with_known_filter_returns_only_known(self):
        """With ?known=1, should return only followers the viewer already follows."""
        self.client.force_authenticate(self.viewer)
        response = self.client.get(
            f"/api/discovery/followers/{self.target.id}/?known=1"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            response.data["results"][0]["user_id"], str(self.known_follower.id)
        )

    def test_get_followers_with_known_true_string(self):
        """?known=true should also work."""
        self.client.force_authenticate(self.viewer)
        response = self.client.get(
            f"/api/discovery/followers/{self.target.id}/?known=true"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            response.data["results"][0]["user_id"], str(self.known_follower.id)
        )

    def test_get_followers_with_known_yes_string(self):
        """?known=yes should also work."""
        self.client.force_authenticate(self.viewer)
        response = self.client.get(
            f"/api/discovery/followers/{self.target.id}/?known=yes"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            response.data["results"][0]["user_id"], str(self.known_follower.id)
        )


class FollowMutualsCacheInvalidationTest(APITestCase):
    def setUp(self):
        self.actor = User.objects.create_user(
            username="actor", email="actor@example.com", password="pass"
        )
        self.target = User.objects.create_user(
            username="target-cache", email="target-cache@example.com", password="pass"
        )
        self.related_viewer = User.objects.create_user(
            username="related-viewer",
            email="related-viewer@example.com",
            password="pass",
        )

        Profile.objects.create(user=self.actor)
        Profile.objects.create(user=self.target)
        Profile.objects.create(user=self.related_viewer)

        Follow.objects.create(follower=self.related_viewer, following=self.actor)

    def test_follow_invalidates_related_viewer_mutuals_cache_version(self):
        cache_key = f"mutuals:v:{self.related_viewer.id}"
        cache.set(cache_key, 5, None)

        self.client.force_authenticate(self.actor)
        response = self.client.post(f"/api/discovery/follow/{self.target.id}/")

        self.assertEqual(response.status_code, 201)
        self.assertEqual(cache.get(cache_key), 6)

    def test_unfollow_invalidates_related_viewer_mutuals_cache_version(self):
        Follow.objects.create(follower=self.actor, following=self.target)
        cache_key = f"mutuals:v:{self.related_viewer.id}"
        cache.set(cache_key, 10, None)

        self.client.force_authenticate(self.actor)
        response = self.client.post(f"/api/discovery/unfollow/{self.target.id}/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(cache.get(cache_key), 11)
