from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.management import call_command
from django.db import IntegrityError
from django.db.models import Q
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.demo_seeding import (
    DEMO_SEED_BATCH,
    LEGACY_SEED_BIOS,
    LEGACY_SEED_MAJORS,
)
from profiles.models import Profile
from profiles.models import Photo
from accounts.models import (
    FeedbackSubmission,
    EmailVerificationCode,
    Notification,
    PasswordResetCode,
    UserBlock,
)
from campuses.models import Campus
from chat.models import Message, MessageRequest
from matches.models import Match
from posts.models import Post
from stories.models import Story


User = get_user_model()


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    DEBUG=True,
)
class RegisterEmailNormalizationTests(APITestCase):
    def test_signup_rejects_existing_email_case_insensitively(self):
        User.objects.create_user(
            email="erick@gmail.com",
            password="password123",
        )

        response = self.client.post(
            "/api/auth/register/",
            {"email": "Erick@gmail.com", "password": "password123"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("email", response.data)
        self.assertIn("already exists", str(response.data["email"]).lower())
        self.assertEqual(User.objects.filter(email__iexact="erick@gmail.com").count(), 1)

    def test_signup_rejects_existing_email_with_trailing_space(self):
        User.objects.create_user(
            email="erick@gmail.com",
            password="password123",
        )

        response = self.client.post(
            "/api/auth/register/",
            {"email": "erick@gmail.com ", "password": "password123"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("email", response.data)
        self.assertIn("already exists", str(response.data["email"]).lower())
        self.assertEqual(User.objects.filter(email__iexact="erick@gmail.com").count(), 1)

    def test_signup_saves_completely_new_email_normalized(self):
        response = self.client.post(
            "/api/auth/register/",
            {"email": " New.Student@Example.COM ", "password": "password123"},
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        user = User.objects.get(email="new.student@example.com")
        self.assertEqual(user.email, "new.student@example.com")
        self.assertFalse(User.objects.filter(email__contains=" ").exists())

    def test_create_user_trims_and_lowercases_email_before_saving(self):
        user = User.objects.create_user(
            email=" Direct.User@Example.COM ",
            password="password123",
        )

        self.assertEqual(user.email, "direct.user@example.com")
        self.assertTrue(User.objects.filter(email="direct.user@example.com").exists())


class NotificationProfileLikeTests(APITestCase):
    def setUp(self):
        self.recipient = User.objects.create_user(
            email="recipient@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.recipient, full_name="Recipient")

        self.actor_one = User.objects.create_user(
            email="actor1@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.actor_one, full_name="Annah Wanjiku")

        self.actor_two = User.objects.create_user(
            email="actor2@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.actor_two, full_name="Rita Mutiso")

    def test_basic_user_gets_aggregated_profile_like_notification(self):
        Notification.objects.create(
            recipient=self.recipient,
            actor=self.actor_one,
            notification_type="profile_like",
            is_read=False,
        )
        Notification.objects.create(
            recipient=self.recipient,
            actor=self.actor_two,
            notification_type="profile_like",
            is_read=False,
        )

        self.client.force_authenticate(self.recipient)
        response = self.client.get("/api/auth/notifications/")

        self.assertEqual(response.status_code, 200)
        self.assertGreaterEqual(response.data["unread_count"], 2)

        results = response.data["results"]
        aggregated = [
            item
            for item in results
            if item["notification_type"] == "profile_like"
            and item["id"] == "profile_like_aggregate"
        ]
        self.assertEqual(len(aggregated), 1)
        self.assertIsNone(aggregated[0]["actor_id"])
        self.assertFalse(aggregated[0]["notification_payload"]["isPremiumViewable"])
        self.assertEqual(
            aggregated[0]["notification_payload"]["aggregatedLikeCount"], 2
        )

    def test_premium_user_gets_non_redacted_profile_like_notification(self):
        self.recipient.is_premium = True
        self.recipient.subscription_ends_at = timezone.now() + timedelta(days=7)
        self.recipient.save(update_fields=["is_premium", "subscription_ends_at"])

        Notification.objects.create(
            recipient=self.recipient,
            actor=self.actor_one,
            notification_type="profile_like",
            is_read=False,
        )

        self.client.force_authenticate(self.recipient)
        response = self.client.get("/api/auth/notifications/")

        self.assertEqual(response.status_code, 200)
        profile_like_rows = [
            item
            for item in response.data["results"]
            if item["notification_type"] == "profile_like"
        ]
        self.assertEqual(len(profile_like_rows), 1)
        self.assertEqual(profile_like_rows[0]["actor_id"], str(self.actor_one.id))
        self.assertTrue(
            profile_like_rows[0]["notification_payload"]["isPremiumViewable"]
        )

    def test_basic_user_gets_teaser_safe_profile_visit_notification(self):
        Notification.objects.create(
            recipient=self.recipient,
            actor=self.actor_one,
            notification_type="profile_visit",
            is_read=False,
        )

        self.client.force_authenticate(self.recipient)
        response = self.client.get("/api/auth/notifications/")

        self.assertEqual(response.status_code, 200)
        profile_visit_rows = [
            item
            for item in response.data["results"]
            if item["notification_type"] == "profile_visit"
        ]
        self.assertEqual(len(profile_visit_rows), 1)
        self.assertIsNone(profile_visit_rows[0]["actor_id"])
        self.assertIsNone(profile_visit_rows[0]["actor_avatar"])
        self.assertEqual(profile_visit_rows[0]["actor_name"], "Annah")
        self.assertFalse(
            profile_visit_rows[0]["notification_payload"]["isPremiumViewable"]
        )
        self.assertIsNone(profile_visit_rows[0]["notification_payload"]["viewerUserId"])
        self.assertEqual(
            profile_visit_rows[0]["notification_payload"]["gatedAction"],
            "upgrade_profile_viewers",
        )
        self.assertEqual(
            profile_visit_rows[0]["notification_payload"]["viewerFirstName"],
            "Annah",
        )

    def test_premium_user_gets_full_profile_visit_notification(self):
        self.recipient.is_premium = True
        self.recipient.subscription_ends_at = timezone.now() + timedelta(days=7)
        self.recipient.save(update_fields=["is_premium", "subscription_ends_at"])

        Notification.objects.create(
            recipient=self.recipient,
            actor=self.actor_one,
            notification_type="profile_visit",
            is_read=False,
        )

        self.client.force_authenticate(self.recipient)
        response = self.client.get("/api/auth/notifications/")

        self.assertEqual(response.status_code, 200)
        profile_visit_rows = [
            item
            for item in response.data["results"]
            if item["notification_type"] == "profile_visit"
        ]
        self.assertEqual(len(profile_visit_rows), 1)
        self.assertEqual(profile_visit_rows[0]["actor_id"], str(self.actor_one.id))
        self.assertEqual(profile_visit_rows[0]["actor_name"], "Annah")
        self.assertTrue(
            profile_visit_rows[0]["notification_payload"]["isPremiumViewable"]
        )
        self.assertEqual(
            profile_visit_rows[0]["notification_payload"]["viewerUserId"],
            str(self.actor_one.id),
        )

    def test_clear_all_notifications_removes_current_user_notifications(self):
        Notification.objects.create(
            recipient=self.recipient,
            actor=self.actor_one,
            notification_type="profile_visit",
            is_read=False,
        )
        Notification.objects.create(
            recipient=self.recipient,
            actor=self.actor_two,
            notification_type="profile_like",
            is_read=False,
        )

        self.client.force_authenticate(self.recipient)
        response = self.client.delete("/api/auth/notifications/clear-all/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            Notification.objects.filter(recipient=self.recipient).count(), 0
        )


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    DEBUG=True,
)
class PasswordResetFlowTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="resetme@example.com",
            password="password123",
        )

    def test_password_reset_request_creates_code_and_sends_email(self):
        response = self.client.post(
            "/api/auth/password-reset/request/",
            {"email": self.user.email},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["email"], self.user.email)
        self.assertEqual(PasswordResetCode.objects.filter(user=self.user).count(), 1)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("reset", mail.outbox[0].subject.lower())
        self.assertIn("campusmatch", mail.outbox[0].subject.lower())

    def test_password_reset_request_for_unknown_email_is_generic(self):
        response = self.client.post(
            "/api/auth/password-reset/request/",
            {"email": "unknown@example.com"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["email"], "unknown@example.com")
        self.assertEqual(PasswordResetCode.objects.count(), 0)
        self.assertEqual(len(mail.outbox), 0)

    def test_password_reset_verify_and_confirm_updates_password(self):
        request_response = self.client.post(
            "/api/auth/password-reset/request/",
            {"email": self.user.email},
            format="json",
        )

        self.assertEqual(request_response.status_code, 200)
        reset_code = PasswordResetCode.objects.get(user=self.user)

        verify_response = self.client.post(
            "/api/auth/password-reset/verify/",
            {"email": self.user.email, "code": reset_code.code},
            format="json",
        )

        self.assertEqual(verify_response.status_code, 200)
        reset_code.refresh_from_db()
        self.assertTrue(bool(reset_code.reset_token))
        self.assertIsNotNone(reset_code.verified_at)

        confirm_response = self.client.post(
            "/api/auth/password-reset/confirm/",
            {
                "email": self.user.email,
                "reset_token": verify_response.data["reset_token"],
                "password": "NewSecurePass123",
                "confirm_password": "NewSecurePass123",
            },
            format="json",
        )

        self.assertEqual(confirm_response.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("NewSecurePass123"))
        self.assertEqual(
            PasswordResetCode.objects.filter(user=self.user, is_used=False).count(),
            0,
        )

    def test_password_reset_confirm_requires_matching_passwords(self):
        self.client.post(
            "/api/auth/password-reset/request/",
            {"email": self.user.email},
            format="json",
        )
        reset_code = PasswordResetCode.objects.get(user=self.user)
        verify_response = self.client.post(
            "/api/auth/password-reset/verify/",
            {"email": self.user.email, "code": reset_code.code},
            format="json",
        )

        response = self.client.post(
            "/api/auth/password-reset/confirm/",
            {
                "email": self.user.email,
                "reset_token": verify_response.data["reset_token"],
                "password": "NewSecurePass123",
                "confirm_password": "Mismatch123",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("confirm_password", response.data)


class CampusEmailVerificationTests(APITestCase):
    def setUp(self):
        self.campus = Campus.objects.create(
            name="Kenya University",
            short_code="KU",
            domains=["students.ku.ac.ke", "ku.ac.ke"],
            is_active=True,
        )

        self.current_user = User.objects.create_user(
            email="personal.user@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.current_user, full_name="Personal User")

        self.owner_user = User.objects.create_user(
            email="owner@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.owner_user, full_name="Owner User")
        self.owner_user.campus = self.campus
        self.owner_user.campus_email = "6452.2024@students.ku.ac.ke"
        self.owner_user.is_campus_user = True
        self.owner_user.is_verified = True
        self.owner_user.verification_type = "email"
        self.owner_user.verification_status = "approved"
        self.owner_user.save(
            update_fields=[
                "campus",
                "campus_email",
                "is_campus_user",
                "is_verified",
                "verification_type",
                "verification_status",
            ]
        )

        self.client.force_authenticate(user=self.current_user)

    def test_request_rejects_existing_campus_email(self):
        response = self.client.post(
            "/api/auth/verify-email/",
            {"school_email": "6452.2024@students.ku.ac.ke"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.data["school_email"][0],
            "This campus email is already associated with another account.",
        )

    def test_confirm_rejects_campus_email_taken_after_code_request(self):
        requested_email = "new.student@students.ku.ac.ke"

        with patch(
            "services.notification_service.send_verification_email",
            return_value={"recipient_email": requested_email, "subject": "test"},
        ):
            request_response = self.client.post(
                "/api/auth/verify-email/",
                {"school_email": requested_email},
                format="json",
            )

        self.assertEqual(request_response.status_code, 200)

        code = (
            EmailVerificationCode.objects.filter(
                user=self.current_user,
                school_email=requested_email,
                is_used=False,
            )
            .order_by("-created_at")
            .first()
        )
        self.assertIsNotNone(code)

        conflicting_user = User.objects.create_user(
            email="second-owner@example.com",
            password="password123",
        )
        Profile.objects.create(user=conflicting_user, full_name="Second Owner")
        conflicting_user.campus = self.campus
        conflicting_user.campus_email = requested_email
        conflicting_user.is_campus_user = True
        conflicting_user.is_verified = True
        conflicting_user.verification_type = "email"
        conflicting_user.verification_status = "approved"
        conflicting_user.save(
            update_fields=[
                "campus",
                "campus_email",
                "is_campus_user",
                "is_verified",
                "verification_type",
                "verification_status",
            ]
        )

        confirm_response = self.client.post(
            "/api/auth/verify-email/confirm/",
            {"school_email": requested_email, "code": code.code},
            format="json",
        )

        self.assertEqual(confirm_response.status_code, 400)
        self.assertEqual(
            confirm_response.data["school_email"][0],
            "This campus email is already associated with another account.",
        )

    def test_campus_email_unique_constraint_is_enforced(self):
        shared_email = "unique.check@students.ku.ac.ke"

        first = User.objects.create_user(
            email="first@example.com",
            password="password123",
        )
        first.campus_email = shared_email
        first.save(update_fields=["campus_email"])

        second = User.objects.create_user(
            email="second@example.com",
            password="password123",
        )
        second.campus_email = shared_email

        with self.assertRaises(IntegrityError):
            second.save(update_fields=["campus_email"])


class ChangePasswordTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="changeme@example.com",
            password="OldPass123",
        )

    def test_change_password_requires_current_password(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(
            "/api/auth/password/change/",
            {
                "current_password": "WrongPass123",
                "new_password": "NewPass123",
                "confirm_password": "NewPass123",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("current_password", response.data)

    def test_change_password_updates_password(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(
            "/api/auth/password/change/",
            {
                "current_password": "OldPass123",
                "new_password": "NewPass123",
                "confirm_password": "NewPass123",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("NewPass123"))


class PrivacyBlockTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="blocker@example.com",
            password="password123",
            username="blocker.user",
        )
        Profile.objects.create(user=self.user, full_name="Blocker User")

        self.target = User.objects.create_user(
            email="target@example.com",
            password="password123",
            username="target.user",
        )
        Profile.objects.create(
            user=self.target,
            full_name="Target User",
            avatar_image_url="https://example.com/avatar.jpg",
        )

    def test_user_can_block_list_and_unblock_user(self):
        self.client.force_authenticate(self.user)

        create_response = self.client.post(
            "/api/auth/privacy/blocks/",
            {"username": "@target.user"},
            format="json",
        )

        self.assertEqual(create_response.status_code, 201)
        self.assertEqual(create_response.data["username"], "target.user")
        self.assertEqual(create_response.data["full_name"], "Target User")
        self.assertEqual(
            UserBlock.objects.filter(
                blocker=self.user, blocked_user=self.target
            ).count(),
            1,
        )

        list_response = self.client.get("/api/auth/privacy/blocks/")
        self.assertEqual(list_response.status_code, 200)
        self.assertEqual(len(list_response.data["results"]), 1)
        self.assertEqual(list_response.data["results"][0]["username"], "target.user")

        delete_response = self.client.delete(
            f"/api/auth/privacy/blocks/{create_response.data['id']}/"
        )
        self.assertEqual(delete_response.status_code, 200)
        self.assertFalse(
            UserBlock.objects.filter(
                blocker=self.user, blocked_user=self.target
            ).exists()
        )

    def test_user_cannot_block_self_or_duplicate_block(self):
        self.client.force_authenticate(self.user)

        self.assertEqual(
            self.client.post(
                "/api/auth/privacy/blocks/",
                {"username": "@blocker.user"},
                format="json",
            ).status_code,
            400,
        )

        self.assertEqual(
            self.client.post(
                "/api/auth/privacy/blocks/",
                {"username": "@target.user"},
                format="json",
            ).status_code,
            201,
        )

        duplicate_response = self.client.post(
            "/api/auth/privacy/blocks/",
            {"username": "@target.user"},
            format="json",
        )
        self.assertEqual(duplicate_response.status_code, 400)
        self.assertIn("username", duplicate_response.data)


class PrivacySettingsTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="privacy-settings@example.com",
            password="password123",
            username="privacy.settings",
        )
        Profile.objects.create(user=self.user, full_name="Privacy Settings")

    def test_user_can_view_and_update_last_seen_visibility(self):
        self.client.force_authenticate(self.user)

        get_response = self.client.get("/api/auth/privacy/settings/")
        self.assertEqual(get_response.status_code, 200)
        self.assertEqual(get_response.data["last_seen_visibility"], "everyone")

        patch_response = self.client.patch(
            "/api/auth/privacy/settings/",
            {"last_seen_visibility": "nobody"},
            format="json",
        )
        self.assertEqual(patch_response.status_code, 200)
        self.assertEqual(patch_response.data["last_seen_visibility"], "nobody")

        self.user.refresh_from_db()
        self.assertEqual(self.user.last_seen_visibility, "nobody")


class FeedbackSubmissionTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="feedback@example.com",
            password="password123",
            username="feedback.user",
        )
        Profile.objects.create(user=self.user, full_name="Feedback User")

    def test_authenticated_user_can_submit_feedback(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(
            "/api/auth/feedback/",
            {
                "category": "bug",
                "message": "The feed refresh gets stuck after opening notifications.",
                "source": "settings_help_feedback",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            response.data["message"], "Thanks! Your feedback has been sent."
        )
        self.assertEqual(FeedbackSubmission.objects.filter(user=self.user).count(), 1)
        submission = FeedbackSubmission.objects.get(user=self.user)
        self.assertEqual(submission.category, "bug")
        self.assertEqual(
            submission.message,
            "The feed refresh gets stuck after opening notifications.",
        )

    def test_feedback_requires_message_with_detail(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(
            "/api/auth/feedback/",
            {
                "category": "other",
                "message": "short",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("message", response.data)


class SeedSocialDemoCommandTests(APITestCase):
    def setUp(self):
        self.campus = Campus.objects.create(
            name="University of Nairobi",
            short_code="UON",
            domains=["uon.ac.ke"],
            is_active=True,
        )
        self.second_campus = Campus.objects.create(
            name="KCA University",
            short_code="KCA",
            domains=["kca.ac.ke"],
            is_active=True,
        )
        self.viewer = User.objects.create_user(
            email="real.viewer@example.com",
            password="password123",
            campus=self.campus,
            is_verified=True,
            verification_status="approved",
            verification_type="email",
        )
        Profile.objects.create(
            user=self.viewer,
            full_name="Real Viewer",
            major="Software Engineering",
            year_of_study="Year 4",
            bio="Manual account that must survive refreshes.",
        )

    def _create_legacy_demo_candidate(self):
        user = User.objects.create_user(
            email="brian.a1b2c3d4@uon.ac.ke",
            password="password123",
            campus=self.campus,
            is_verified=True,
            verification_status="approved",
            verification_type="email",
        )
        profile = Profile.objects.create(
            user=user,
            full_name="Brian",
            bio=next(iter(LEGACY_SEED_BIOS)),
            major=next(iter(LEGACY_SEED_MAJORS)),
            year_of_study="Year 3",
        )
        Photo.objects.create(
            profile=profile,
            image_url="https://i.pravatar.cc/500?img=7",
            is_primary=True,
        )
        return user

    def test_refresh_demo_removes_only_demo_accounts_and_keeps_manual_users(self):
        legacy_demo = self._create_legacy_demo_candidate()
        prefixed_demo = User.objects.create_user(
            email="seed.demo.old@campusmatch.test",
            password="password123",
            campus=self.second_campus,
            is_verified=True,
            verification_status="approved",
            verification_type="email",
        )
        Profile.objects.create(user=prefixed_demo, full_name="Seed Demo Old")

        Notification.objects.create(
            recipient=self.viewer,
            actor=prefixed_demo,
            notification_type="message",
            metadata={"preview": "hey there"},
        )

        call_command(
            "seed_social_demo",
            viewer_email=self.viewer.email,
            count=12,
            refresh_demo=True,
            seed=42,
        )

        self.viewer.refresh_from_db()
        self.assertTrue(User.objects.filter(id=self.viewer.id).exists())
        self.assertFalse(self.viewer.is_demo_seed)
        self.assertFalse(User.objects.filter(id=legacy_demo.id).exists())
        self.assertFalse(User.objects.filter(id=prefixed_demo.id).exists())
        self.assertEqual(
            User.objects.filter(
                is_demo_seed=True,
                demo_seed_batch=DEMO_SEED_BATCH,
            ).count(),
            12,
        )
        self.assertFalse(
            Notification.objects.filter(
                recipient=self.viewer, actor_id=prefixed_demo.id
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.viewer, actor__is_demo_seed=True
            ).exists()
        )

    def test_refresh_demo_seeds_posts_stories_matches_messages_and_requests(self):
        call_command(
            "seed_social_demo",
            viewer_email=self.viewer.email,
            count=14,
            refresh_demo=True,
            seed=7,
        )

        demo_users = User.objects.filter(
            is_demo_seed=True,
            demo_seed_batch=DEMO_SEED_BATCH,
        )

        self.assertGreaterEqual(demo_users.count(), 14)
        self.assertTrue(Post.objects.filter(author__in=demo_users).exists())
        self.assertTrue(Story.objects.filter(author__in=demo_users).exists())
        self.assertTrue(
            Match.objects.filter(Q(user1=self.viewer) | Q(user2=self.viewer)).exists()
        )
        self.assertTrue(
            Message.objects.filter(
                Q(match__user1=self.viewer) | Q(match__user2=self.viewer)
            ).exists()
        )
        self.assertGreaterEqual(
            MessageRequest.objects.filter(recipient=self.viewer).count(),
            3,
        )
        notification_types = set(
            Notification.objects.filter(recipient=self.viewer).values_list(
                "notification_type", flat=True
            )
        )
        self.assertTrue(
            {
                "profile_like",
                "profile_visit",
                "new_match",
                "message",
                "message_request",
                "story_liked",
            }.issubset(notification_types)
        )


class GoogleAuthenticationTests(APITestCase):
    @override_settings(GOOGLE_OAUTH_CLIENT_IDS=["google-client.apps.googleusercontent.com"])
    @patch("accounts.serializers.jwt.decode")
    @patch("accounts.serializers.jwt.PyJWKClient")
    def test_google_existing_user_links_subject_and_returns_jwt(
        self,
        jwks_client_class,
        decode,
    ):
        user = get_user_model().objects.create_user(
            email="google.viewer@example.com",
            password="password123",
        )
        Profile.objects.create(user=user, full_name="Google Viewer")
        jwks_client_class.return_value.get_signing_key_from_jwt.return_value.key = object()
        decode.return_value = {
            "sub": "google-subject-existing",
            "email": "google.viewer@example.com",
            "email_verified": True,
            "aud": "google-client.apps.googleusercontent.com",
        }

        response = self.client.post(
            "/api/auth/google/",
            {"id_token": "valid-token"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)
        self.assertFalse(response.data["created"])
        user.refresh_from_db()
        self.assertEqual(user.google_subject, "google-subject-existing")
        self.assertTrue(user.is_email_verified)

    @override_settings(GOOGLE_OAUTH_CLIENT_IDS=["google-client.apps.googleusercontent.com"])
    @patch("accounts.serializers.jwt.decode")
    @patch("accounts.serializers.jwt.PyJWKClient")
    def test_google_new_user_creates_account_without_campus_verification(
        self,
        jwks_client_class,
        decode,
    ):
        jwks_client_class.return_value.get_signing_key_from_jwt.return_value.key = object()
        decode.return_value = {
            "sub": "google-subject-new",
            "email": "google.new@example.com",
            "email_verified": True,
            "aud": "google-client.apps.googleusercontent.com",
        }

        response = self.client.post(
            "/api/auth/google/",
            {"id_token": "valid-token"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["created"])
        user = get_user_model().objects.get(email="google.new@example.com")
        self.assertEqual(user.google_subject, "google-subject-new")
        self.assertTrue(user.is_email_verified)
        self.assertFalse(user.is_verified)
        self.assertFalse(user.is_campus_user)

    @override_settings(GOOGLE_OAUTH_CLIENT_IDS=["google-client.apps.googleusercontent.com"])
    @patch("accounts.serializers.jwt.decode")
    @patch("accounts.serializers.jwt.PyJWKClient")
    def test_google_missing_subject_is_rejected(
        self,
        jwks_client_class,
        decode,
    ):
        jwks_client_class.return_value.get_signing_key_from_jwt.return_value.key = object()
        decode.return_value = {
            "email": "missing.subject@example.com",
            "email_verified": True,
            "aud": "google-client.apps.googleusercontent.com",
        }

        response = self.client.post(
            "/api/auth/google/",
            {"id_token": "valid-token"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("subject", str(response.data).lower())
