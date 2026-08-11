from datetime import timedelta
import re
from django.core.exceptions import ObjectDoesNotExist

from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.core.cache import cache
from django.db.models import Exists, OuterRef, Case, When, Value, IntegerField, F, Q

from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from profiles.models import Profile, Photo
from profiles.media import get_primary_photo_url
from matches.models import Match
from payments.utils import has_active_premium
from accounts.services.expo_push import send_expo_push
from accounts.models import Notification as InAppNotification, UserBlock

from .models import DailySwipe, Like, Pass, ProfileView, Follow
from .serializers import (
    DiscoveryProfileSerializer,
    PublicProfileSerializer,
    FollowSerializer,
    PeopleSearchResultSerializer,
)

from weekly.utils import get_active_drop_for_user
from weekly.models import WeeklyDropPick
from rest_framework.pagination import PageNumberPagination


class DiscoveryPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 50


class PeopleSearchPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 30


DAILY_SWIPE_LIMIT = 30
DAILY_SWIPE_LIMIT_MESSAGE = f"Your {DAILY_SWIPE_LIMIT} swipes per day are used up."
DISCOVERY_CACHE_TTL_SECONDS = 45
LIKED_YOU_PUSH_COOLDOWN_SECONDS = 6 * 60 * 60


def _discovery_cache_version(user_id: str) -> int:
    key = f"discovery:v:{user_id}"
    version = cache.get(key)
    if version is None:
        cache.set(key, 1, None)
        return 1
    return int(version)


def _bump_discovery_cache_version(user_id: str) -> None:
    key = f"discovery:v:{user_id}"
    try:
        cache.incr(key)
    except ValueError:
        cache.set(key, 2, None)


def _bump_mutuals_cache_version(user_id: str) -> None:
    """Increment mutuals cache version for a user to invalidate all their mutuals caches."""
    key = f"mutuals:v:{str(user_id)}"
    try:
        cache.incr(key)
    except ValueError:
        cache.set(key, 1, None)


def _bump_related_viewers_mutuals_cache_versions(*user_ids: str) -> None:
    """Aggressively invalidate mutuals caches for users socially adjacent to provided users."""
    normalized_user_ids = {str(uid) for uid in user_ids if uid}
    if not normalized_user_ids:
        return

    related_viewer_ids = set(normalized_user_ids)

    follower_ids = Follow.objects.filter(
        following_id__in=normalized_user_ids
    ).values_list("follower_id", flat=True)
    following_ids = Follow.objects.filter(
        follower_id__in=normalized_user_ids
    ).values_list("following_id", flat=True)

    related_viewer_ids.update(str(uid) for uid in follower_ids)
    related_viewer_ids.update(str(uid) for uid in following_ids)

    for related_viewer_id in related_viewer_ids:
        _bump_mutuals_cache_version(related_viewer_id)


def _discovery_cache_key(
    user_id: str, page: int, page_size: int, version: int, context: str
) -> str:
    return f"discovery:feed:{user_id}:p{page}:s{page_size}:v{version}:ctx:{context}"


def _attach_serving_metadata(results, context: str, page: int, page_size: int):
    offset = max(page - 1, 0) * page_size
    enriched = []
    for index, item in enumerate(results):
        row = dict(item)
        row["served_context"] = context
        row["served_rank_position"] = offset + index + 1
        enriched.append(row)
    return enriched


def _should_send_liked_you_push(from_user_id: str, to_user_id: str) -> bool:
    """
    Rate-limit repeated liked-you pushes from the same actor to the same recipient.
    Uses cache.add so the first event sends immediately and repeats are muted briefly.
    """
    cache_key = f"discovery:push:liked_you:{from_user_id}:{to_user_id}"
    return bool(cache.add(cache_key, "1", LIKED_YOU_PUSH_COOLDOWN_SECONDS))


def _safe_profile(user):
    try:
        return user.profile
    except ObjectDoesNotExist:
        return None


def is_user_in_weekly_picks(drop, user, target_user) -> bool:
    return WeeklyDropPick.objects.filter(
        drop=drop, user=user, picked_user=target_user
    ).exists()


def _get_related_campus_ids(user) -> list[str]:
    if not getattr(user, "id", None):
        return []

    related_campus_ids = set()

    follow_campus_ids = (
        Follow.objects.filter(Q(follower=user) | Q(following=user))
        .annotate(
            related_campus_id=Case(
                When(follower=user, then=F("following__campus_id")),
                default=F("follower__campus_id"),
            )
        )
        .exclude(related_campus_id__isnull=True)
        .values_list("related_campus_id", flat=True)
        .distinct()
    )
    like_campus_ids = (
        Like.objects.filter(Q(from_user=user) | Q(to_user=user))
        .annotate(
            related_campus_id=Case(
                When(from_user=user, then=F("to_user__campus_id")),
                default=F("from_user__campus_id"),
            )
        )
        .exclude(related_campus_id__isnull=True)
        .values_list("related_campus_id", flat=True)
        .distinct()
    )
    match_campus_ids = (
        Match.objects.filter(Q(user1=user) | Q(user2=user), is_active=True)
        .annotate(
            related_campus_id=Case(
                When(user1=user, then=F("user2__campus_id")),
                default=F("user1__campus_id"),
            )
        )
        .exclude(related_campus_id__isnull=True)
        .values_list("related_campus_id", flat=True)
        .distinct()
    )

    for campus_id in [*follow_campus_ids, *like_campus_ids, *match_campus_ids]:
        if campus_id and campus_id != user.campus_id:
            related_campus_ids.add(campus_id)

    return list(related_campus_ids)


def _get_people_search_base_queryset(user):
    blocked_user_ids = UserBlock.objects.filter(blocker=user).values_list(
        "blocked_user_id", flat=True
    )
    blocking_user_ids = UserBlock.objects.filter(blocked_user=user).values_list(
        "blocker_id", flat=True
    )
    follows_me_subquery = Follow.objects.filter(
        follower=OuterRef("user"),
        following=user,
    )
    is_following_subquery = Follow.objects.filter(
        follower=user,
        following=OuterRef("user"),
    )
    is_matched_subquery = Match.objects.filter(is_active=True).filter(
        Q(user1=user, user2=OuterRef("user")) | Q(user1=OuterRef("user"), user2=user)
    )

    return (
        Profile.objects.select_related("user", "user__campus")
        .prefetch_related("photos")
        .filter(
            user__is_active=True,
            user__is_incognito=False,
        )
        .exclude(user=user)
        .exclude(user_id__in=blocked_user_ids)
        .exclude(user_id__in=blocking_user_ids)
        .filter(Q(full_name__gt="") | Q(user__username__gt=""))
        .annotate(
            is_same_campus=Case(
                *(
                    [When(user__campus_id=user.campus_id, then=Value(1))]
                    if user.campus_id
                    else []
                ),
                default=Value(0),
                output_field=IntegerField(),
            ),
            follows_me=Exists(follows_me_subquery),
            is_following=Exists(is_following_subquery),
            is_matched=Exists(is_matched_subquery),
        )
    )


class DiscoveryFeedView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = DiscoveryProfileSerializer
    pagination_class = DiscoveryPagination

    def get_queryset(self):
        user = self.request.user
        context = str(self.request.query_params.get("context", "discover_default"))
        now = timezone.now()
        active_5m = now - timedelta(minutes=5)
        active_60m = now - timedelta(hours=1)
        active_24h = now - timedelta(hours=24)
        viewer_profile = getattr(user, "profile", None)
        viewer_major = (getattr(viewer_profile, "major", "") or "").strip()
        viewer_year = (getattr(viewer_profile, "year_of_study", "") or "").strip()
        related_campus_ids = _get_related_campus_ids(user)

        # Campus social discovery: show people in same campus for following
        follows_me_subquery = Follow.objects.filter(
            follower=OuterRef("user"),
            following=user,
        )
        is_following_subquery = Follow.objects.filter(
            follower=user,
            following=OuterRef("user"),
        )

        liked_user_ids = Like.objects.filter(from_user=user).values_list(
            "to_user_id", flat=True
        )
        passed_user_ids = Pass.objects.filter(from_user=user).values_list(
            "to_user_id", flat=True
        )
        blocked_user_ids = UserBlock.objects.filter(blocker=user).values_list(
            "blocked_user_id", flat=True
        )
        blocking_user_ids = UserBlock.objects.filter(blocked_user=user).values_list(
            "blocker_id", flat=True
        )
        profile_photo_exists = Photo.objects.filter(profile=OuterRef("pk"))

        qs = (
            Profile.objects.select_related("user", "user__campus")
            .prefetch_related("photos")
            .filter(
                user__is_active=True,
                user__is_incognito=False,
                full_name__isnull=False,
                year_of_study__isnull=False,
                major__isnull=False,
            )
            .exclude(full_name="")
            .exclude(year_of_study="")
            .exclude(major="")
            .exclude(user=user)
            .exclude(user_id__in=liked_user_ids)
            .exclude(user_id__in=passed_user_ids)
            .exclude(user_id__in=blocked_user_ids)
            .exclude(user_id__in=blocking_user_ids)
            .annotate(has_profile_photo=Exists(profile_photo_exists))
            .filter(
                Q(has_profile_photo=True)
                | (Q(avatar_image_url__isnull=False) & ~Q(avatar_image_url=""))
            )
            .annotate(
                follows_me=Exists(follows_me_subquery),
                is_following=Exists(is_following_subquery),
                is_same_campus=Case(
                    *(
                        [When(user__campus_id=user.campus_id, then=Value(1))]
                        if user.campus_id
                        else []
                    ),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                is_related_campus=Case(
                    *(
                        [When(user__campus_id__in=related_campus_ids, then=Value(1))]
                        if related_campus_ids
                        else []
                    ),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                same_major_score=Case(
                    *(
                        [When(major__iexact=viewer_major, then=Value(1))]
                        if viewer_major
                        else []
                    ),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                same_year_score=Case(
                    *(
                        [When(year_of_study__iexact=viewer_year, then=Value(1))]
                        if viewer_year
                        else []
                    ),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                recent_activity_score=Case(
                    When(last_active_at__gte=active_5m, then=Value(40)),
                    When(last_active_at__gte=active_60m, then=Value(30)),
                    When(last_active_at__gte=active_24h, then=Value(15)),
                    default=Value(5),
                    output_field=IntegerField(),
                ),
                verification_priority=Case(
                    When(user__is_verified=True, then=Value(1)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
            )
        )

        if context in {"home_inline", "home_campus_mix"}:
            follow_weight = 60
            following_weight = 18
            same_campus_weight = 56
            related_campus_weight = 24
            same_major_weight = 14
            same_year_weight = 8
            premium_weight = 14
            verified_weight = 10
            activity_weight = 1
        else:
            follow_weight = 48
            following_weight = 12
            same_campus_weight = 42
            related_campus_weight = 18
            same_major_weight = 10
            same_year_weight = 6
            premium_weight = 18
            verified_weight = 12
            activity_weight = 1

        qs = qs.annotate(
            campus_priority=Case(
                When(is_same_campus=1, then=Value(2)),
                When(is_related_campus=1, then=Value(1)),
                default=Value(0),
                output_field=IntegerField(),
            ),
            follow_signal_score=Case(
                When(follows_me=True, then=Value(follow_weight)),
                default=Value(0),
                output_field=IntegerField(),
            ),
            following_signal_score=Case(
                When(is_following=True, then=Value(following_weight)),
                default=Value(0),
                output_field=IntegerField(),
            ),
            campus_signal_score=Case(
                When(is_same_campus=1, then=Value(same_campus_weight)),
                When(is_related_campus=1, then=Value(related_campus_weight)),
                default=Value(0),
                output_field=IntegerField(),
            ),
            same_major_signal_score=Case(
                When(same_major_score=1, then=Value(same_major_weight)),
                default=Value(0),
                output_field=IntegerField(),
            ),
            same_year_signal_score=Case(
                When(same_year_score=1, then=Value(same_year_weight)),
                default=Value(0),
                output_field=IntegerField(),
            ),
            premium_signal_score=Case(
                When(user__is_premium=True, then=Value(premium_weight)),
                default=Value(0),
                output_field=IntegerField(),
            ),
            verified_signal_score=Case(
                When(user__is_verified=True, then=Value(verified_weight)),
                default=Value(0),
                output_field=IntegerField(),
            ),
            recommendation_score=(
                F("follow_signal_score")
                + F("following_signal_score")
                + F("campus_signal_score")
                + F("same_major_signal_score")
                + F("same_year_signal_score")
                + F("premium_signal_score")
                + F("verified_signal_score")
                + (F("recent_activity_score") * Value(activity_weight))
            ),
            recommendation_reason=Case(
                When(
                    Q(follows_me=True) | Q(is_following=True),
                    then=Value("mutual_interest"),
                ),
                When(is_same_campus=1, then=Value("same_campus")),
                When(user__is_premium=True, then=Value("premium_active")),
                When(user__is_verified=True, then=Value("verified_profile")),
                default=Value("active_recently"),
            ),
        )
        preferred_gender = (
            getattr(viewer_profile, "looking_for_gender", "") if viewer_profile else ""
        )
        viewer_gender = (getattr(viewer_profile, "gender", "") or "").strip().lower()

        if context == "home_inline":
            opposite_gender = (
                "female"
                if viewer_gender == "male"
                else "male" if viewer_gender == "female" else ""
            )
            if opposite_gender:
                qs = qs.filter(gender=opposite_gender)
        elif preferred_gender:
            preferred_qs = qs.filter(gender=preferred_gender)
            if preferred_qs.exists():
                qs = preferred_qs

        return qs.order_by(
            "-campus_priority",
            "-recommendation_score",
            "-verification_priority",
            "-recent_activity_score",
            "-last_active_at",
            "-created_at",
        )

    def list(self, request, *args, **kwargs):
        user = request.user

        today = timezone.localdate()
        daily, _ = DailySwipe.objects.get_or_create(user=user, date=today)
        used = daily.swipe_count
        remaining = max(0, DAILY_SWIPE_LIMIT - used)
        premium_active = has_active_premium(user)

        if remaining <= 0 and not premium_active:
            return Response(
                {
                    "weekly_drop_active": False,
                    "unlimited_swipes": False,
                    "limit": DAILY_SWIPE_LIMIT,
                    "used": used,
                    "remaining": remaining,
                    "reset_date": str(today),
                    "count": 0,
                    "next": None,
                    "previous": None,
                    "results": [],
                    "message": DAILY_SWIPE_LIMIT_MESSAGE,
                }
            )

        active_drop = get_active_drop_for_user(user)
        if active_drop:
            return Response(
                {
                    "weekly_drop_active": True,
                    "unlimited_swipes": premium_active,
                    "drop_id": str(active_drop.id),
                    "starts_at": active_drop.starts_at,
                    "ends_at": active_drop.ends_at,
                    "message": "Weekly Match Drop is live. Use /api/weekly/drop/.",
                    "limit": None if premium_active else DAILY_SWIPE_LIMIT,
                    "used": used,
                    "remaining": None if premium_active else remaining,
                    "reset_date": str(today),
                    "count": 0,
                    "next": None,
                    "previous": None,
                    "results": [],
                }
            )

        page = int(request.query_params.get("page", 1) or 1)
        page_size = (
            self.paginator.get_page_size(request) or DiscoveryPagination.page_size
        )
        context = str(request.query_params.get("context", "discover_default"))
        version = _discovery_cache_version(str(user.id))
        cache_key = _discovery_cache_key(
            str(user.id), page, page_size, version, context
        )

        cached_payload = cache.get(cache_key)
        if cached_payload is not None:
            return Response(cached_payload)

        queryset = self.get_queryset()
        paginated_page = self.paginate_queryset(queryset)

        if paginated_page is not None:
            serializer = self.get_serializer(paginated_page, many=True)
            paginated = self.get_paginated_response(serializer.data)
            ranked_results = _attach_serving_metadata(
                paginated.data["results"], context, page, page_size
            )

            payload = {
                "weekly_drop_active": False,
                "unlimited_swipes": premium_active,
                "serving_context": context,
                "limit": None if premium_active else DAILY_SWIPE_LIMIT,
                "used": used,
                "remaining": None if premium_active else remaining,
                "reset_date": str(today),
                "count": paginated.data["count"],
                "next": paginated.data["next"],
                "previous": paginated.data["previous"],
                "results": ranked_results,
            }
            cache.set(cache_key, payload, DISCOVERY_CACHE_TTL_SECONDS)
            return Response(payload)

        serializer = self.get_serializer(queryset, many=True)
        ranked_results = _attach_serving_metadata(
            serializer.data, context, page, page_size
        )
        payload = {
            "weekly_drop_active": False,
            "unlimited_swipes": premium_active,
            "serving_context": context,
            "limit": None if premium_active else DAILY_SWIPE_LIMIT,
            "used": used,
            "remaining": None if premium_active else remaining,
            "reset_date": str(today),
            "count": len(serializer.data),
            "next": None,
            "previous": None,
            "results": ranked_results,
        }
        cache.set(cache_key, payload, DISCOVERY_CACHE_TTL_SECONDS)
        return Response(payload)


class PeopleSearchView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = PeopleSearchResultSerializer
    pagination_class = PeopleSearchPagination

    @staticmethod
    def _parse_bool_param(value):
        return str(value or "").strip().lower() in ("1", "true", "yes")

    def get_queryset(self):
        user = self.request.user
        params = self.request.query_params

        raw_query = str(params.get("q", "") or "").strip()
        raw_query = raw_query.lstrip("@").strip()

        # --- Optional filters -------------------------------------------------
        same_campus_only = self._parse_bool_param(params.get("same_campus"))
        verified_only = self._parse_bool_param(params.get("verified"))
        year_of_study = str(params.get("year_of_study", "") or "").strip()
        major = str(params.get("major", "") or "").strip()

        has_filters = bool(
            same_campus_only or verified_only or year_of_study or major
        )

        # No text query AND no filters means the caller has not asked for
        # anything yet. Returning none keeps the idle screen cheap.
        if not raw_query and not has_filters:
            return Profile.objects.none()

        queryset = _get_people_search_base_queryset(user)

        if same_campus_only:
            # A user with no campus set cannot have campus peers; returning an
            # empty queryset is more honest than silently ignoring the filter.
            if not user.campus_id:
                return Profile.objects.none()
            queryset = queryset.filter(user__campus_id=user.campus_id)

        if verified_only:
            queryset = queryset.filter(user__is_verified=True)

        if year_of_study:
            queryset = queryset.filter(year_of_study__iexact=year_of_study)

        if major:
            queryset = queryset.filter(major__icontains=major)

        # --- Browse mode: filters only, no text query -------------------------
        # Skips the whole relevance-scoring apparatus, which would score every
        # row identically with an empty query anyway. Ordered deterministically
        # (ending in `id`) so pagination cannot repeat or drop rows.
        if not raw_query:
            return queryset.order_by(
                "-is_same_campus",
                "-is_matched",
                "-follows_me",
                "-is_following",
                "-user__is_verified",
                "-user__is_premium",
                "full_name",
                "user__username",
                "id",
            )

        tokens = [token for token in re.split(r"\s+", raw_query) if token]
        username_exact_query = Q(user__username__iexact=raw_query)
        username_prefix_query = Q(user__username__istartswith=raw_query)
        username_contains_query = Q(user__username__icontains=raw_query)
        full_name_exact_query = Q(full_name__iexact=raw_query)
        full_name_prefix_query = Q(full_name__istartswith=raw_query)
        full_name_query = Q(full_name__icontains=raw_query)
        token_query = Q()
        if len(tokens) > 1:
            for token in tokens:
                token_query &= Q(full_name__icontains=token)
            full_name_query = full_name_query | token_query

        search_query = (
            username_exact_query
            | username_prefix_query
            | username_contains_query
            | full_name_exact_query
            | full_name_prefix_query
            | full_name_query
        )

        return (
            queryset.filter(search_query)
            .annotate(
                search_match_tier=Case(
                    When(username_exact_query, then=Value(6)),
                    When(username_prefix_query, then=Value(5)),
                    When(full_name_exact_query, then=Value(4)),
                    When(full_name_prefix_query, then=Value(3)),
                    *([When(token_query, then=Value(2))] if len(tokens) > 1 else []),
                    When(full_name_query | username_contains_query, then=Value(1)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                username_exact_score=Case(
                    When(username_exact_query, then=Value(240)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                username_prefix_score=Case(
                    When(username_prefix_query, then=Value(180)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                username_contains_score=Case(
                    When(username_contains_query, then=Value(28)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                full_name_exact_score=Case(
                    When(full_name_exact_query, then=Value(130)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                full_name_prefix_score=Case(
                    When(full_name_prefix_query, then=Value(92)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                full_name_contains_score=Case(
                    When(full_name_query, then=Value(34)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                multi_token_score=Case(
                    *([When(token_query, then=Value(54))] if len(tokens) > 1 else []),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                campus_bonus_score=Case(
                    When(is_same_campus=1, then=Value(18)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                matched_bonus_score=Case(
                    When(is_matched=True, then=Value(14)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                follows_me_bonus_score=Case(
                    When(follows_me=True, then=Value(10)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                following_bonus_score=Case(
                    When(is_following=True, then=Value(6)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                verification_bonus_score=Case(
                    When(user__is_verified=True, then=Value(4)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                premium_bonus_score=Case(
                    When(user__is_premium=True, then=Value(2)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                search_relevance_score=(
                    F("username_exact_score")
                    + F("username_prefix_score")
                    + F("username_contains_score")
                    + F("full_name_exact_score")
                    + F("full_name_prefix_score")
                    + F("full_name_contains_score")
                    + F("multi_token_score")
                    + F("campus_bonus_score")
                    + F("matched_bonus_score")
                    + F("follows_me_bonus_score")
                    + F("following_bonus_score")
                    + F("verification_bonus_score")
                    + F("premium_bonus_score")
                ),
            )
            .order_by(
                "-search_match_tier",
                "-search_relevance_score",
                "-is_same_campus",
                "-is_matched",
                "-follows_me",
                "-is_following",
                "-user__is_verified",
                "-user__is_premium",
                "full_name",
                "user__username",
            )
        )


class LikeUserView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, user_id):
        user = request.user

        if str(user.id) == str(user_id):
            return Response({"error": "Cannot like yourself."}, status=400)

        target_user = get_object_or_404(user.__class__, id=user_id)

        # Weekly drop enforcement
        active_drop = get_active_drop_for_user(user)
        pick = None

        if active_drop:
            allowed = is_user_in_weekly_picks(active_drop, user, target_user)
            if not allowed:
                return Response(
                    {
                        "error": "You can only like weekly drop picks during the active drop window."
                    },
                    status=400,
                )

            pick = WeeklyDropPick.objects.filter(
                drop=active_drop, user=user, picked_user=target_user
            ).first()

            if pick and pick.action:
                return Response(
                    {"error": "You already acted on this weekly pick."}, status=400
                )

        # Swipe limit
        today = timezone.localdate()
        daily, _ = DailySwipe.objects.get_or_create(user=user, date=today)

        if (not has_active_premium(user)) and daily.swipe_count >= DAILY_SWIPE_LIMIT:
            return Response({"error": DAILY_SWIPE_LIMIT_MESSAGE}, status=400)

        like, created = Like.objects.get_or_create(from_user=user, to_user=target_user)

        if not created:
            return Response({"message": "Already liked."}, status=200)

        # mark weekly pick action
        if pick:
            pick.action = "like"
            pick.acted_at = timezone.now()
            pick.save(update_fields=["action", "acted_at"])

        daily.swipe_count += 1
        daily.save(update_fields=["swipe_count"])

        reverse_like_exists = Like.objects.filter(
            from_user=target_user, to_user=user
        ).exists()

        match_created = False

        if reverse_like_exists:
            user_ids = sorted([str(user.id), str(target_user.id)])
            match, _ = Match.objects.get_or_create(
                user1_id=user_ids[0], user2_id=user_ids[1]
            )
            if not match.is_active:
                match.is_active = True
                match.save(update_fields=["is_active"])
            match_created = True

        _bump_discovery_cache_version(str(user.id))
        _bump_discovery_cache_version(str(target_user.id))

        if not match_created:
            if (
                target_user.notifications_enabled
                and target_user.expo_push_token
                and _should_send_liked_you_push(str(user.id), str(target_user.id))
            ):
                actor_name = (
                    getattr(getattr(user, "profile", None), "full_name", None)
                    or "Someone"
                )
                send_expo_push(
                    token=target_user.expo_push_token,
                    title="Someone liked you ❤️",
                    body=f"{actor_name} liked your profile.",
                    data={"type": "profile_like", "actor_user_id": str(user.id)},
                )

        remaining_after = (
            None
            if has_active_premium(user)
            else max(0, DAILY_SWIPE_LIMIT - daily.swipe_count)
        )

        return Response(
            {
                "liked": True,
                "match": match_created,
                "message_request_available": has_active_premium(user),
                "swipes_left": remaining_after,
            },
            status=status.HTTP_200_OK,
        )


class PassUserView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, user_id):
        user = request.user

        if str(user.id) == str(user_id):
            return Response({"error": "Cannot pass yourself."}, status=400)

        target_user = get_object_or_404(user.__class__, id=user_id)

        # Weekly drop enforcement
        active_drop = get_active_drop_for_user(user)
        pick = None

        if active_drop:
            allowed = is_user_in_weekly_picks(active_drop, user, target_user)
            if not allowed:
                return Response(
                    {
                        "error": "You can only pass weekly drop picks during the active drop window."
                    },
                    status=400,
                )

            pick = WeeklyDropPick.objects.filter(
                drop=active_drop, user=user, picked_user=target_user
            ).first()

            if pick and pick.action:
                return Response(
                    {"error": "You already acted on this weekly pick."}, status=400
                )

        today = timezone.localdate()
        daily, _ = DailySwipe.objects.get_or_create(user=user, date=today)

        if (not has_active_premium(user)) and daily.swipe_count >= DAILY_SWIPE_LIMIT:
            return Response({"error": DAILY_SWIPE_LIMIT_MESSAGE}, status=400)

        _, created = Pass.objects.get_or_create(from_user=user, to_user=target_user)

        if pick and created:
            pick.action = "pass"
            pick.acted_at = timezone.now()
            pick.save(update_fields=["action", "acted_at"])

        if created:
            daily.swipe_count += 1
            daily.save(update_fields=["swipe_count"])

        _bump_discovery_cache_version(str(user.id))

        remaining_after = (
            None
            if has_active_premium(user)
            else max(0, DAILY_SWIPE_LIMIT - daily.swipe_count)
        )

        return Response({"passed": True, "swipes_left": remaining_after}, status=200)


class WhoLikedMeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        likes = list(
            Like.objects.filter(to_user=user).select_related(
                "from_user", "from_user__campus"
            )
        )
        like_count = len(likes)

        unlocked = user.is_premium or (
            user.who_liked_unlock_until and user.who_liked_unlock_until > timezone.now()
        )

        sender_ids = [like.from_user_id for like in likes]
        profiles_by_user_id = {
            profile.user_id: profile
            for profile in Profile.objects.filter(
                user_id__in=sender_ids
            ).prefetch_related("photos")
        }

        data = []
        for like in likes:
            sender = like.from_user
            profile = profiles_by_user_id.get(sender.id)
            primary = get_primary_photo_url(profile)

            age = None
            campus_hint = None
            is_verified = False
            if profile:
                if profile.date_of_birth:
                    today = timezone.localdate()
                    dob = profile.date_of_birth
                    age = (
                        today.year
                        - dob.year
                        - ((today.month, today.day) < (dob.month, dob.day))
                    )
                campus_hint = sender.campus.short_code if sender.campus else None
                is_verified = bool(sender.is_verified)

            data.append(
                {
                    "user_id": str(sender.id) if unlocked else None,
                    "full_name": (
                        (profile.full_name if profile else "")
                        if unlocked
                        else "Someone"
                    ),
                    "primary_photo": primary if unlocked else None,
                    "blurred": not unlocked,
                    "age": age if unlocked else None,
                    "campus": campus_hint,
                    "is_verified": is_verified if unlocked else False,
                }
            )

        return Response({"like_count": like_count, "results": data})


class ViewUserProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, user_id):
        user = request.user

        target_user = get_object_or_404(user.__class__, id=user_id)

        if target_user.id == user.id:
            return Response({"error": "Cannot view your own profile here."}, status=400)

        twelve_hours_ago = timezone.now() - timedelta(hours=12)
        already_viewed_recently = ProfileView.objects.filter(
            viewer=user, viewed=target_user, created_at__gte=twelve_hours_ago
        ).exists()

        if not already_viewed_recently:
            ProfileView.objects.create(viewer=user, viewed=target_user)
            InAppNotification.objects.create(
                recipient=target_user, actor=user, notification_type="profile_visit"
            )

            if target_user.notifications_enabled and target_user.expo_push_token:
                viewer_name = (
                    getattr(getattr(user, "profile", None), "full_name", None)
                    or "Someone"
                )
                viewer_first_name = (
                    viewer_name.strip().split()[0] if viewer_name else "Someone"
                )
                recipient_can_reveal_viewer = has_active_premium(target_user)
                push_body = (
                    f"{viewer_first_name} viewed your profile."
                    if recipient_can_reveal_viewer
                    else "Someone viewed your profile. Upgrade to reveal them."
                )
                push_data = {
                    "type": "profile_visit",
                    "gated": not recipient_can_reveal_viewer,
                    **(
                        {"actor_user_id": str(user.id)}
                        if recipient_can_reveal_viewer
                        else {}
                    ),
                }
                send_expo_push(
                    token=target_user.expo_push_token,
                    title="Profile visit 👀",
                    body=push_body,
                    data=push_data,
                )

        profile, _ = Profile.objects.get_or_create(user=target_user)
        data = PublicProfileSerializer(
            profile,
            context={"request": request},
        ).data
        return Response(data)


class WhoViewedMeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        views_qs = ProfileView.objects.filter(viewed=user).select_related("viewer")
        view_count = views_qs.count()

        views = list(views_qs[:50])
        viewer_ids = [item.viewer_id for item in views]
        profiles_by_user_id = {
            profile.user_id: profile
            for profile in Profile.objects.filter(
                user_id__in=viewer_ids
            ).prefetch_related("photos")
        }

        results = []
        for v in views:
            viewer = v.viewer
            prof = profiles_by_user_id.get(viewer.id)
            primary = get_primary_photo_url(prof)

            results.append(
                {
                    "user_id": str(viewer.id),
                    "full_name": prof.full_name if prof else "",
                    "primary_photo": primary if user.is_premium else None,
                    "blurred": not user.is_premium,
                    "viewed_at": v.created_at,
                }
            )

        return Response({"view_count": view_count, "results": results})


class FollowUserView(APIView):
    """Follow a user for social feed"""

    permission_classes = [IsAuthenticated]

    def post(self, request, user_id):
        user = request.user

        if str(user.id) == str(user_id):
            return Response({"error": "Cannot follow yourself."}, status=400)

        target_user = get_object_or_404(user.__class__, id=user_id)

        follow, created = Follow.objects.get_or_create(
            follower=user, following=target_user
        )

        if not created:
            return Response({"message": "Already following."}, status=200)

        # Open chat eligibility: mutual follows become a chat-eligible match.
        reverse_exists = Follow.objects.filter(
            follower=target_user,
            following=user,
        ).exists()

        if reverse_exists:
            user_ids = sorted([str(user.id), str(target_user.id)])
            Match.objects.get_or_create(
                user1_id=user_ids[0],
                user2_id=user_ids[1],
            )

        _bump_discovery_cache_version(str(user.id))
        _bump_discovery_cache_version(str(target_user.id))

        _bump_related_viewers_mutuals_cache_versions(
            str(user.id),
            str(target_user.id),
        )

        # Create in-app notification
        from accounts.models import Notification

        Notification.objects.create(
            recipient=target_user,
            actor=user,
            notification_type="started_following",
            metadata={},
        )

        if target_user.notifications_enabled and target_user.expo_push_token:
            follower_name = (
                user.profile.full_name
                if hasattr(user, "profile") and user.profile and user.profile.full_name
                else "Someone"
            )
            send_expo_push(
                token=target_user.expo_push_token,
                title="New follower",
                body=f"{follower_name} started following you.",
                data={"type": "follow", "user_id": str(user.id)},
            )

        return Response({"message": "Following"}, status=201)


class UnfollowUserView(APIView):
    """Unfollow a user"""

    permission_classes = [IsAuthenticated]

    def post(self, request, user_id):
        user = request.user

        follow = Follow.objects.filter(follower=user, following_id=user_id).first()

        if not follow:
            return Response({"error": "Not following this user."}, status=400)

        follow.delete()

        _bump_discovery_cache_version(str(user.id))
        _bump_discovery_cache_version(str(user_id))

        _bump_related_viewers_mutuals_cache_versions(
            str(user.id),
            str(user_id),
        )

        return Response({"message": "Unfollowed"}, status=200)


class GetFollowersView(APIView):
    """Get list of followers"""

    permission_classes = [IsAuthenticated]

    def get(self, request, user_id):
        target_user = get_object_or_404(request.user.__class__, id=user_id)

        followers = Follow.objects.filter(following=target_user).select_related(
            "follower", "follower__profile"
        )

        # Support a "known" query param to return only followers the requester already follows (mutuals)
        known = str(request.query_params.get("known") or "").lower()
        if known in {"1", "true", "yes"}:
            viewer_following_ids = Follow.objects.filter(
                follower=request.user
            ).values_list("following_id", flat=True)
            followers = followers.filter(follower_id__in=viewer_following_ids)

        follower_ids = [follow.follower_id for follow in followers]
        request_following_ids = set(
            Follow.objects.filter(
                follower=request.user,
                following_id__in=follower_ids,
            ).values_list("following_id", flat=True)
        )
        follows_request_user_ids = set(
            Follow.objects.filter(
                follower_id__in=follower_ids,
                following=request.user,
            ).values_list("follower_id", flat=True)
        )

        data = []
        for follow in followers:
            follower = follow.follower
            profile = _safe_profile(follower)
            primary = get_primary_photo_url(profile)
            full_name = (
                (profile.full_name if profile else "")
                or follower.username
                or "CampusMatch Member"
            )

            data.append(
                {
                    "user_id": str(follower.id),
                    "username": follower.username,
                    "display_handle": (
                        f"@{follower.username}" if follower.username else None
                    ),
                    "full_name": full_name,
                    "primary_photo": primary,
                    "is_following": follower.id in request_following_ids,
                    "follows_me": follower.id in follows_request_user_ids,
                }
            )

        return Response({"count": len(data), "results": data})


class GetFollowingView(APIView):
    """Get list of users being followed"""

    permission_classes = [IsAuthenticated]

    def get(self, request, user_id):
        target_user = get_object_or_404(request.user.__class__, id=user_id)

        following = Follow.objects.filter(follower=target_user).select_related(
            "following", "following__profile"
        )

        followed_user_ids = [follow.following_id for follow in following]
        request_following_ids = set(
            Follow.objects.filter(
                follower=request.user,
                following_id__in=followed_user_ids,
            ).values_list("following_id", flat=True)
        )
        follows_request_user_ids = set(
            Follow.objects.filter(
                follower_id__in=followed_user_ids,
                following=request.user,
            ).values_list("follower_id", flat=True)
        )

        data = []
        for follow in following:
            followed_user = follow.following
            profile = _safe_profile(followed_user)
            primary = get_primary_photo_url(profile)
            full_name = (
                (profile.full_name if profile else "")
                or followed_user.username
                or "CampusMatch Member"
            )

            data.append(
                {
                    "user_id": str(followed_user.id),
                    "username": followed_user.username,
                    "display_handle": (
                        f"@{followed_user.username}" if followed_user.username else None
                    ),
                    "full_name": full_name,
                    "primary_photo": primary,
                    "is_following": followed_user.id in request_following_ids,
                    "follows_me": followed_user.id in follows_request_user_ids,
                }
            )

        return Response({"count": len(data), "results": data})