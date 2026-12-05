"""Django signals to trigger notifications for various user events."""

from django.db.models.signals import post_save, post_delete
from django.dispatch import receiver
from django.utils import timezone

import logging

logger = logging.getLogger(__name__)


@receiver(post_save, sender="discovery.Like")
def notification_on_profile_like(sender, instance, created, **kwargs):
    """Create notification when user likes another user's profile."""
    if created:
        from services import create_like_notification

        try:
            create_like_notification(
                recipient=instance.to_user,
                actor=instance.from_user,
                like_type="profile",
                target_id=str(instance.to_user.id),
            )
        except Exception as e:
            logger.error(f"Error creating profile like notification: {e}")


@receiver(post_save, sender="matches.Match")
def notification_on_match_created(sender, instance, created, **kwargs):
    """Create notifications when a new match is created."""
    if created:
        from services import create_match_notification

        try:
            # Notify both users about the match
            create_match_notification(
                recipient=instance.user1,
                actor=instance.user2,
                match_id=str(instance.id),
            )
            create_match_notification(
                recipient=instance.user2,
                actor=instance.user1,
                match_id=str(instance.id),
            )
        except Exception as e:
            logger.error(f"Error creating match notification: {e}")


@receiver(post_save, sender="posts.PostLike")
def notification_on_post_like(sender, instance, created, **kwargs):
    """Create notification when user likes a post."""
    if created:
        from services import create_like_notification

        try:
            create_like_notification(
                recipient=instance.post.author,
                actor=instance.user,
                like_type="post",
                target_id=str(instance.post.id),
            )
        except Exception as e:
            logger.error(f"Error creating post like notification: {e}")


@receiver(post_save, sender="posts.Comment")
def notification_on_post_comment(sender, instance, created, **kwargs):
    """Create notification when user comments on a post."""
    if created:
        from services.notification_service import send_notification

        try:
            send_notification(
                recipient=instance.post.author,
                actor=instance.author,
                notification_type="post_comment",
                context={
                    "post_id": str(instance.post.id),
                    "comment_id": str(instance.id),
                    "preview": (
                        instance.content[:100]
                        if instance.content
                        else "Commented on your post"
                    ),
                },
                delivery_channels=["in_app", "push"],
                delivery_key=f"post_comment:{instance.id}",
            )
        except Exception as e:
            logger.error(f"Error creating post comment notification: {e}")


@receiver(post_save, sender="posts.CommentLike")
def notification_on_comment_like(sender, instance, created, **kwargs):
    """Create notification when user likes a comment."""
    if created:
        from services import create_like_notification
        from accounts.models import Notification

        try:
            # Avoid creating a duplicate notification if one already exists
            existing = Notification.objects.filter(
                recipient=instance.comment.author,
                actor=instance.user,
                notification_type="comment_like",
                metadata__comment_id=str(instance.comment.id),
            ).exists()
            if existing:
                return

            # Create notification with post and comment metadata (match previous view behavior)
            from services.notification_service import send_notification

            preview = getattr(instance.comment, "text", "")[:80]
            send_notification(
                recipient=instance.comment.author,
                actor=instance.user,
                notification_type="comment_like",
                context={
                    "post_id": str(instance.comment.post.id),
                    "comment_id": str(instance.comment.id),
                    "preview": preview,
                },
                delivery_channels=["in_app", "push"],
                delivery_key=f"comment_like:{instance.comment.id}:{instance.user_id}",
            )
        except Exception as e:
            logger.error(f"Error creating comment like notification: {e}")


@receiver(post_save, sender="stories.StoryLike")
def notification_on_story_like(sender, instance, created, **kwargs):
    """Create notification when user likes a story."""
    if created:
        from services import create_like_notification

        try:
            create_like_notification(
                recipient=instance.story.author,
                actor=instance.user,
                like_type="story",
                target_id=str(instance.story.id),
            )
        except Exception as e:
            logger.error(f"Error creating story like notification: {e}")


@receiver(post_save, sender="stories.StoryReply")
def notification_on_story_reply(sender, instance, created, **kwargs):
    """Create notification when user replies to a story."""
    if created:
        from services.notification_service import send_notification

        try:
            send_notification(
                recipient=instance.story.author,
                actor=instance.user,
                notification_type="story_replied",
                context={
                    "story_id": str(instance.story.id),
                    "reply_id": str(instance.id),
                    "preview": (
                        instance.content[:100]
                        if instance.content
                        else "Replied to your story"
                    ),
                },
                delivery_channels=["in_app", "push"],
                delivery_key=f"story_reply:{instance.id}",
            )
        except Exception as e:
            logger.error(f"Error creating story reply notification: {e}")


# Note: Message, message reactions, and message requests are already handled
# in the chat views via _create_notification and centralized service.
# The following signals would only apply if Follow model exists and is tracked:


@receiver(post_save, sender="discovery.Follow")
def notification_on_follow(sender, instance, created, **kwargs):
    """Create notification when user follows another user."""
    if created:
        from services import create_follow_notification

        try:
            create_follow_notification(
                recipient=instance.following,
                actor=instance.follower,
            )
        except Exception as e:
            logger.error(f"Error creating follow notification: {e}")
