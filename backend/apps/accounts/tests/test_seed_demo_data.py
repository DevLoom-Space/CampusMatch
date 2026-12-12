import hashlib
import io
import tempfile
from datetime import timedelta
from unittest.mock import patch

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from accounts.demo_portraits import PortraitSourceError, SyntheticPortrait
from accounts.management.commands.seed_demo_data import (
    DEMO_BATCH,
    DEMO_EMAIL_DOMAIN,
    PREMIUM_TEST_EMAIL,
)
from accounts.models import User
from campuses.models import Campus
from discovery.models import Like
from matches.models import Match
from payments.models import SubscriptionPlan
from payments.utils import has_active_premium
from profiles.models import Photo, Profile
from referrals.models import ReferralCode


def _fake_portraits(counts_by_gender):
    portraits = {"male": [], "female": []}
    index = 0
    for gender, count in counts_by_gender.items():
        for _ in range(count):
            image = Image.new(
                "RGB",
                (512, 512),
                (index % 256, (index * 13) % 256, (index * 29) % 256),
            )
            output = io.BytesIO()
            image.save(output, format="JPEG", quality=90)
            content = output.getvalue()
            portraits[gender].append(
                SyntheticPortrait(
                    gender=gender,
                    content=content,
                    sha256=hashlib.sha256(content).hexdigest(),
                    source_name=f"synthetic-{index}.jpg",
                )
            )
            index += 1
    return portraits


class SeedDemoDataCommandTests(TestCase):
    def setUp(self):
        self.media_dir = tempfile.TemporaryDirectory()
        self.media_settings = override_settings(MEDIA_ROOT=self.media_dir.name)
        self.media_settings.enable()
        self.addCleanup(self.media_settings.disable)
        self.addCleanup(self.media_dir.cleanup)

        self.campus = Campus.objects.create(
            name="Kenyatta University",
            short_code="KU",
            domains=["ku.ac.ke"],
            is_active=True,
        )
        self.other_campus = Campus.objects.create(
            name="University of Nairobi",
            short_code="UON",
            domains=["uonbi.ac.ke"],
            is_active=True,
        )
        self.plan, _ = SubscriptionPlan.objects.get_or_create(
            code="30d",
            defaults={
                "name": "30 Days",
                "amount": 499,
                "duration_days": 30,
                "is_active": True,
            },
        )
        self.plan.name = "30 Days"
        self.plan.duration_days = 30
        self.plan.is_active = True
        self.plan.save(update_fields=["name", "duration_days", "is_active"])

    @patch(
        "accounts.management.commands.seed_demo_data.download_synthetic_portraits",
        side_effect=_fake_portraits,
    )
    def test_seed_is_idempotent_and_profiles_are_discoverable(self, download):
        viewer = User.objects.create_user(
            email="real.viewer@example.com",
            password="viewer-password",
        )
        Profile.objects.create(user=viewer)

        call_command("seed_demo_data")
        first_expiry = User.objects.get(email=PREMIUM_TEST_EMAIL).subscription_ends_at
        call_command("seed_demo_data")
        self.assertEqual(download.call_count, 2)

        demo_users = User.objects.filter(
            is_demo_seed=True,
            demo_seed_batch=DEMO_BATCH,
        )
        self.assertEqual(demo_users.count(), 100)
        self.assertEqual(Photo.objects.filter(profile__user__in=demo_users).count(), 100)
        self.assertEqual(
            Profile.objects.filter(
                user__in=demo_users,
                is_complete=True,
                full_name__gt="",
                major__gt="",
                year_of_study__gt="",
                avatar_image_url__gt="",
            ).count(),
            100,
        )
        self.assertFalse(demo_users.filter(is_verified=True).exists())
        self.assertFalse(demo_users.filter(is_email_verified=True).exists())
        self.assertFalse(demo_users.exclude(campus__is_active=True).exists())

        client = APIClient()
        client.force_authenticate(viewer)
        first_page = client.get("/api/discovery/feed/?page_size=50&page=1")
        second_page = client.get("/api/discovery/feed/?page_size=50&page=2")
        self.assertEqual(first_page.status_code, 200)
        self.assertEqual(second_page.status_code, 200)
        self.assertEqual(first_page.data["count"], 100)
        discovered_ids = {
            item["user_id"]
            for item in first_page.data["results"] + second_page.data["results"]
        }
        self.assertEqual(discovered_ids, {str(user.id) for user in demo_users})

        premium_user = User.objects.get(email=PREMIUM_TEST_EMAIL)
        self.assertTrue(has_active_premium(premium_user))
        self.assertEqual(premium_user.subscription_ends_at, first_expiry)
        self.assertGreaterEqual(
            premium_user.subscription_ends_at,
            timezone.now() + timedelta(days=29),
        )

    @patch(
        "accounts.management.commands.seed_demo_data.download_synthetic_portraits",
        side_effect=_fake_portraits,
    )
    def test_remove_deletes_only_this_batch_and_keeps_premium_account(self, download):
        manual_user = User.objects.create_user(
            email=f"demo.999@{DEMO_EMAIL_DOMAIN}",
            password="manual-password",
        )
        unrelated_demo = User.objects.create_user(
            email="other.demo@campusmatch.test",
            password="manual-password",
            is_demo_seed=True,
            demo_seed_batch="another_seed_command",
        )

        call_command("seed_demo_data")
        call_command("seed_demo_data", "--remove-demo-data")
        download.assert_called_once()

        self.assertFalse(
            User.objects.filter(
                is_demo_seed=True,
                demo_seed_batch=DEMO_BATCH,
            ).exists()
        )
        self.assertTrue(User.objects.filter(id=manual_user.id).exists())
        self.assertTrue(User.objects.filter(id=unrelated_demo.id).exists())
        self.assertTrue(User.objects.filter(email=PREMIUM_TEST_EMAIL).exists())

    def test_premium_only_preserves_existing_credentials_and_other_account_fields(self):
        existing = User.objects.create_user(
            email=PREMIUM_TEST_EMAIL,
            password="never-overwrite-this",
            campus=self.campus,
            is_email_verified=True,
        )
        Profile.objects.create(user=existing, full_name="Existing Account")
        password_hash = existing.password

        call_command("seed_demo_data", "--premium-only")

        existing.refresh_from_db()
        self.assertEqual(existing.password, password_hash)
        self.assertEqual(existing.campus_id, self.campus.id)
        self.assertTrue(existing.is_email_verified)
        self.assertEqual(existing.profile.full_name, "Existing Account")
        self.assertTrue(has_active_premium(existing))
        self.assertGreaterEqual(
            existing.subscription_ends_at,
            timezone.now() + timedelta(days=29),
        )

    def test_new_premium_account_is_unverified_and_has_unusable_password(self):
        call_command("seed_demo_data", "--premium-only")

        user = User.objects.get(email=PREMIUM_TEST_EMAIL)
        self.assertFalse(user.has_usable_password())
        self.assertFalse(user.is_email_verified)
        self.assertFalse(user.is_verified)
        self.assertFalse(user.is_campus_user)
        self.assertIsNone(user.campus_email)
        self.assertTrue(has_active_premium(user))
        self.assertTrue(Profile.objects.filter(user=user).exists())
        self.assertTrue(ReferralCode.objects.filter(user=user).exists())

    def test_revoke_clears_only_the_test_entitlement(self):
        user = User.objects.create_user(
            email=PREMIUM_TEST_EMAIL,
            password="keep-this-password",
            is_premium=True,
            subscription_ends_at=timezone.now() + timedelta(days=10),
        )
        password_hash = user.password

        call_command("seed_demo_data", "--revoke-premium")

        user.refresh_from_db()
        self.assertFalse(user.is_premium)
        self.assertIsNone(user.subscription_ends_at)
        self.assertEqual(user.password, password_hash)

    @patch(
        "accounts.management.commands.seed_demo_data.download_synthetic_portraits",
        side_effect=PortraitSourceError("source unavailable"),
    )
    def test_portrait_download_failure_does_not_create_accounts(self, download):
        with self.assertRaises(CommandError):
            call_command("seed_demo_data")

        download.assert_called_once()
        self.assertFalse(
            User.objects.filter(
                is_demo_seed=True,
                demo_seed_batch=DEMO_BATCH,
            ).exists()
        )
        self.assertFalse(User.objects.filter(email=PREMIUM_TEST_EMAIL).exists())

    @patch(
        "accounts.management.commands.seed_demo_data.download_synthetic_portraits"
    )
    def test_seed_refuses_unmarked_reserved_email_before_download(self, download):
        existing = User.objects.create_user(
            email=f"demo.001@{DEMO_EMAIL_DOMAIN}",
            password="keep-this-password",
        )
        password_hash = existing.password

        with self.assertRaises(CommandError):
            call_command("seed_demo_data")

        download.assert_not_called()
        existing.refresh_from_db()
        self.assertEqual(existing.password, password_hash)
        self.assertFalse(
            User.objects.filter(
                is_demo_seed=True,
                demo_seed_batch=DEMO_BATCH,
            ).exists()
        )

    @patch(
        "accounts.management.commands.seed_demo_data.download_synthetic_portraits"
    )
    def test_railway_seed_requires_a_mounted_media_root(self, download):
        with (
            patch.dict(
                "os.environ",
                {
                    "RAILWAY_ENVIRONMENT": "production",
                    "MEDIA_ROOT": self.media_dir.name,
                },
            ),
            patch(
                "accounts.management.commands.seed_demo_data.os.path.ismount",
                return_value=False,
            ),
            self.assertRaises(CommandError),
        ):
            call_command("seed_demo_data")

        download.assert_not_called()
        self.assertFalse(
            User.objects.filter(
                is_demo_seed=True,
                demo_seed_batch=DEMO_BATCH,
            ).exists()
        )

    @patch(
        "accounts.management.commands.seed_demo_data.download_synthetic_portraits",
        side_effect=_fake_portraits,
    )
    def test_prepare_matching_adds_demo_likes_that_create_matches_on_swipe(
        self, download
    ):
        viewer = User.objects.create_user(
            email=PREMIUM_TEST_EMAIL,
            password="test-password",
        )
        Profile.objects.create(
            user=viewer,
            gender="male",
            looking_for_gender="female",
        )

        call_command("seed_demo_data", "--prepare-matching")
        download.assert_called_once()

        incoming_likes = Like.objects.filter(to_user=viewer)
        self.assertEqual(incoming_likes.count(), 8)
        target = incoming_likes.first().from_user
        client = APIClient()
        client.force_authenticate(viewer)
        response = client.post(f"/api/discovery/like/{target.id}/")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(
            Match.objects.filter(user1__in=[viewer, target], user2__in=[viewer, target]).exists()
        )
