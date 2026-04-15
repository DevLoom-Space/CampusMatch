import uuid
from django.db import models
from django.conf import settings


class WeeklyDrop(models.Model):
    """
    Represents a weekly matching window (e.g. Tuesday 9PM -> Wednesday 9PM).
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    campus = models.ForeignKey(
        "campuses.Campus",
        on_delete=models.CASCADE,
        related_name="weekly_drops"
    )

    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-starts_at"]

    def __str__(self):
        return f"WeeklyDrop({self.campus.short_code}) {self.starts_at.date()}"


class WeeklyDropPick(models.Model):
    """
    Stores the 3 curated picks for a user for a given drop.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    drop = models.ForeignKey(
        WeeklyDrop,
        on_delete=models.CASCADE,
        related_name="picks"
    )

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="weekly_picks"
    )

    picked_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="picked_for_users"
    )
    action = models.CharField(
    max_length=10,
    choices=[("like", "Like"), ("pass", "Pass")],
    null=True,
    blank=True
    )
    
    acted_at = models.DateTimeField(null=True, blank=True)

    rank = models.PositiveIntegerField(default=1)  # 1..3
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["drop", "user", "rank"], name="unique_pick_rank"),
            models.UniqueConstraint(fields=["drop", "user", "picked_user"], name="unique_pick_pair"),
        ]
        ordering = ["rank"]

    def __str__(self):
        return f"Pick({self.user_id} -> {self.picked_user_id})"