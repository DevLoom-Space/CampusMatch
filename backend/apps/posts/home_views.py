from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.pagination import PageNumberPagination
from django.db.models import Case, IntegerField, Q, Value, When, Count, Exists, OuterRef

from discovery.models import Follow
from discovery.models import Like
from .models import PostLike
from matches.models import Match
from .models import Post, PostFeedPreference
from .serializers import PostDetailSerializer


class HomeFeedPagination(PageNumberPagination):
    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50


class HomeFeedView(generics.ListAPIView):
    """
    Get home feed posts from followed, liked, and matched users.

    Priority order:
    1) Matched users
    2) Followed users
    3) Liked users
    """

    permission_classes = [IsAuthenticated]
    serializer_class = PostDetailSerializer
    pagination_class = HomeFeedPagination

    def get_queryset(self):
        user = self.request.user

        # Followed users
        following_ids = Follow.objects.filter(follower=user).values_list(
            "following_id", flat=True
        )

        # Users the current user liked
        liked_user_ids = Like.objects.filter(from_user=user).values_list(
            "to_user_id", flat=True
        )

        # Users matched with current user
        match_pairs = Match.objects.filter(Q(user1=user) | Q(user2=user)).values_list(
            "user1_id", "user2_id"
        )
        matched_user_ids = set()
        for user1_id, user2_id in match_pairs:
            if user1_id != user.id:
                matched_user_ids.add(user1_id)
            if user2_id != user.id:
                matched_user_ids.add(user2_id)

        following_user_ids = set(following_ids)
        liked_user_ids = set(liked_user_ids)

        preference_rows = PostFeedPreference.objects.filter(
            user=user,
            preference_type__in=[
                PostFeedPreference.PREFERENCE_MUTE_AUTHOR,
                PostFeedPreference.PREFERENCE_SEE_FEWER_AUTHOR,
            ],
        ).values_list("author_id", "preference_type")

        muted_author_ids = set()
        see_fewer_author_ids = set()
        for author_id, preference_type in preference_rows:
            if preference_type == PostFeedPreference.PREFERENCE_MUTE_AUTHOR:
                muted_author_ids.add(author_id)
            elif preference_type == PostFeedPreference.PREFERENCE_SEE_FEWER_AUTHOR:
                see_fewer_author_ids.add(author_id)

        eligible_author_ids = matched_user_ids | following_user_ids | liked_user_ids
        eligible_author_ids.add(user.id)
        eligible_author_ids -= muted_author_ids

        if not eligible_author_ids:
            return Post.objects.none()

        # Priority keeps the feed focused on strongest relationships first,
        # while still allowing liked/followed profiles to surface naturally.
        posts = (
            Post.objects.filter(author_id__in=eligible_author_ids)
            .annotate(
                relationship_priority=Case(
                    When(author_id=user.id, then=Value(4)),
                    When(author_id__in=matched_user_ids, then=Value(3)),
                    When(author_id__in=following_user_ids, then=Value(2)),
                    When(author_id__in=liked_user_ids, then=Value(1)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                feed_penalty=Case(
                    When(author_id__in=see_fewer_author_ids, then=Value(1)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                # Annotate counts to allow serializers to use them without extra queries
                likes_count=Count("likes", distinct=True),
                comments_count=Count("comments", distinct=True),
                # Annotate whether the current user liked this post will be set in list()
            )
            .select_related("author", "author__profile")
            .prefetch_related(
                "photos",
                "likes",
                "comments",
                "comments__likes",
                "comments__author",
                "author__profile__photos",
                "comments__author__profile__photos",
            )
            .order_by("-relationship_priority", "feed_penalty", "-created_at")
        )

        return posts

    def list(self, request, *args, **kwargs):
        """Populate serializer context caches to avoid per-object DB queries."""
        queryset = self.filter_queryset(self.get_queryset())

        page = self.paginate_queryset(queryset)
        if page is not None:
            posts = list(page)
        else:
            posts = list(queryset)

        post_ids = [p.id for p in posts]

        # Posts liked by current user (ids and reaction map)
        liked_qs = PostLike.objects.filter(user=request.user, post_id__in=post_ids)
        liked_post_ids = {
            str(pid) for pid in liked_qs.values_list("post_id", flat=True)
        }
        my_reaction_by_post = {
            str(pid): rt for pid, rt in liked_qs.values_list("post_id", "reaction_type")
        }

        # Following ids for authors on this page
        author_ids = {p.author_id for p in posts}
        following_ids = {
            str(fid)
            for fid in Follow.objects.filter(
                follower=request.user, following_id__in=author_ids
            ).values_list("following_id", flat=True)
        }

        # Attach caches to serializer context
        context = self.get_serializer_context()
        context["_liked_post_ids"] = liked_post_ids
        context["_my_reaction_by_post"] = my_reaction_by_post
        context["_following_user_ids"] = following_ids

        serializer = self.get_serializer(
            page if page is not None else queryset, many=True, context=context
        )
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)
