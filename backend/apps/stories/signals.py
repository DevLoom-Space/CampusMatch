from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver
from django.utils import timezone

from .models import Story, StoryAudience, StoryLike, StoryReply, StoryView


def _refresh_story_counters(story_id):
    story = Story.objects.filter(id=story_id).only("id", "author_id").first()
    if not story:
        return

    likes_count = StoryLike.objects.filter(story_id=story_id).count()
    replies_count = StoryReply.objects.filter(story_id=story_id).count()
    audience_count = (
        StoryAudience.objects.filter(
            story_id=story_id,
        )
        .exclude(viewer_id=story.author_id)
        .count()
    )

    Story.objects.filter(id=story_id).update(
        likes_count_cached=likes_count,
        replies_count_cached=replies_count,
        audience_count_cached=audience_count,
    )


def _touch_audience_from_view(instance: StoryView):
    story = instance.story
    row, _ = StoryAudience.objects.get_or_create(
        story=story,
        viewer=instance.viewer,
        defaults={
            "has_viewed": True,
            "viewed_at": instance.viewed_at,
            "has_liked": False,
            "liked_at": None,
            "last_interaction_at": instance.viewed_at or timezone.now(),
        },
    )
    updates = []
    if not row.has_viewed:
        row.has_viewed = True
        updates.append("has_viewed")
    if not row.viewed_at or (instance.viewed_at and instance.viewed_at > row.viewed_at):
        row.viewed_at = instance.viewed_at
        updates.append("viewed_at")
    if row.last_interaction_at < (instance.viewed_at or timezone.now()):
        row.last_interaction_at = instance.viewed_at or timezone.now()
        updates.append("last_interaction_at")
    if updates:
        row.save(update_fields=updates)


def _touch_audience_from_like(instance: StoryLike):
    story = instance.story
    row, _ = StoryAudience.objects.get_or_create(
        story=story,
        viewer=instance.user,
        defaults={
            "has_viewed": False,
            "viewed_at": None,
            "has_liked": True,
            "liked_at": instance.created_at,
            "last_interaction_at": instance.created_at or timezone.now(),
        },
    )
    updates = []
    if not row.has_liked:
        row.has_liked = True
        updates.append("has_liked")
    if not row.liked_at or (instance.created_at and instance.created_at > row.liked_at):
        row.liked_at = instance.created_at
        updates.append("liked_at")
    if row.last_interaction_at < (instance.created_at or timezone.now()):
        row.last_interaction_at = instance.created_at or timezone.now()
        updates.append("last_interaction_at")
    if updates:
        row.save(update_fields=updates)


@receiver(post_save, sender=StoryView)
def handle_story_view_saved(sender, instance, created, **kwargs):
    _touch_audience_from_view(instance)
    if created:
        _refresh_story_counters(instance.story_id)


@receiver(post_delete, sender=StoryView)
def handle_story_view_deleted(sender, instance, **kwargs):
    row_qs = StoryAudience.objects.filter(
        story_id=instance.story_id, viewer_id=instance.viewer_id
    )
    row = row_qs.first()
    if row:
        latest_view = (
            StoryView.objects.filter(
                story_id=instance.story_id,
                viewer_id=instance.viewer_id,
            )
            .order_by("-viewed_at")
            .first()
        )
        row.has_viewed = bool(latest_view)
        row.viewed_at = latest_view.viewed_at if latest_view else None
        if not row.has_viewed and not row.has_liked:
            row.delete()
        else:
            row.last_interaction_at = row.liked_at or row.viewed_at or timezone.now()
            row.save(update_fields=["has_viewed", "viewed_at", "last_interaction_at"])
    _refresh_story_counters(instance.story_id)


@receiver(post_save, sender=StoryLike)
def handle_story_like_saved(sender, instance, created, **kwargs):
    _touch_audience_from_like(instance)
    if created:
        _refresh_story_counters(instance.story_id)


@receiver(post_delete, sender=StoryLike)
def handle_story_like_deleted(sender, instance, **kwargs):
    row = StoryAudience.objects.filter(
        story_id=instance.story_id, viewer_id=instance.user_id
    ).first()
    if row:
        latest_like = (
            StoryLike.objects.filter(
                story_id=instance.story_id,
                user_id=instance.user_id,
            )
            .order_by("-created_at")
            .first()
        )
        row.has_liked = bool(latest_like)
        row.liked_at = latest_like.created_at if latest_like else None
        if not row.has_liked and not row.has_viewed:
            row.delete()
        else:
            row.last_interaction_at = row.liked_at or row.viewed_at or timezone.now()
            row.save(update_fields=["has_liked", "liked_at", "last_interaction_at"])
    _refresh_story_counters(instance.story_id)


@receiver(post_save, sender=StoryReply)
def handle_story_reply_saved(sender, instance, created, **kwargs):
    if created:
        _refresh_story_counters(instance.story_id)


@receiver(post_delete, sender=StoryReply)
def handle_story_reply_deleted(sender, instance, **kwargs):
    _refresh_story_counters(instance.story_id)
