import re
import unicodedata

from django.core.exceptions import ValidationError

USERNAME_MIN_LENGTH = 3
USERNAME_MAX_LENGTH = 24
USERNAME_ALLOWED_RE = re.compile(
    rf"^[a-z0-9](?:[a-z0-9._]{{{USERNAME_MIN_LENGTH - 2},{USERNAME_MAX_LENGTH - 2}}}[a-z0-9])?$"
)
RESERVED_USERNAMES = {
    "about",
    "account",
    "accounts",
    "admin",
    "api",
    "app",
    "billing",
    "campus",
    "campusmatch",
    "chat",
    "contact",
    "discover",
    "discovery",
    "explore",
    "faq",
    "feed",
    "help",
    "home",
    "invite",
    "legal",
    "likes",
    "login",
    "logout",
    "matches",
    "me",
    "messages",
    "notifications",
    "premium",
    "privacy",
    "profile",
    "register",
    "settings",
    "signup",
    "stories",
    "support",
    "system",
    "terms",
    "updates",
    "verify",
    "www",
}


def normalize_username_candidate(value: str | None) -> str:
    if value is None:
        return ""

    normalized = unicodedata.normalize("NFKD", str(value))
    ascii_value = normalized.encode("ascii", "ignore").decode("ascii")
    candidate = ascii_value.strip().lower().replace("@", "")
    candidate = re.sub(r"[\s\-]+", ".", candidate)
    candidate = re.sub(r"[^a-z0-9._]", "", candidate)
    candidate = re.sub(r"[._]{2,}", ".", candidate)
    candidate = candidate.strip("._")
    return candidate[:USERNAME_MAX_LENGTH]


def validate_username_value(value: str) -> str:
    username = normalize_username_candidate(value)

    if not username:
        raise ValidationError(
            "Choose a username with letters or numbers."
        )

    if len(username) < USERNAME_MIN_LENGTH:
        raise ValidationError(
            f"Username must be at least {USERNAME_MIN_LENGTH} characters."
        )

    if username in RESERVED_USERNAMES:
        raise ValidationError("That username is reserved.")

    if not USERNAME_ALLOWED_RE.match(username):
        raise ValidationError(
            "Use lowercase letters, numbers, dots, or underscores."
        )

    if ".." in username or "__" in username or "._" in username or "_." in username:
        raise ValidationError(
            "Avoid repeated punctuation in your username."
        )

    return username


def build_username_base(
    *,
    full_name: str | None = None,
    email: str | None = None,
    phone: str | None = None,
) -> str:
    seeds: list[str] = []
    if full_name:
        seeds.append(full_name)
    if email and "@" in email:
        seeds.append(email.split("@", 1)[0])
    if phone:
        seeds.append(phone)

    for seed in seeds:
        candidate = normalize_username_candidate(seed)
        if len(candidate) >= USERNAME_MIN_LENGTH:
            if candidate in RESERVED_USERNAMES:
                break
            return candidate[:USERNAME_MAX_LENGTH]

    digits = re.sub(r"\D", "", phone or "")
    if digits:
        fallback = f"campus.{digits[-6:]}"
        candidate = normalize_username_candidate(fallback)
        if len(candidate) >= USERNAME_MIN_LENGTH:
            return candidate[:USERNAME_MAX_LENGTH]

    return "campus.user"


def username_exists(user_model, username: str, exclude_user_id=None) -> bool:
    queryset = user_model.objects.filter(username__iexact=username)
    if exclude_user_id:
        queryset = queryset.exclude(id=exclude_user_id)
    return queryset.exists()


def generate_unique_username(
    user_model,
    *,
    full_name: str | None = None,
    email: str | None = None,
    phone: str | None = None,
    desired_username: str | None = None,
    exclude_user_id=None,
) -> str:
    seed = desired_username or build_username_base(
        full_name=full_name,
        email=email,
        phone=phone,
    )
    base = validate_username_value(seed)

    if not username_exists(user_model, base, exclude_user_id=exclude_user_id):
        return base

    for suffix in range(1, 10000):
        suffix_str = str(suffix)
        candidate = f"{base[: USERNAME_MAX_LENGTH - len(suffix_str)]}{suffix_str}"
        candidate = candidate.rstrip("._")
        if len(candidate) < USERNAME_MIN_LENGTH:
            continue
        if candidate in RESERVED_USERNAMES:
            continue
        if not username_exists(user_model, candidate, exclude_user_id=exclude_user_id):
            return candidate

    raise ValidationError("Could not generate a unique username right now.")


def suggest_usernames(
    user_model,
    *,
    desired_username: str | None = None,
    full_name: str | None = None,
    email: str | None = None,
    phone: str | None = None,
    exclude_user_id=None,
    limit: int = 3,
) -> list[str]:
    suggestions: list[str] = []
    base = build_username_base(full_name=full_name, email=email, phone=phone)
    preferred = normalize_username_candidate(desired_username) if desired_username else ""
    seeds = [seed for seed in [preferred, base] if seed]

    for seed in seeds:
        for suffix in ["", ".campus", ".match", ""] + [str(i) for i in range(1, 20)]:
            candidate_seed = f"{seed}{suffix}"
            try:
                candidate = generate_unique_username(
                    user_model,
                    desired_username=candidate_seed,
                    exclude_user_id=exclude_user_id,
                )
            except ValidationError:
                continue
            if candidate not in suggestions:
                suggestions.append(candidate)
            if len(suggestions) >= limit:
                return suggestions

    return suggestions[:limit]
