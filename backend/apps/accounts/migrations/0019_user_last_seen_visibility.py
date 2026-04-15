from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0018_feedbacksubmission"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="last_seen_visibility",
            field=models.CharField(
                choices=[
                    ("everyone", "Everyone"),
                    ("matches", "Matches only"),
                    ("nobody", "Nobody"),
                ],
                default="everyone",
                max_length=16,
            ),
        ),
    ]
