from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("profiles", "0003_profile_onboarding_fields"),
    ]

    operations = [
        migrations.AddField(
            model_name="profile",
            name="avatar_image_url",
            field=models.URLField(blank=True),
        ),
        migrations.AddField(
            model_name="profile",
            name="cover_image_url",
            field=models.URLField(blank=True),
        ),
    ]
