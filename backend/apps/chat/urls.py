from django.urls import path
from .views import (
    MatchMessagesView,
    SendMessageView,
    ChatUploadView,
    TypingStatusView,
    EligibleChatConnectionsView,
    StartOrOpenConversationView,
    MessageRequestStartView,
    MyMessageRequestsView,
    ChatInboxBulkActionView,
    ChatUnreadSummaryView,
    MessageRequestApproveView,
    MessageRequestRejectView,
    MessageReactionView,
    MarkMatchMessagesReadView,
    CallSignalView,
    DeleteMessageView,
)

urlpatterns = [
    path("upload/", ChatUploadView.as_view(), name="chat_upload"),
    path(
        "eligible/",
        EligibleChatConnectionsView.as_view(),
        name="eligible_chat_connections",
    ),
    path(
        "start/<uuid:user_id>/",
        StartOrOpenConversationView.as_view(),
        name="start_or_open_conversation",
    ),
    path("requests/", MyMessageRequestsView.as_view(), name="my_message_requests"),
    path(
        "inbox/actions/",
        ChatInboxBulkActionView.as_view(),
        name="chat_inbox_bulk_actions",
    ),
    path(
        "unread-summary/", ChatUnreadSummaryView.as_view(), name="chat_unread_summary"
    ),
    path(
        "requests/start/<uuid:user_id>/",
        MessageRequestStartView.as_view(),
        name="start_message_request",
    ),
    path(
        "requests/<uuid:request_id>/approve/",
        MessageRequestApproveView.as_view(),
        name="approve_message_request",
    ),
    path(
        "requests/<uuid:request_id>/reject/",
        MessageRequestRejectView.as_view(),
        name="reject_message_request",
    ),
    path(
        "<uuid:match_id>/typing/",
        TypingStatusView.as_view(),
        name="typing_status",
    ),
    path(
        "<uuid:match_id>/call/",
        CallSignalView.as_view(),
        name="call_signal",
    ),
    path(
        "<uuid:match_id>/messages/", MatchMessagesView.as_view(), name="match_messages"
    ),
    path(
        "<uuid:match_id>/messages/mark-read/",
        MarkMatchMessagesReadView.as_view(),
        name="mark_match_messages_read",
    ),
    path(
        "<uuid:match_id>/messages/send/", SendMessageView.as_view(), name="send_message"
    ),
    path(
        "messages/<uuid:message_id>/reaction/",
        MessageReactionView.as_view(),
        name="message_reaction",
    ),
    path(
        "<uuid:match_id>/messages/<uuid:message_id>/delete/",
        DeleteMessageView.as_view(),
        name="delete_message",
    ),
]
