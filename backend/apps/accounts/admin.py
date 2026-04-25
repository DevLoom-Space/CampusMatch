from django.contrib import admin
from .models import FeedbackSubmission, User


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = (
        "email",
        "campus_email",
        "phone",
        "campus",
        "is_verified",
        "is_premium",
        "is_active",
    )

    list_filter = (
        "is_verified",
        "is_premium",
        "is_active",
        "campus",
    )

    search_fields = ("email", "campus_email", "phone")

    readonly_fields = ("id",)

    ordering = ("-id",)


@admin.register(FeedbackSubmission)
class FeedbackSubmissionAdmin(admin.ModelAdmin):
    list_display = ("user", "category", "status", "source", "created_at")
    list_filter = ("category", "status", "source", "created_at")
    search_fields = ("user__email", "user__username", "message")
    readonly_fields = ("id", "created_at")
    ordering = ("-created_at",)
