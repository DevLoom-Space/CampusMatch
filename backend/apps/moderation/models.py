import uuid
from django.db import models
from django.conf import settings
from django.utils import timezone

from posts.models import Post


REPORT_REASONS = [
    ("spam", "Spam / Scam"),
    ("harassment", "Harassment / Bullying"),
    ("nudity", "Nudity / Sexual content"),
    ("hate", "Hate speech"),
    ("violence", "Violence / Threats"),
    ("impersonation", "Impersonation"),
    ("underage", "Underage"),
    ("other", "Other"),
]


class UserReport(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    reporter = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reports_made"
    )
    reported_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="reports_received",
    )

    reason = models.CharField(max_length=30, choices=REPORT_REASONS)
    details = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    # Admin workflow
    status = models.CharField(
        max_length=20,
        choices=[
            ("open", "Open"),
            ("reviewed", "Reviewed"),
            ("actioned", "Actioned"),
            ("dismissed", "Dismissed"),
        ],
        default="open",
    )
    admin_note = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["reporter", "reported_user", "reason"],
                name="unique_report_per_reason",
            ),
        ]

    def __str__(self):
        return f"Report({self.reason}) {self.reporter_id} -> {self.reported_user_id}"


class PostReport(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    reporter = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="post_reports_made",
    )
    post = models.ForeignKey(
        Post,
        on_delete=models.CASCADE,
        related_name="reports",
    )

    reason = models.CharField(max_length=30, choices=REPORT_REASONS)
    details = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    status = models.CharField(
        max_length=20,
        choices=[
            ("open", "Open"),
            ("reviewed", "Reviewed"),
            ("actioned", "Actioned"),
            ("dismissed", "Dismissed"),
        ],
        default="open",
    )
    admin_note = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["reporter", "post", "reason"],
                name="unique_post_report_per_reason",
            ),
        ]

    def __str__(self):
        return f"PostReport({self.reason}) {self.reporter_id} -> {self.post_id}"


class UserBan(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="ban_record"
    )

    is_active = models.BooleanField(default=True)
    banned_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField(null=True, blank=True)  # null = permanent
    reason = models.TextField(blank=True)

    def __str__(self):
        return f"Ban({self.user_id}) active={self.is_active}"
