import uuid
from django.db import models
from django.conf import settings


class Match(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    user1 = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="matches_as_user1",
    )
    user2 = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="matches_as_user2",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["user1", "-created_at"], name="match_user1_created_idx"
            ),
            models.Index(
                fields=["user2", "-created_at"], name="match_user2_created_idx"
            ),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["user1", "user2"], name="unique_match_ordered"
            ),
            models.CheckConstraint(
                condition=models.Q(user1__lt=models.F("user2")),
                name="match_user1_lt_user2",
            ),
        ]

    def __str__(self):
        return f"Match({self.user1_id}, {self.user2_id})"
