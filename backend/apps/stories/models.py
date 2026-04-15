import uuid
from django.db import models
from django.conf import settings
from django.utils import timezone
from datetime import timedelta


class Story(models.Model):
    """24-hour expiring content (like Instagram Stories)"""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    author = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="stories"
    )

    image_url = models.URLField()
    video_url = models.URLField(null=True, blank=True)
    caption = models.TextField(blank=True)
    likes_count_cached = models.PositiveIntegerField(default=0)
    replies_count_cached = models.PositiveIntegerField(default=0)
    audience_count_cached = models.PositiveIntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()

    class Meta:
        ordering = ["-created_at"]

    def save(self, *args, **kwargs):
        if not self.expires_at:
            self.expires_at = timezone.now() + timedelta(hours=24)
        super().save(*args, **kwargs)

    def is_expired(self):
        return timezone.now() > self.expires_at

    def __str__(self):
        return f"Story({self.author_id}) - {self.created_at}"


class StoryView(models.Model):
    """Track who has viewed a story"""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    story = models.ForeignKey(Story, on_delete=models.CASCADE, related_name="views")
    viewer = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="story_views"
    )

    viewed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["story", "viewer"], name="unique_story_view"
            ),
        ]
        indexes = [
            models.Index(fields=["story", "-viewed_at"], name="sv_story_viewed_idx"),
            models.Index(fields=["viewer", "-viewed_at"], name="sv_viewer_viewed_idx"),
        ]
        ordering = ["-viewed_at"]

    def __str__(self):
        return f"StoryView({self.viewer_id} viewed {self.story_id})"


class StoryLike(models.Model):
    """Track who liked a story"""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    story = models.ForeignKey(Story, on_delete=models.CASCADE, related_name="likes")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="story_likes"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["story", "user"], name="unique_story_like"),
        ]
        indexes = [
            models.Index(fields=["story", "-created_at"], name="sl_story_created_idx"),
            models.Index(fields=["user", "-created_at"], name="sl_user_created_idx"),
        ]
        ordering = ["-created_at"]

    def __str__(self):
        return f"StoryLike({self.user_id} liked {self.story_id})"


class StoryReply(models.Model):
    """Replies sent to a story"""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    story = models.ForeignKey(Story, on_delete=models.CASCADE, related_name="replies")
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="story_replies"
    )
    text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"StoryReply({self.author_id} -> {self.story_id})"


class StoryAudience(models.Model):
    """Materialized story audience row per user for fast paging."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    story = models.ForeignKey(
        Story, on_delete=models.CASCADE, related_name="audience_rows"
    )
    viewer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="story_audience_rows",
    )
    has_viewed = models.BooleanField(default=False)
    viewed_at = models.DateTimeField(null=True, blank=True)
    has_liked = models.BooleanField(default=False)
    liked_at = models.DateTimeField(null=True, blank=True)
    last_interaction_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["story", "viewer"], name="unique_story_audience"
            ),
        ]
        indexes = [
            models.Index(
                fields=["story", "-has_liked", "-last_interaction_at", "viewer"],
                name="sa_story_rank_idx",
            ),
            models.Index(
                fields=["viewer", "-last_interaction_at"], name="sa_viewer_last_idx"
            ),
        ]

    def __str__(self):
        return f"StoryAudience({self.story_id}, {self.viewer_id})"
