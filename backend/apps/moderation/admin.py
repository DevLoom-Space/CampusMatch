from django.contrib import admin
from .models import UserReport, UserBan


@admin.register(UserReport)
class UserReportAdmin(admin.ModelAdmin):
    list_display = ("created_at", "reason", "status", "reporter", "reported_user")
    list_filter = ("reason", "status", "created_at")
    search_fields = ("reporter__email", "reported_user__email", "reporter__phone", "reported_user__phone", "details")
    ordering = ("-created_at",)
    readonly_fields = ("created_at",)


@admin.register(UserBan)
class UserBanAdmin(admin.ModelAdmin):
    list_display = ("user", "is_active", "banned_at", "expires_at")
    list_filter = ("is_active",)
    search_fields = ("user__email", "user__phone")
    ordering = ("-banned_at",)
    readonly_fields = ("banned_at",)