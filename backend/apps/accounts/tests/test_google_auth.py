from unittest.mock import patch
import jwt

from django.contrib.auth import get_user_model
from django.test import override_settings
from rest_framework.test import APITestCase

from profiles.models import Profile


@override_settings(GOOGLE_OAUTH_CLIENT_IDS=["google-client.apps.googleusercontent.com"])
class GoogleAuthenticationTests(APITestCase):
    def test_normal_login_still_returns_jwt_pair(self):
        get_user_model().objects.create_user(
            email="normal.login@example.com",
            password="password123",
        )

        response = self.client.post(
            "/api/auth/login/",
            {"email": "normal.login@example.com", "password": "password123"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)

    @patch("accounts.serializers.jwt.decode")
    @patch("accounts.serializers.jwt.PyJWKClient")
    def test_existing_user_is_linked_and_returns_jwt(self, jwks_client_class, decode):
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

    @patch("accounts.serializers.jwt.decode")
    @patch("accounts.serializers.jwt.PyJWKClient")
    def test_new_user_is_created_without_campus_verification(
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

    @patch("accounts.serializers.jwt.PyJWKClient")
    def test_invalid_token_is_rejected(self, jwks_client_class):
        jwks_client_class.side_effect = Exception("invalid key")

        response = self.client.post(
            "/api/auth/google/",
            {"id_token": "invalid-token"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)

    @patch("accounts.serializers.jwt.decode")
    @patch("accounts.serializers.jwt.PyJWKClient")
    def test_wrong_audience_is_rejected(self, jwks_client_class, decode):
        jwks_client_class.return_value.get_signing_key_from_jwt.return_value.key = object()
        decode.side_effect = jwt.InvalidAudienceError("wrong audience")

        response = self.client.post(
            "/api/auth/google/",
            {"id_token": "wrong-audience-token"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)

    @patch("accounts.serializers.jwt.decode")
    @patch("accounts.serializers.jwt.PyJWKClient")
    def test_unverified_google_email_is_rejected(self, jwks_client_class, decode):
        jwks_client_class.return_value.get_signing_key_from_jwt.return_value.key = object()
        decode.return_value = {
            "sub": "google-subject-unverified",
            "email": "unverified@example.com",
            "email_verified": False,
            "aud": "google-client.apps.googleusercontent.com",
        }

        response = self.client.post(
            "/api/auth/google/",
            {"id_token": "valid-token"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("verification", str(response.data).lower())

    @patch("accounts.serializers.jwt.decode")
    @patch("accounts.serializers.jwt.PyJWKClient")
    def test_missing_subject_is_rejected(self, jwks_client_class, decode):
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
