from rest_framework.exceptions import PermissionDenied

from payments.utils import has_active_premium


VOICE_NOTES_PREMIUM_MESSAGE = "Premium subscription required for voice notes."
CALLS_PREMIUM_MESSAGE = "Premium subscription required for voice and video calls."
CALLS_BOTH_PREMIUM_MESSAGE = (
    "Calls are available only between users with active premium."
)


def has_voice_note_access(user) -> bool:
    return has_active_premium(user)


def ensure_voice_note_access(user) -> None:
    if not has_voice_note_access(user):
        raise PermissionDenied(VOICE_NOTES_PREMIUM_MESSAGE)


def has_call_tools_access(user, other_user=None) -> bool:
    if not has_active_premium(user):
        return False

    if other_user is not None and not has_active_premium(other_user):
        return False

    return True


def ensure_call_tools_access(user, other_user=None) -> None:
    if not has_active_premium(user):
        raise PermissionDenied(CALLS_PREMIUM_MESSAGE)

    if other_user is not None and not has_active_premium(other_user):
        raise PermissionDenied(CALLS_BOTH_PREMIUM_MESSAGE)
