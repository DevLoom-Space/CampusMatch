from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("profiles", "0005_profile_chat_presence_fields"),
    ]

    operations = [
        migrations.AddField(
            model_name="profile",
            name="engagement_score",
            field=models.FloatField(default=0.0),
        ),
        migrations.AddField(
            model_name="profile",
            name="followers_count",
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="profile",
            name="following_count",
            field=models.PositiveIntegerField(default=0),
        ),
    ]
