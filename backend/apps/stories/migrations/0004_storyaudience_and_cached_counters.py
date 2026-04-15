import uuid
from django.db import migrations, models
import django.utils.timezone


def backfill_story_audience_and_counters(apps, schema_editor):
    Story = apps.get_model("stories", "Story")
    StoryView = apps.get_model("stories", "StoryView")
    StoryLike = apps.get_model("stories", "StoryLike")
    StoryReply = apps.get_model("stories", "StoryReply")
    StoryAudience = apps.get_model("stories", "StoryAudience")

    for story in Story.objects.all().iterator():
        by_viewer = {}

        for like in StoryLike.objects.filter(story_id=story.id).iterator():
            if like.user_id == story.author_id:
                continue
            row = by_viewer.setdefault(like.user_id, {})
            row["has_liked"] = True
            row["liked_at"] = like.created_at

        for view in StoryView.objects.filter(story_id=story.id).iterator():
            if view.viewer_id == story.author_id:
                continue
            row = by_viewer.setdefault(view.viewer_id, {})
            row["has_viewed"] = True
            row["viewed_at"] = view.viewed_at

        for viewer_id, payload in by_viewer.items():
            liked_at = payload.get("liked_at")
            viewed_at = payload.get("viewed_at")
            last_interaction_at = liked_at or viewed_at or django.utils.timezone.now()
            StoryAudience.objects.update_or_create(
                story_id=story.id,
                viewer_id=viewer_id,
                defaults={
                    "has_liked": bool(payload.get("has_liked")),
                    "liked_at": liked_at,
                    "has_viewed": bool(payload.get("has_viewed")),
                    "viewed_at": viewed_at,
                    "last_interaction_at": last_interaction_at,
                },
            )

        likes_count = StoryLike.objects.filter(story_id=story.id).count()
        replies_count = StoryReply.objects.filter(story_id=story.id).count()
        audience_count = StoryAudience.objects.filter(story_id=story.id).count()

        Story.objects.filter(id=story.id).update(
            likes_count_cached=likes_count,
            replies_count_cached=replies_count,
            audience_count_cached=audience_count,
        )


class Migration(migrations.Migration):

    dependencies = [
        ("stories", "0003_story_audience_perf_indexes"),
    ]

    operations = [
        migrations.AddField(
            model_name="story",
            name="audience_count_cached",
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="story",
            name="likes_count_cached",
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="story",
            name="replies_count_cached",
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.CreateModel(
            name="StoryAudience",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4,
                        editable=False,
                        primary_key=True,
                        serialize=False,
                    ),
                ),
                ("has_viewed", models.BooleanField(default=False)),
                ("viewed_at", models.DateTimeField(blank=True, null=True)),
                ("has_liked", models.BooleanField(default=False)),
                ("liked_at", models.DateTimeField(blank=True, null=True)),
                (
                    "last_interaction_at",
                    models.DateTimeField(default=django.utils.timezone.now),
                ),
                (
                    "story",
                    models.ForeignKey(
                        on_delete=models.deletion.CASCADE,
                        related_name="audience_rows",
                        to="stories.story",
                    ),
                ),
                (
                    "viewer",
                    models.ForeignKey(
                        on_delete=models.deletion.CASCADE,
                        related_name="story_audience_rows",
                        to="accounts.user",
                    ),
                ),
            ],
        ),
        migrations.AddConstraint(
            model_name="storyaudience",
            constraint=models.UniqueConstraint(
                fields=("story", "viewer"),
                name="unique_story_audience",
            ),
        ),
        migrations.AddIndex(
            model_name="storyaudience",
            index=models.Index(
                fields=["story", "-has_liked", "-last_interaction_at", "viewer"],
                name="sa_story_rank_idx",
            ),
        ),
        migrations.AddIndex(
            model_name="storyaudience",
            index=models.Index(
                fields=["viewer", "-last_interaction_at"],
                name="sa_viewer_last_idx",
            ),
        ),
        migrations.RunPython(
            backfill_story_audience_and_counters, migrations.RunPython.noop
        ),
    ]
