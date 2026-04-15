from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from posts.models import Post


User = get_user_model()


class ReportPostEndpointTests(APITestCase):
    def setUp(self):
        self.reporter = User.objects.create_user(
            email="reporter@example.com",
            password="password123",
        )
        self.author = User.objects.create_user(
            email="reported_author@example.com",
            password="password123",
        )
        self.post = Post.objects.create(author=self.author, caption="report me")

        self.client.force_authenticate(self.reporter)

    def test_reports_post_successfully(self):
        response = self.client.post(
            f"/api/moderation/report-post/{self.post.id}/",
            {"reason": "spam", "details": "Looks spammy"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["reported"])

    def test_duplicate_reason_is_deduped(self):
        self.client.post(
            f"/api/moderation/report-post/{self.post.id}/",
            {"reason": "spam", "details": "First"},
            format="json",
        )
        response = self.client.post(
            f"/api/moderation/report-post/{self.post.id}/",
            {"reason": "spam", "details": "Second"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["reported"])
        self.assertIn("already", response.data.get("message", "").lower())

    def test_cannot_report_own_post(self):
        self.client.force_authenticate(self.author)
        response = self.client.post(
            f"/api/moderation/report-post/{self.post.id}/",
            {"reason": "spam", "details": "self"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
