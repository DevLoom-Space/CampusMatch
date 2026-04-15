from django.urls import path, include
from rest_framework.routers import DefaultRouter
from . import views
from .home_views import HomeFeedView

router = DefaultRouter()
router.register(r"", views.PostViewSet, basename="post")

app_name = "posts"

urlpatterns = [
    path("", include(router.urls)),
    path("feed/home/", HomeFeedView.as_view(), name="home_feed"),
]
