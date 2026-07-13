from rest_framework import generics
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from django.db.models import (
    Count,
    IntegerField,
    OuterRef,
    Q,
    Subquery,
    Case,
    When,
    Value,
)

from chat.models import Message
from chat.models import ChatInboxPreference
from matches.models import Match
from .serializers import MatchSerializer


class MatchesPagination(PageNumberPagination):
    page_size = 15
    page_size_query_param = "page_size"
    max_page_size = 50


class MyMatchesView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = MatchSerializer
    pagination_class = MatchesPagination

    def get_queryset(self):
        user = self.request.user
        last_message_qs = Message.objects.filter(match_id=OuterRef("pk")).order_by(
            "-created_at", "-id"
        )
        inbox_pref_qs = ChatInboxPreference.objects.filter(
            user=user,
            match_id=OuterRef("pk"),
        )

        return (
            Match.objects.filter(
                Q(user1=user) | Q(user2=user),
                is_active=True,
            )
            .select_related(
                "user1",
                "user2",
                "user1__profile",
                "user2__profile",
                "user1__campus",
                "user2__campus",
            )
            .annotate(
                unread_count_annotated=Count(
                    "messages",
                    filter=Q(messages__is_read=False) & ~Q(messages__sender=user),
                ),
                last_message_id_annotated=Subquery(last_message_qs.values("id")[:1]),
                last_message_content_annotated=Subquery(
                    last_message_qs.values("content")[:1]
                ),
                last_message_type_annotated=Subquery(
                    last_message_qs.values("message_type")[:1]
                ),
                last_message_sender_id_annotated=Subquery(
                    last_message_qs.values("sender_id")[:1]
                ),
                last_message_created_at_annotated=Subquery(
                    last_message_qs.values("created_at")[:1]
                ),
                last_message_is_read_annotated=Subquery(
                    last_message_qs.values("is_read")[:1]
                ),
                last_message_read_at_annotated=Subquery(
                    last_message_qs.values("read_at")[:1]
                ),
                last_message_delivered_at_annotated=Subquery(
                    last_message_qs.values("delivered_at")[:1]
                ),
                last_message_file_name_annotated=Subquery(
                    last_message_qs.values("file_name")[:1]
                ),
                last_message_story_id_annotated=Subquery(
                    last_message_qs.values("story_id")[:1]
                ),
                last_message_call_type_annotated=Subquery(
                    last_message_qs.values("call_type")[:1]
                ),
                last_message_call_status_annotated=Subquery(
                    last_message_qs.values("call_status")[:1]
                ),
                last_message_call_duration_ms_annotated=Subquery(
                    last_message_qs.values("call_duration_ms")[:1]
                ),
                inbox_is_pinned_annotated=Subquery(
                    inbox_pref_qs.values("is_pinned")[:1]
                ),
                inbox_pinned_at_annotated=Subquery(
                    inbox_pref_qs.values("pinned_at")[:1]
                ),
                inbox_is_archived_annotated=Subquery(
                    inbox_pref_qs.values("is_archived")[:1]
                ),
                inbox_is_deleted_annotated=Subquery(
                    inbox_pref_qs.values("is_deleted")[:1]
                ),
                inbox_pin_sort=Case(
                    When(inbox_is_pinned_annotated=True, then=Value(1)),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
            )
            .filter(
                Q(inbox_is_deleted_annotated=False)
                | Q(inbox_is_deleted_annotated__isnull=True)
            )
            .order_by("-inbox_pin_sort", "-inbox_pinned_at_annotated", "-created_at")
        )
