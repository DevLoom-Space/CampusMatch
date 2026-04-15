from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
from unittest.mock import patch

from profiles.models import Photo, Profile


User = get_user_model()


class UsernameSystemTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email="william@example.com",
            password="password123",
        )
        Profile.objects.create(user=self.user, full_name="William Kariuki")

    def test_create_user_auto_generates_username(self):
        generated_user = User.objects.create_user(
            email="ann.wanjiku@example.com",
            password="password123",
        )

        self.assertTrue(bool(generated_user.username))
        self.assertEqual(generated_user.username, "ann.wanjiku")

    def test_my_profile_returns_username_fields(self):
        self.client.force_authenticate(self.user)

        response = self.client.get("/api/profile/me/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["username"], self.user.username)
        self.assertEqual(response.data["display_handle"], f"@{self.user.username}")

    def test_username_availability_endpoint_reports_taken_and_available(self):
        self.client.force_authenticate(self.user)

        taken = self.client.get(
            "/api/profile/username/availability/",
            {"username": self.user.username},
        )
        available = self.client.get(
            "/api/profile/username/availability/",
            {"username": "william.kariuki"},
        )

        self.assertEqual(taken.status_code, 200)
        self.assertTrue(taken.data["available"])
        self.assertTrue(taken.data["is_current_user"])

        self.assertEqual(available.status_code, 200)
        self.assertTrue(available.data["available"])
        self.assertEqual(available.data["username"], "william.kariuki")

    def test_profile_update_can_change_username(self):
        self.client.force_authenticate(self.user)

        response = self.client.patch(
            "/api/profile/me/",
            {"username": "William.Kariuki"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual(self.user.username, "william.kariuki")
        self.assertEqual(response.data["display_handle"], "@william.kariuki")

    def test_profile_update_rejects_taken_username(self):
        other_user = User.objects.create_user(
            email="taken@example.com",
            password="password123",
            username="taken.name",
        )
        Profile.objects.create(user=other_user, full_name="Taken Name")

        self.client.force_authenticate(self.user)
        response = self.client.patch(
            "/api/profile/me/",
            {"username": "taken.name"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("username", response.data)

    def test_my_profile_falls_back_to_avatar_image_url_in_photos_payload(self):
        profile = self.user.profile
        profile.avatar_image_url = "https://example.com/avatar.jpg"
        profile.save(update_fields=["avatar_image_url"])

        self.client.force_authenticate(self.user)
        response = self.client.get("/api/profile/me/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["avatar_image_url"], profile.avatar_image_url)
        self.assertEqual(len(response.data["photos"]), 1)
        self.assertEqual(response.data["photos"][0]["image_url"], profile.avatar_image_url)

    def test_profile_update_avatar_image_url_creates_primary_photo(self):
        self.client.force_authenticate(self.user)

        response = self.client.patch(
            "/api/profile/me/",
            {"avatar_image_url": "http://example.com/media/new-avatar.jpg"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(
            Photo.objects.filter(
                profile=self.user.profile,
                image_url="http://example.com/media/new-avatar.jpg",
                is_primary=True,
            ).exists()
        )

    def test_my_profile_omits_missing_local_avatar_urls(self):
        profile = self.user.profile
        profile.avatar_image_url = "http://example.com/media/missing/avatar.jpg"
        profile.save(update_fields=["avatar_image_url"])

        self.client.force_authenticate(self.user)
        with patch("profiles.media.default_storage.exists", return_value=False):
            response = self.client.get("/api/profile/me/")

        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.data["avatar_image_url"])
        self.assertEqual(response.data["photos"], [])
