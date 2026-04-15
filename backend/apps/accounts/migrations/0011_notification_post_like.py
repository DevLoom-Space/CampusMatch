from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0010_notification_metadata"),
    ]

    operations = [
        migrations.AlterField(
            model_name="notification",
            name="notification_type",
            field=models.CharField(
                choices=[
                    ("new_match", "New Match"),
                    ("profile_like", "Profile Like"),
                    ("liked_you", "Liked You"),
                    ("post_like", "Post Like"),
                    ("profile_visit", "Profile Visit"),
                    ("story_liked", "Story Liked"),
                ],
                max_length=20,
            ),
        ),
    ]
