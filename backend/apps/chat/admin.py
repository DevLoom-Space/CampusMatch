from django.contrib import admin
from .models import Message, MessageRequest


@admin.register(Message)
class MessageAdmin(admin.ModelAdmin):
    list_display = ("id", "match", "sender", "message_type", "is_read", "created_at")
    list_filter = ("message_type", "is_read", "created_at")
    search_fields = ("sender__email", "match__id", "content")
    readonly_fields = ("created_at",)


@admin.register(MessageRequest)
class MessageRequestAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "sender",
        "recipient",
        "status",
        "message_type",
        "created_at",
        "responded_at",
    )
    list_filter = ("status", "message_type", "created_at", "responded_at")
    search_fields = ("sender__email", "recipient__email", "content")
    readonly_fields = ("created_at", "responded_at")
