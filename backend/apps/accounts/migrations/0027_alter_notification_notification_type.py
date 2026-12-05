from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0026_exp_push_device"),
    ]

    operations = [
        migrations.AlterField(
            model_name="notification",
            name="notification_type",
            field=models.CharField(
                choices=[
                    ("new_match", "New Match"),
                    ("message", "Message"),
                    ("message_reaction", "Message Reaction"),
                    ("message_request", "Message Request"),
                    ("missed_call", "Missed Call"),
                    ("profile_like", "Profile Like"),
                    ("liked_you", "Liked You"),
                    ("post_like", "Post Like"),
                    ("post_comment", "Post Comment"),
                    ("comment_like", "Comment Like"),
                    ("profile_visit", "Profile Visit"),
                    ("profile_nudge", "Profile Nudge"),
                    ("story_liked", "Story Liked"),
                    ("started_following", "Started Following"),
                ],
                max_length=20,
            ),
        ),
    ]
