from django.contrib import admin
from .models import Campus


@admin.register(Campus)
class CampusAdmin(admin.ModelAdmin):
    list_display = ("short_code", "name", "is_active", "created_at")
    search_fields = ("name", "short_code")
    list_filter = ("is_active",)