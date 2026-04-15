from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("stories", "0002_storyreply_storylike"),
    ]

    operations = [
        migrations.AddIndex(
            model_name="storyview",
            index=models.Index(
                fields=["story", "-viewed_at"],
                name="sv_story_viewed_idx",
            ),
        ),
        migrations.AddIndex(
            model_name="storyview",
            index=models.Index(
                fields=["viewer", "-viewed_at"],
                name="sv_viewer_viewed_idx",
            ),
        ),
        migrations.AddIndex(
            model_name="storylike",
            index=models.Index(
                fields=["story", "-created_at"],
                name="sl_story_created_idx",
            ),
        ),
        migrations.AddIndex(
            model_name="storylike",
            index=models.Index(
                fields=["user", "-created_at"],
                name="sl_user_created_idx",
            ),
        ),
    ]
