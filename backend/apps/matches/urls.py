from django.urls import path
from .views import MyMatchesView

urlpatterns = [
    path("", MyMatchesView.as_view(), name="my_matches"),
]