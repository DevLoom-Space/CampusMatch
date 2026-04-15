from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from .models import Referral, ReferralCode


User = get_user_model()


class MyReferralViewTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="referral-owner@example.com",
            password="password123",
        )

    def test_referral_view_creates_missing_code_and_returns_share_payload(self):
        ReferralCode.objects.filter(user=self.user).delete()
        self.client.force_authenticate(self.user)

        response = self.client.get("/api/referrals/me/")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["code"])
        self.assertEqual(response.data["target_referrals"], 3)
        self.assertEqual(response.data["needed_for_reward"], 3)
        self.assertEqual(response.data["reward_hours"], 24)
        self.assertTrue(response.data["share_url"].startswith("campusmatch://signup?ref="))
        self.assertIn(response.data["code"], response.data["share_url"])
        self.assertIn(response.data["code"], response.data["share_message"])
        self.assertTrue(ReferralCode.objects.filter(user=self.user).exists())

    def test_referral_view_reports_live_progress(self):
        self.client.force_authenticate(self.user)
        ReferralCode.objects.get_or_create(user=self.user, defaults={"code": "OWNER12345"})

        referred_one = User.objects.create_user(
            email="friend-one@example.com",
            password="password123",
        )
        referred_two = User.objects.create_user(
            email="friend-two@example.com",
            password="password123",
        )
        Referral.objects.create(referrer=self.user, referred_user=referred_one)
        Referral.objects.create(referrer=self.user, referred_user=referred_two)

        response = self.client.get("/api/referrals/me/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["referrals_count"], 2)
        self.assertEqual(response.data["needed_for_reward"], 1)
