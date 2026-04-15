from django.contrib import admin
from .models import Like, Pass, ProfileView, DailySwipe, Follow


@admin.register(Like)
class LikeAdmin(admin.ModelAdmin):
    list_display = ("id", "from_user", "to_user", "created_at")
    list_filter = ("created_at",)
    search_fields = ("from_user__email", "to_user__email")


@admin.register(Pass)
class PassAdmin(admin.ModelAdmin):
    list_display = ("id", "from_user", "to_user", "created_at")
    list_filter = ("created_at",)
    search_fields = ("from_user__email", "to_user__email")


@admin.register(ProfileView)
class ProfileViewAdmin(admin.ModelAdmin):
    list_display = ("id", "viewer", "viewed", "created_at")
    list_filter = ("created_at",)
    search_fields = ("viewer__email", "viewed__email")


@admin.register(DailySwipe)
class DailySwipeAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "date", "swipe_count")
    list_filter = ("date",)
    search_fields = ("user__email",)


@admin.register(Follow)
class FollowAdmin(admin.ModelAdmin):
    list_display = ("id", "follower", "following", "created_at")
    list_filter = ("created_at",)
    search_fields = ("follower__email", "following__email")
