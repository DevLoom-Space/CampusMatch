from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("posts", "0002_post_video_url"),
    ]

    operations = [
        migrations.AddField(
            model_name="postlike",
            name="reaction_type",
            field=models.CharField(
                choices=[
                    ("love", "Love"),
                    ("fire", "Fire"),
                    ("laugh", "Laugh"),
                    ("wow", "Wow"),
                ],
                default="love",
                max_length=12,
            ),
        ),
    ]
