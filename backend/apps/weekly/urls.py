from django.urls import path
from .views import CurrentWeeklyDropView

urlpatterns = [
    path("drop/", CurrentWeeklyDropView.as_view(), name="current_weekly_drop"),
]