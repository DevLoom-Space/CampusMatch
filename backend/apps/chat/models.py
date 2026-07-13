import uuid
from django.db import models
from django.conf import settings
from matches.models import Match


class Message(models.Model):
    MESSAGE_TYPES = [
        ("text", "Text"),
        ("image", "Image"),
        ("video", "Video"),
        ("audio", "Audio"),
        ("file", "File"),
        ("call", "Call"),
        ("call_log", "Call Log"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    match = models.ForeignKey(Match, on_delete=models.CASCADE, related_name="messages")
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="messages_sent"
    )

    content = models.TextField(blank=True)  # Text message body
    message_type = models.CharField(
        max_length=10, choices=MESSAGE_TYPES, default="text"
    )

    # Media fields
    file = models.FileField(upload_to="chat_uploads/", null=True, blank=True)
    file_url = models.URLField(null=True, blank=True)  # URL for image/video/audio/file
    file_name = models.CharField(
        max_length=255, null=True, blank=True
    )  # Original filename
    file_size = models.PositiveIntegerField(null=True, blank=True)  # In bytes

    # Audio-specific fields
    audio_duration = models.PositiveIntegerField(
        null=True, blank=True
    )  # Duration in milliseconds

    # Call-log fields (system messages)
    call_id = models.CharField(max_length=128, null=True, blank=True)
    call_type = models.CharField(
        max_length=10,
        choices=[("voice", "Voice"), ("video", "Video")],
        null=True,
        blank=True,
    )
    call_status = models.CharField(
        max_length=12,
        choices=[
            ("missed", "Missed"),
            ("declined", "Declined"),
            ("canceled", "Canceled"),
            ("completed", "Completed"),
        ],
        null=True,
        blank=True,
    )
    call_duration_ms = models.PositiveIntegerField(null=True, blank=True)

    story = models.ForeignKey(
        "stories.Story",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="chat_messages",
    )

    reply_to = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="replies",
    )

    is_read = models.BooleanField(default=False)
    delivered_at = models.DateTimeField(null=True, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)

    # Soft-deletion flags — each side can independently hide a message.
    # deleted_for_sender: sender removed it from their own view.
    # deleted_for_receiver: receiver removed it from their own view.
    # deleted_for_everyone: sender deleted for both sides (tombstone shown to all).
    deleted_for_sender = models.BooleanField(default=False)
    deleted_for_receiver = models.BooleanField(default=False)
    deleted_for_everyone = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [
            models.Index(
                fields=["match", "created_at"],
                name="chat_msg_match_created_idx",
            ),
            models.Index(
                fields=["match", "is_read"],
                name="chat_msg_match_read_idx",
            ),
            models.Index(
                fields=["match", "is_read", "sender"],
                name="chat_msg_match_read_sender_idx",
            ),
            models.Index(
                fields=["match", "deleted_for_sender"],
                name="chat_msg_match_del_sender_idx",
            ),
            models.Index(
                fields=["match", "deleted_for_receiver"],
                name="chat_msg_match_del_recv_idx",
            ),
            models.Index(
                fields=["sender", "created_at"],
                name="chat_msg_sender_created_idx",
            ),
            models.Index(
                fields=["match", "call_id"],
                name="chat_msg_match_call_idx",
            ),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["match", "call_id"],
                condition=models.Q(message_type__in=["call", "call_log"]),
                name="chat_unique_call_log",
            )
        ]

    def __str__(self):
        return f"Msg({self.sender_id}) - {self.message_type}"


class MessageRequest(models.Model):
    STATUS_PENDING = "pending"
    STATUS_APPROVED = "approved"
    STATUS_REJECTED = "rejected"

    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending"),
        (STATUS_APPROVED, "Approved"),
        (STATUS_REJECTED, "Rejected"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="message_requests_sent",
    )
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="message_requests_received",
    )
    match = models.ForeignKey(
        Match,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="approved_message_requests",
    )
    story = models.ForeignKey(
        "stories.Story",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="message_requests",
    )

    content = models.TextField(blank=True)
    MESSAGE_REQUEST_TYPES = [
        ("text", "Text"),
        ("image", "Image"),
        ("video", "Video"),
        ("audio", "Audio"),
        ("file", "File"),
    ]

    message_type = models.CharField(
        max_length=10, choices=MESSAGE_REQUEST_TYPES, default="text"
    )
    file_url = models.URLField(null=True, blank=True)
    file_name = models.CharField(max_length=255, null=True, blank=True)
    file_size = models.PositiveIntegerField(null=True, blank=True)
    audio_duration = models.PositiveIntegerField(null=True, blank=True)

    status = models.CharField(
        max_length=10,
        choices=STATUS_CHOICES,
        default=STATUS_PENDING,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    responded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=~models.Q(sender=models.F("recipient")),
                name="message_request_sender_not_recipient",
            )
        ]
        indexes = [
            models.Index(
                fields=["recipient", "status", "-created_at"],
                name="msgreq_rec_status_created_idx",
            ),
            models.Index(
                fields=["sender", "-created_at"],
                name="msgreq_sender_created_idx",
            ),
        ]

    def __str__(self):
        return f"MsgReq({self.sender_id}->{self.recipient_id}, {self.status})"


class ChatInboxPreference(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="chat_inbox_preferences",
    )
    match = models.ForeignKey(
        Match,
        on_delete=models.CASCADE,
        related_name="inbox_preferences",
    )
    is_pinned = models.BooleanField(default=False)
    pinned_at = models.DateTimeField(null=True, blank=True)
    is_archived = models.BooleanField(default=False)
    is_deleted = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "match"],
                name="chat_unique_inbox_preference",
            )
        ]
        indexes = [
            models.Index(fields=["user", "is_deleted"], name="chat_inbox_user_del_idx"),
            models.Index(
                fields=["user", "is_archived"], name="chat_inbox_user_arch_idx"
            ),
            models.Index(fields=["user", "is_pinned"], name="chat_inbox_user_pin_idx"),
            models.Index(fields=["user", "updated_at"], name="chat_inbox_user_upd_idx"),
        ]

    def __str__(self):
        return f"InboxPref({self.user_id}, {self.match_id})"


class MessageReaction(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    message = models.ForeignKey(
        Message,
        on_delete=models.CASCADE,
        related_name="reactions",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="message_reactions",
    )
    emoji = models.CharField(max_length=16)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["message", "user"],
                name="chat_unique_reaction_per_user",
            )
        ]
        indexes = [
            models.Index(
                fields=["message", "created_at"],
                name="chat_react_msg_created_idx",
            ),
        ]

    def __str__(self):
        return f"Reaction({self.user_id} -> {self.message_id}): {self.emoji}"
