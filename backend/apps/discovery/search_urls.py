from django.urls import path

from .views import PeopleSearchView


urlpatterns = [
    path("users/", PeopleSearchView.as_view(), name="people_search"),
]
