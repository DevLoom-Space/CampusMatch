from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0015_user_demo_seed_batch_user_is_demo_seed"),
    ]

    operations = [
        migrations.AlterField(
            model_name="notification",
            name="notification_type",
            field=models.CharField(
                choices=[
                    ("new_match", "New Match"),
                    ("message", "Message"),
                    ("message_request", "Message Request"),
                    ("profile_like", "Profile Like"),
                    ("liked_you", "Liked You"),
                    ("post_like", "Post Like"),
                    ("post_comment", "Post Comment"),
                    ("comment_like", "Comment Like"),
                    ("profile_visit", "Profile Visit"),
                    ("story_liked", "Story Liked"),
                ],
                max_length=20,
            ),
        ),
    ]
