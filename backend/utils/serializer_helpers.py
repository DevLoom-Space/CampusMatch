from typing import Any, Optional


def annotated_count(
    obj: Any, annotated_field: str, related_name: Optional[str] = None
) -> int:
    """Return annotated count if present, otherwise fall back to related manager count.

    - `annotated_field`: attribute name added via queryset annotation (e.g. 'likes_count')
    - `related_name`: related manager name to call .count() on when annotation missing
    """
    val = getattr(obj, annotated_field, None)
    if val is not None:
        try:
            return int(val)
        except Exception:
            return 0

    if related_name:
        rel = getattr(obj, related_name, None)
        if rel is None:
            return 0
        try:
            return rel.count()
        except Exception:
            return 0

    return 0


def annotated_bool(obj: Any, annotated_field: str, default: bool = False) -> bool:
    val = getattr(obj, annotated_field, None)
    if val is not None:
        return bool(val)
    return default


def is_related_for_user(
    obj: Any,
    serializer_context: dict,
    relation_name: str,
    cache_key: Optional[str] = None,
    user_attr: str = "user",
) -> bool:
    """Check membership (e.g. is_liked) efficiently:
    - Prefer annotated boolean on object
    - Then check serializer context cache (set by view)
    - Fallback to DB query
    """
    annotated = getattr(obj, relation_name, None)
    if isinstance(annotated, bool):
        return annotated

    if cache_key and serializer_context is not None:
        cache = serializer_context.get(cache_key)
        if cache is not None:
            # cache expected to be a set of ids (strings)
            obj_id = str(getattr(obj, "id", getattr(obj, "pk", "")))
            return obj_id in cache

    request = serializer_context.get("request") if serializer_context else None
    user = getattr(request, user_attr, None)
    if not user or not getattr(user, "is_authenticated", False):
        return False

    # fallback: attempt to query related manager existence
    rel = getattr(obj, relation_name, None)
    if rel is None:
        return False
    try:
        return rel.filter(user=user).exists()
    except Exception:
        return False
