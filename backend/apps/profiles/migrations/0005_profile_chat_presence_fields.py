from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("profiles", "0004_profile_avatar_image_url_profile_cover_image_url"),
    ]

    operations = [
        migrations.AddField(
            model_name="profile",
            name="chat_is_online",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="profile",
            name="chat_presence_heartbeat_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
