from django.db import migrations, models
import django.db.models


class Migration(migrations.Migration):
    dependencies = [
        ("chat", "0009_message_chat_msg_match_read_sender_idx_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="message",
            name="call_id",
            field=models.CharField(blank=True, max_length=128, null=True),
        ),
        migrations.AddField(
            model_name="message",
            name="call_type",
            field=models.CharField(
                blank=True,
                choices=[("voice", "Voice"), ("video", "Video")],
                max_length=10,
                null=True,
            ),
        ),
        migrations.AddField(
            model_name="message",
            name="call_status",
            field=models.CharField(
                blank=True,
                choices=[
                    ("missed", "Missed"),
                    ("declined", "Declined"),
                    ("canceled", "Canceled"),
                    ("completed", "Completed"),
                ],
                max_length=12,
                null=True,
            ),
        ),
        migrations.AddField(
            model_name="message",
            name="call_duration_ms",
            field=models.PositiveIntegerField(blank=True, null=True),
        ),
        migrations.AddIndex(
            model_name="message",
            index=models.Index(fields=["match", "call_id"], name="chat_msg_match_call_idx"),
        ),
        migrations.AddConstraint(
            model_name="message",
            constraint=models.UniqueConstraint(
                condition=django.db.models.Q(("message_type", "call")),
                fields=("match", "call_id"),
                name="chat_unique_call_log",
            ),
        ),
    ]

