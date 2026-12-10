import os

from django.contrib import admin
from django.urls import path, include, re_path
from django.conf import settings
from rest_framework_simplejwt.views import TokenRefreshView

from config.media import serve_media


from django.http import JsonResponse



def health_check(request):
    return JsonResponse({"status": "ok"})



urlpatterns = [
    path("health/", health_check, name="health_check"),
    path("admin/", admin.site.urls),
    path("api/auth/", include("accounts.urls")),
    path("api/profile/", include("profiles.urls")),
    path("api/discovery/", include("discovery.urls")),
    path("api/search/", include("discovery.search_urls")),
    path("api/matches/", include("matches.urls")),
    path("api/chat/", include("chat.urls")),
    path("api/payments/", include("payments.urls")),
    path("api/weekly/", include("weekly.urls")),
    path("api/referrals/", include("referrals.urls")),
    path("api/moderation/", include("moderation.urls")),
    path("api/analytics/", include("analytics.urls")),
    path("api/posts/", include("posts.urls")),
    path("api/stories/", include("stories.urls")),
    # JWT Auth
    path("api/auth/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
]

SERVE_MEDIA_VIA_DJANGO = os.getenv("SERVE_MEDIA_VIA_DJANGO", "true").lower() in (
    "1",
    "true",
    "yes",
)

if settings.DEBUG or SERVE_MEDIA_VIA_DJANGO:
    media_prefix = settings.MEDIA_URL.lstrip("/")
    urlpatterns += [
        re_path(
            rf"^{media_prefix}(?P<path>.*)$",
            serve_media,
            {"document_root": settings.MEDIA_ROOT},
        )
    ]