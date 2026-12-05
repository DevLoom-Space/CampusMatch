import uuid
from django.db import models
from django.conf import settings


class Post(models.Model):
    """Instagram-style post with photos and captions"""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    author = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="posts"
    )

    caption = models.TextField(blank=True)
    video_url = models.URLField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["author", "-created_at"], name="post_author_created_idx"
            ),
        ]

    def __str__(self):
        return f"Post({self.author_id}) - {self.created_at}"


class PostPhoto(models.Model):
    """Photos attached to a post"""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="photos")

    image_url = models.URLField()
    order = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["order"]
        indexes = [
            models.Index(fields=["post", "order"], name="pphoto_post_order_idx"),
        ]

    def __str__(self):
        return f"Photo({self.post_id})"


class PostLike(models.Model):
    """Likes on posts (different from discovery Like)"""

    REACTION_LOVE = "love"
    REACTION_FIRE = "fire"
    REACTION_LAUGH = "laugh"
    REACTION_WOW = "wow"
    REACTION_CHOICES = [
        (REACTION_LOVE, "Love"),
        (REACTION_FIRE, "Fire"),
        (REACTION_LAUGH, "Laugh"),
        (REACTION_WOW, "Wow"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="likes")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="post_likes"
    )
    reaction_type = models.CharField(
        max_length=12, choices=REACTION_CHOICES, default=REACTION_LOVE
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["post", "user"], name="unique_post_like"),
        ]
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["user", "-created_at"], name="postlike_user_created_idx"
            ),
        ]

    def __str__(self):
        return f"PostLike({self.user_id} → {self.post_id})"


class SavedPost(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="saved_posts"
    )
    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="saves")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["user", "post"], name="unique_saved_post")
        ]
        indexes = [
            models.Index(fields=["user", "-created_at"], name="savedpost_user_created_idx")
        ]


class PostFeedPreference(models.Model):
    """User-level feed feedback for post authors."""

    PREFERENCE_MUTE_AUTHOR = "mute_author"
    PREFERENCE_SEE_FEWER_AUTHOR = "see_fewer_author"
    PREFERENCE_CHOICES = [
        (PREFERENCE_MUTE_AUTHOR, "Mute posts from this user"),
        (PREFERENCE_SEE_FEWER_AUTHOR, "See fewer posts like this"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="post_feed_preferences",
    )
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="post_feed_preferences_targeted",
    )
    preference_type = models.CharField(max_length=24, choices=PREFERENCE_CHOICES)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "author", "preference_type"],
                name="unique_post_feed_preference",
            ),
        ]
        indexes = [
            models.Index(
                fields=["user", "preference_type", "author"],
                name="postpref_user_type_author_idx",
            ),
        ]

    def __str__(self):
        return f"PostPref({self.user_id}->{self.author_id}:{self.preference_type})"


class Comment(models.Model):
    """Comments on posts"""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="comments")
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="comments"
    )

    text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [
            models.Index(
                fields=["post", "created_at"], name="comment_post_created_idx"
            ),
            models.Index(
                fields=["author", "-created_at"], name="comment_author_created_idx"
            ),
        ]

    def __str__(self):
        return f"Comment({self.author_id}) on Post({self.post_id})"


class CommentLike(models.Model):
    """Likes on post comments."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    comment = models.ForeignKey(Comment, on_delete=models.CASCADE, related_name="likes")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="comment_likes"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["comment", "user"], name="unique_comment_like"
            ),
        ]
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "-created_at"], name="clike_user_created_idx"),
        ]

    def __str__(self):
        return f"CommentLike({self.user_id} → {self.comment_id})"
