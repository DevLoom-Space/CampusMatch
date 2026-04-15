from django.urls import path
from .views import (
    DiscoveryFeedView,
    LikeUserView,
    WhoLikedMeView,
    ViewUserProfileView,
    WhoViewedMeView,
    PassUserView,
    FollowUserView,
    UnfollowUserView,
    GetFollowersView,
    GetFollowingView,
)


urlpatterns = [
    path("feed/", DiscoveryFeedView.as_view(), name="discovery_feed"),
    path("like/<uuid:user_id>/", LikeUserView.as_view(), name="like_user"),
    path("likes/me/", WhoLikedMeView.as_view(), name="who_liked_me"),
    path(
        "profile/<uuid:user_id>/",
        ViewUserProfileView.as_view(),
        name="view_user_profile",
    ),
    path("views/me/", WhoViewedMeView.as_view(), name="who_viewed_me"),
    path("pass/<uuid:user_id>/", PassUserView.as_view(), name="pass_user"),
    path("follow/<uuid:user_id>/", FollowUserView.as_view(), name="follow_user"),
    path("unfollow/<uuid:user_id>/", UnfollowUserView.as_view(), name="unfollow_user"),
    path("followers/<uuid:user_id>/", GetFollowersView.as_view(), name="get_followers"),
    path("following/<uuid:user_id>/", GetFollowingView.as_view(), name="get_following"),
]
