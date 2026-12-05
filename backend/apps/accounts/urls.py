from django.urls import path
from .views import GoogleAuthView
from .views import LoginView
from .views import RegisterView
from .views import VerifySchoolEmailView
from .views import ConfirmSchoolEmailCodeView
from .views import ConfirmPasswordResetView
from .views import SaveExpoPushTokenView
from .views import DeleteExpoPushTokenView
from .views import MeView
from .views import ToggleIncognitoView
from .views import ListNotificationsView
from .views import MarkNotificationsReadView
from .views import DeleteNotificationView
from .views import ClearAllNotificationsView
from .views import NotificationUnreadCountView
from .views import MarkSingleNotificationReadView
from .views import RequestPasswordResetView
from .views import VerifyPasswordResetCodeView
from .views import ChangePasswordView
from .views import BlockedUserListCreateView
from .views import BlockedUserDeleteView
from .views import FeedbackSubmissionCreateView
from .views import PrivacySettingsView


urlpatterns = [
    path("login/", LoginView.as_view(), name="login"),
    path("google/", GoogleAuthView.as_view(), name="google_auth"),
    path("register/", RegisterView.as_view(), name="register"),
    path(
        "password-reset/request/",
        RequestPasswordResetView.as_view(),
        name="request_password_reset",
    ),
    path(
        "password-reset/verify/",
        VerifyPasswordResetCodeView.as_view(),
        name="verify_password_reset",
    ),
    path(
        "password-reset/confirm/",
        ConfirmPasswordResetView.as_view(),
        name="confirm_password_reset",
    ),
    path("password/change/", ChangePasswordView.as_view(), name="change_password"),
    path(
        "privacy/blocks/",
        BlockedUserListCreateView.as_view(),
        name="blocked_users",
    ),
    path(
        "privacy/blocks/<uuid:block_id>/",
        BlockedUserDeleteView.as_view(),
        name="delete_blocked_user",
    ),
    path(
        "privacy/settings/",
        PrivacySettingsView.as_view(),
        name="privacy_settings",
    ),
    path("feedback/", FeedbackSubmissionCreateView.as_view(), name="feedback"),
    path("verify-email/", VerifySchoolEmailView.as_view(), name="verify_email"),
    path(
        "verify-email/confirm/",
        ConfirmSchoolEmailCodeView.as_view(),
        name="confirm_verify_email",
    ),
    path("push-token/", SaveExpoPushTokenView.as_view(), name="save_push_token"),
    path("push-token/remove/", DeleteExpoPushTokenView.as_view(), name="remove_push_token"),
    path("me/", MeView.as_view(), name="me"),
    path("incognito/toggle/", ToggleIncognitoView.as_view(), name="toggle_incognito"),
    path("notifications/", ListNotificationsView.as_view(), name="list_notifications"),
    path(
        "notifications/unread-count/",
        NotificationUnreadCountView.as_view(),
        name="notification_unread_count",
    ),
    path(
        "notifications/mark-read/",
        MarkNotificationsReadView.as_view(),
        name="mark_notifications_read",
    ),
    path(
        "notifications/<uuid:notification_id>/mark-read/",
        MarkSingleNotificationReadView.as_view(),
        name="mark_single_notification_read",
    ),
    path(
        "notifications/clear-all/",
        ClearAllNotificationsView.as_view(),
        name="clear_all_notifications",
    ),
    path(
        "notifications/<uuid:notification_id>/",
        DeleteNotificationView.as_view(),
        name="delete_notification",
    ),
]
