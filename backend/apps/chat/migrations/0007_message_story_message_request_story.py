from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ("stories", "0002_storyreply_storylike"),
        ("chat", "0006_message_deletion_flags"),
    ]

    operations = [
        migrations.AddField(
            model_name="message",
            name="story",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="chat_messages",
                to="stories.story",
            ),
        ),
        migrations.AddField(
            model_name="messagerequest",
            name="story",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="message_requests",
                to="stories.story",
            ),
        ),
    ]
