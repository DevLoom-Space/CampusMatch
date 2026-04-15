import uuid
from django.db import models
from django.conf import settings


class Like(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    from_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="likes_sent"
    )
    to_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="likes_received",
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["from_user", "to_user"], name="unique_like_pair"
            ),
            models.CheckConstraint(
                condition=~models.Q(from_user=models.F("to_user")),
                name="like_from_user_not_to_user",
            ),
        ]
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["to_user", "-created_at"], name="like_to_user_created_idx"
            ),
        ]

    def __str__(self):
        return f"{self.from_user_id} -> {self.to_user_id}"


class DailySwipe(models.Model):
    """
    Tracks swipes per user per localdate() bucket (calendar-day reset).
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="daily_swipes"
    )
    date = models.DateField()  # timezone.localdate() using the active Django time zone
    swipe_count = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "date"], name="unique_daily_swipe"),
        ]

    def __str__(self):
        return f"{self.user_id} {self.date}: {self.swipe_count}"


class ProfileView(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    viewer = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="views_made"
    )
    viewed = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="views_received",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["viewed", "-created_at"], name="pview_viewed_created_idx"
            ),
            models.Index(
                fields=["viewer", "-created_at"], name="pview_viewer_created_idx"
            ),
        ]


class Pass(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    from_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="passes_sent"
    )
    to_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="passes_received",
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["from_user", "to_user"], name="unique_pass_pair"
            ),
            models.CheckConstraint(
                condition=~models.Q(from_user=models.F("to_user")),
                name="pass_from_user_not_to_user",
            ),
        ]
        ordering = ["-created_at"]


class Follow(models.Model):
    """Follow system for social feed (Instagram-style, independent of dating matches)"""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    follower = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="following"
    )
    following = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="followers"
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["follower", "following"], name="unique_follow_pair"
            ),
            models.CheckConstraint(
                condition=~models.Q(follower=models.F("following")),
                name="follow_not_self",
            ),
        ]
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["follower", "-created_at"], name="follow_follower_created_idx"
            ),
            models.Index(
                fields=["following", "-created_at"], name="follow_following_created_idx"
            ),
        ]

    def __str__(self):
        return f"{self.follower_id} follows {self.following_id}"
