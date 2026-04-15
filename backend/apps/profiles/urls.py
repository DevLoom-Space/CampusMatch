from django.urls import path
from .views import MyProfileView
from .views import MyPhotoListCreateView
from .views import ProfilePhotoUploadView
from .views import UsernameAvailabilityView

urlpatterns = [
    path("me/", MyProfileView.as_view(), name="my_profile"),
    path(
        "username/availability/",
        UsernameAvailabilityView.as_view(),
        name="username_availability",
    ),
    path("photos/", MyPhotoListCreateView.as_view(), name="my_photos"),
    path("photos/upload/", ProfilePhotoUploadView.as_view(), name="upload_my_photo"),
]
