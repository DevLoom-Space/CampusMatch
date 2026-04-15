import re
import unicodedata

from django.db import migrations, models


USERNAME_MIN_LENGTH = 3
USERNAME_MAX_LENGTH = 24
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


def normalize_username_candidate(value):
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


def build_username_base(full_name=None, email=None, phone=None):
    seeds = []
    if full_name:
        seeds.append(full_name)
    if email and "@" in email:
        seeds.append(email.split("@", 1)[0])
    if phone:
        seeds.append(phone)

    for seed in seeds:
        candidate = normalize_username_candidate(seed)
        if len(candidate) >= USERNAME_MIN_LENGTH and candidate not in RESERVED_USERNAMES:
            return candidate[:USERNAME_MAX_LENGTH]

    digits = re.sub(r"\D", "", phone or "")
    if digits:
        fallback = normalize_username_candidate(f"campus.{digits[-6:]}")
        if len(fallback) >= USERNAME_MIN_LENGTH:
            return fallback[:USERNAME_MAX_LENGTH]

    return "campus.user"


def backfill_usernames(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    Profile = apps.get_model("profiles", "Profile")

    profile_name_by_user_id = {
        str(profile.user_id): profile.full_name
        for profile in Profile.objects.exclude(full_name="")
    }

    existing = {
        username.lower()
        for username in User.objects.exclude(username__isnull=True)
        .exclude(username="")
        .values_list("username", flat=True)
    }

    for user in User.objects.all().order_by("created_at", "id"):
        if user.username:
            continue

        base = build_username_base(
            full_name=profile_name_by_user_id.get(str(user.id)),
            email=getattr(user, "email", None),
            phone=getattr(user, "phone", None),
        )
        candidate = base
        if candidate in existing:
            for suffix in range(1, 10000):
                suffix_str = str(suffix)
                candidate = f"{base[: USERNAME_MAX_LENGTH - len(suffix_str)]}{suffix_str}"
                candidate = candidate.rstrip("._")
                if len(candidate) < USERNAME_MIN_LENGTH:
                    continue
                if candidate in RESERVED_USERNAMES:
                    continue
                if candidate not in existing:
                    break

        user.username = candidate
        user.save(update_fields=["username"])
        existing.add(candidate)


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0013_passwordresetcode"),
        ("profiles", "0005_profile_chat_presence_fields"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="username",
            field=models.CharField(
                blank=True,
                max_length=24,
                null=True,
                unique=True,
            ),
        ),
        migrations.RunPython(backfill_usernames, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="user",
            name="username",
            field=models.CharField(max_length=24, unique=True),
        ),
    ]
