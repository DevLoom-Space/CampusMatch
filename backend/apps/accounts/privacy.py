from django.db.models import Q


def can_view_last_seen(
    viewer,
    target_user,
    *,
    matched_user_ids: set[str] | None = None,
) -> bool:
    if not target_user:
        return False

    viewer_is_authenticated = bool(
        viewer and getattr(viewer, "is_authenticated", False)
    )
    if viewer_is_authenticated and str(viewer.id) == str(target_user.id):
        return True

    if viewer_is_authenticated:
        viewer_visibility = getattr(viewer, "last_seen_visibility", "everyone")
        if viewer_visibility == getattr(viewer, "LAST_SEEN_NOBODY", "nobody"):
            return False

    visibility = getattr(target_user, "last_seen_visibility", "everyone")
    if visibility == getattr(target_user, "LAST_SEEN_EVERYONE", "everyone"):
        return True

    if visibility == getattr(target_user, "LAST_SEEN_NOBODY", "nobody"):
        return False

    if not viewer_is_authenticated:
        return False

    if matched_user_ids is not None:
        return str(target_user.id) in matched_user_ids

    from matches.models import Match

    return Match.objects.filter(
        Q(user1=viewer, user2=target_user) | Q(user1=target_user, user2=viewer),
        is_active=True,
    ).exists()


def get_matched_user_ids(viewer) -> set[str]:
    if not viewer or not getattr(viewer, "is_authenticated", False):
        return set()

    from matches.models import Match

    matched_user_ids: set[str] = set()
    for user1_id, user2_id in Match.objects.filter(
        Q(user1=viewer) | Q(user2=viewer),
        is_active=True,
    ).values_list("user1_id", "user2_id"):
        other_id = user2_id if str(user1_id) == str(viewer.id) else user1_id
        matched_user_ids.add(str(other_id))

    return matched_user_ids
