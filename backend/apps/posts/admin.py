from django.contrib import admin
from .models import Post, PostPhoto, PostLike, Comment


@admin.register(Post)
class PostAdmin(admin.ModelAdmin):
    list_display = ("id", "author", "has_video", "created_at")
    search_fields = ("author__email", "caption")
    ordering = ("-created_at",)

    @admin.display(boolean=True, description="Video")
    def has_video(self, obj):
        return bool(obj.video_url)


@admin.register(PostPhoto)
class PostPhotoAdmin(admin.ModelAdmin):
    list_display = ("id", "post", "order")
    list_filter = ("created_at",)


@admin.register(PostLike)
class PostLikeAdmin(admin.ModelAdmin):
    list_display = ("id", "post", "user", "created_at")
    list_filter = ("created_at",)
    search_fields = ("user__email", "post__id")


@admin.register(Comment)
class CommentAdmin(admin.ModelAdmin):
    list_display = ("id", "post", "author", "created_at")
    list_filter = ("created_at",)
    search_fields = ("author__email", "post__id")
