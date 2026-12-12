from __future__ import annotations

import hashlib
import os
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import unquote, urlparse

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from accounts.demo_portraits import (
    PortraitSourceError,
    download_synthetic_portraits,
)
from accounts.serializers import generate_ref_code
from accounts.usernames import generate_unique_username
from campuses.models import Campus
from discovery.models import Like
from payments.models import SubscriptionPlan
from profiles.models import Photo, Profile
from referrals.models import ReferralCode


User = get_user_model()
DEMO_COUNT = 100
DEMO_BATCH = "production_demo_profiles_v1"
DEMO_EMAIL_DOMAIN = "demo.campusmatch.test"
DEMO_STORAGE_PREFIX = f"demo_profiles/{DEMO_BATCH}/"
PREMIUM_TEST_EMAIL = "6452.2024@students.ku.ac.ke"
PREMIUM_PLAN_CODE = "30d"

FIRST_NAMES = [
    "Amara", "Amani", "Asha", "Baraka", "Chebet", "Dara", "Eli", "Imani",
    "Jabari", "Kamau", "Kendi", "Kito", "Lela", "Malaika", "Mosi", "Nia",
    "Nuru", "Ochieng", "Safi", "Taji", "Talia", "Zuri",
]
LAST_NAMES = [
    "Achieng", "Adhiambo", "Barasa", "Gathoni", "Kariuki", "Kiptoo",
    "Maina", "Mumo", "Mutiso", "Mwangi", "Naliaka", "Njeri", "Omondi",
    "Otieno", "Wambui", "Wekesa", "Wanjiru", "Were", "Muthoni", "Kibet",
]
MAJORS = [
    "Architecture", "Business Analytics", "Computer Science", "Economics",
    "Education", "Environmental Science", "Finance", "Journalism", "Law",
    "Medicine", "Nursing", "Psychology", "Software Engineering", "Statistics",
]
YEARS = ["Year 1", "Year 2", "Year 3", "Year 4", "Masters"]
BIO_SNIPPETS = [
    "Usually looking for a new coffee spot after lectures.",
    "A good playlist and a long walk can fix most days.",
    "Into thoughtful conversations and low-key weekend plans.",
    "Balancing campus deadlines with football and good food.",
    "Always saving places to try and songs to share.",
    "Bookshops, live music, and the occasional spontaneous trip.",
    "Here for kind people, good humour, and an easygoing connection.",
    "Trying new recipes and finding quiet corners to study.",
]
INTERESTS = [
    ("live music, design, coffee", "photography, playlists, city walks"),
    ("football, startups, food", "five-a-side, podcasts, cooking"),
    ("books, cinema, travel", "journaling, museum visits, hiking"),
    ("wellness, business, music", "running, brunch, volunteering"),
    ("technology, fashion, art", "side projects, concerts, sketching"),
    ("finance, nature, films", "board games, weekend walks, baking"),
    ("law, debate, culture", "spoken word, campus events, reading"),
    ("health, education, food", "yoga, playlists, trying new cafes"),
]


def _profile_values(index: int, now):
    first_name = FIRST_NAMES[index % len(FIRST_NAMES)]
    last_name = LAST_NAMES[(index * 7 + index // len(FIRST_NAMES)) % len(LAST_NAMES)]
    gender = "female" if index % 2 else "male"
    looking_for_gender = "male" if gender == "female" else "female"
    interests, hobbies = INTERESTS[index % len(INTERESTS)]
    age = 19 + (index % 9)
    birth_date = date(
        now.date().year - age,
        1 + ((index * 5) % 12),
        1 + ((index * 7) % 27),
    )
    return {
        "full_name": f"{first_name} {last_name}",
        "bio": f"Fictional demo profile. {BIO_SNIPPETS[index % len(BIO_SNIPPETS)]}",
        "gender": gender,
        "looking_for_gender": looking_for_gender,
        "major": MAJORS[index % len(MAJORS)],
        "year_of_study": YEARS[index % len(YEARS)],
        "date_of_birth": birth_date,
        "interests": interests,
        "hobbies": hobbies,
        "height_cm": 155 + ((index * 11) % 38),
        "last_active_at": now - timedelta(minutes=1 + (index * 17) % 180),
        "is_complete": True,
    }


def _media_name_from_url(value: str) -> str | None:
    parsed = urlparse((value or "").strip())
    media_prefix = (settings.MEDIA_URL or "/media/").strip("/")
    path = unquote(parsed.path).lstrip("/")
    if media_prefix and path.startswith(f"{media_prefix}/"):
        name = path[len(media_prefix) + 1 :]
    elif media_prefix and path.startswith(media_prefix):
        name = path[len(media_prefix) :].lstrip("/")
    else:
        return None
    if name.startswith(DEMO_STORAGE_PREFIX):
        return name
    return None


def _is_persistent_railway_media() -> bool:
    if not os.getenv("RAILWAY_ENVIRONMENT"):
        return True
    if not os.getenv("MEDIA_ROOT"):
        return False

    media_root = Path(settings.MEDIA_ROOT).resolve()
    filesystem_root = Path(media_root.anchor)
    return any(
        path != filesystem_root and os.path.ismount(path)
        for path in (media_root, *media_root.parents)
    )


class Command(BaseCommand):
    help = "Seed 100 fictional demo profiles and grant the premium test entitlement."

    def add_arguments(self, parser):
        actions = parser.add_mutually_exclusive_group()
        actions.add_argument(
            "--remove-demo-data",
            action="store_true",
            help="Remove only this command's marked demo users and unreferenced media.",
        )
        actions.add_argument(
            "--premium-only",
            action="store_true",
            help="Grant the existing 30-day premium plan without seeding profiles.",
        )
        actions.add_argument(
            "--revoke-premium",
            action="store_true",
            help="Revoke only the premium entitlement from the test account.",
        )
        parser.add_argument(
            "--prepare-matching",
            action="store_true",
            help="Add demo-origin likes to the premium test account for swipe-to-match testing.",
        )

    def handle(self, *args, **options):
        if args:
            raise CommandError("This command does not accept positional arguments.")

        if options["prepare_matching"] and (
            options["remove_demo_data"]
            or options["premium_only"]
            or options["revoke_premium"]
        ):
            raise CommandError("--prepare-matching is only valid during a full seed.")

        if options["remove_demo_data"]:
            self._remove_demo_data()
            return
        if options["revoke_premium"]:
            self._revoke_premium()
            return
        if options["premium_only"]:
            with transaction.atomic():
                self._grant_premium()
            return

        if not _is_persistent_railway_media():
            raise CommandError(
                "Railway demo seeding requires a mounted persistent media volume. "
                "Mount a Railway volume, set MEDIA_ROOT to its mount path, then retry."
            )

        plan = self._get_premium_plan()
        campuses = list(Campus.objects.filter(is_active=True).order_by("short_code"))
        if not campuses:
            raise CommandError(
                "No active campus exists. Seed or activate campuses before demo seeding."
            )

        self._preflight_target_accounts()
        portraits = self._download_portraits()
        photo_urls = self._store_portraits(portraits)
        now = timezone.now()
        with transaction.atomic():
            demo_users = self._seed_profiles(campuses, photo_urls, plan, now)
            premium_user = self._grant_premium(plan=plan)
            if options["prepare_matching"]:
                like_count = self._prepare_matching(premium_user, demo_users)
            else:
                like_count = 0

        self.stdout.write(
            self.style.SUCCESS(
                f"Demo profiles ready: {len(demo_users)} "
                f"(batch={DEMO_BATCH}, all marked fictional)."
            )
        )
        self.stdout.write(
            f"Premium test account: {PREMIUM_TEST_EMAIL}; "
            f"active through {premium_user.subscription_ends_at.isoformat()} "
            f"using {plan.code} ({plan.duration_days} days)."
        )
        if options["prepare_matching"]:
            self.stdout.write(
                f"Incoming demo likes prepared for swipe-to-match testing: {like_count}."
            )

    def _get_premium_plan(self):
        plan = SubscriptionPlan.objects.filter(
            code=PREMIUM_PLAN_CODE,
            is_active=True,
        ).first()
        if not plan:
            raise CommandError(
                f"Active subscription plan '{PREMIUM_PLAN_CODE}' is missing. "
                "Run migrations before seeding; the command will not create a plan."
            )
        return plan

    def _download_portraits(self):
        try:
            return download_synthetic_portraits({"male": 50, "female": 50})
        except PortraitSourceError as exc:
            raise CommandError(
                f"{exc} No accounts have been changed. "
                "Check network access and retry."
            ) from exc

    def _preflight_target_accounts(self):
        for index in range(DEMO_COUNT):
            email = f"demo.{index + 1:03d}@{DEMO_EMAIL_DOMAIN}"
            user = User.objects.filter(email__iexact=email).first()
            if user and (
                not user.is_demo_seed or user.demo_seed_batch != DEMO_BATCH
            ):
                raise CommandError(
                    f"Refusing to modify unmarked account at demo address {email}."
                )

        user = User.objects.filter(email__iexact=PREMIUM_TEST_EMAIL).first()
        if user and user.is_demo_seed:
            raise CommandError(
                "The premium test email belongs to a marked demo profile; "
                "refusing to change that account."
            )
        if user and not user.is_active:
            raise CommandError(
                f"The premium test account {PREMIUM_TEST_EMAIL} is inactive; "
                "reactivate it through the normal account workflow before granting access."
            )

    def _store_portraits(self, portraits):
        if set(portraits) != {"male", "female"}:
            raise CommandError("Portrait source returned unexpected gender groups.")
        if any(len(portraits[gender]) != 50 for gender in ("male", "female")):
            raise CommandError("Portrait source must return 50 images per gender.")

        ordered = []
        for index in range(DEMO_COUNT):
            gender = "female" if index % 2 else "male"
            ordered.append(portraits[gender][index // 2])
            if ordered[-1].gender != gender:
                raise CommandError(
                    f"Portrait source returned the wrong gender for demo profile {index + 1}."
                )
        hashes = [portrait.sha256 for portrait in ordered]
        if len(ordered) != DEMO_COUNT or len(set(hashes)) != DEMO_COUNT:
            raise CommandError(
                "Portrait source did not return 100 unique profile photographs."
            )

        urls = []
        for portrait in ordered:
            digest = hashlib.sha256(portrait.content).hexdigest()
            if digest != portrait.sha256:
                raise CommandError(
                    f"Portrait checksum validation failed for {portrait.source_name}."
                )
            storage_name = f"{DEMO_STORAGE_PREFIX}{digest}.jpg"
            if default_storage.exists(storage_name):
                with default_storage.open(storage_name, "rb") as image_file:
                    stored_digest = hashlib.sha256(image_file.read()).hexdigest()
                if stored_digest != digest:
                    raise CommandError(
                        f"Stored demo portrait checksum mismatch: {storage_name}"
                    )
            else:
                default_storage.save(
                    storage_name,
                    ContentFile(portrait.content, name=f"{digest}.jpg"),
                )
            urls.append(default_storage.url(storage_name))
        return urls

    def _seed_profiles(self, campuses, photo_urls, plan, now):
        seeded_users = []
        premium_until = now + timedelta(days=plan.duration_days)

        for index in range(DEMO_COUNT):
            email = f"demo.{index + 1:03d}@{DEMO_EMAIL_DOMAIN}"
            username = f"demo.student.{index + 1:03d}"
            user = User.objects.filter(email__iexact=email).first()
            if user and (
                not user.is_demo_seed or user.demo_seed_batch != DEMO_BATCH
            ):
                raise CommandError(
                    f"Refusing to modify unmarked account at demo address {email}."
                )

            if user is None:
                user = User.objects.create_user(
                    email=email,
                    username=generate_unique_username(
                        User,
                        desired_username=username,
                    ),
                    password=None,
                    campus=campuses[index % len(campuses)],
                    is_demo_seed=True,
                    demo_seed_batch=DEMO_BATCH,
                )
            else:
                user.username = generate_unique_username(
                    User,
                    desired_username=username,
                    exclude_user_id=user.id,
                )
                user.campus = campuses[index % len(campuses)]
                user.is_demo_seed = True
                user.demo_seed_batch = DEMO_BATCH
                user.is_active = True
                user.is_incognito = False

            user.is_email_verified = False
            user.is_verified = False
            user.is_campus_user = False
            user.campus_email = None
            user.verification_type = None
            user.verification_status = "pending"

            if index % 10 == 0:
                user.is_premium = True
                if not user.subscription_ends_at or user.subscription_ends_at <= now:
                    user.subscription_ends_at = premium_until
            else:
                user.is_premium = False
                user.subscription_ends_at = None

            user.save()
            profile_values = _profile_values(index, now)
            profile, _ = Profile.objects.update_or_create(
                user=user,
                defaults=profile_values,
            )
            Photo.objects.filter(profile=profile, is_primary=True).update(
                is_primary=False
            )
            photo, _ = Photo.objects.get_or_create(
                profile=profile,
                image_url=photo_urls[index],
                defaults={"is_primary": True},
            )
            if not photo.is_primary:
                photo.is_primary = True
                photo.save(update_fields=["is_primary"])
            profile.avatar_image_url = photo_urls[index]
            profile.save(update_fields=["avatar_image_url"])
            seeded_users.append(user)

        return seeded_users

    def _create_premium_test_user(self):
        user = User.objects.filter(email__iexact=PREMIUM_TEST_EMAIL).first()
        if user:
            if user.is_demo_seed:
                raise CommandError(
                    "The premium test email belongs to a marked demo profile; "
                    "refusing to change that account."
                )
            return user

        user = User.objects.create_user(
            email=PREMIUM_TEST_EMAIL,
            password=None,
        )
        Profile.objects.get_or_create(user=user)
        for _ in range(10):
            code = generate_ref_code()
            if not ReferralCode.objects.filter(code=code).exists():
                ReferralCode.objects.create(user=user, code=code)
                break
        else:
            raise CommandError("Could not allocate a referral code for the new account.")
        return user

    def _grant_premium(self, plan=None):
        plan = plan or self._get_premium_plan()
        user = self._create_premium_test_user()
        if not user.is_active:
            raise CommandError(
                f"The premium test account {PREMIUM_TEST_EMAIL} is inactive; "
                "reactivate it through the normal account workflow before granting access."
            )

        now = timezone.now()
        current_expiry = user.subscription_ends_at
        if not user.is_premium or not current_expiry or current_expiry <= now:
            user.is_premium = True
            user.subscription_ends_at = now + timedelta(days=plan.duration_days)
            user.save(update_fields=["is_premium", "subscription_ends_at"])
        return user

    def _prepare_matching(self, viewer, demo_users):
        profile = Profile.objects.filter(user=viewer).first()
        candidates = Profile.objects.filter(user__in=demo_users)
        if profile and profile.looking_for_gender:
            candidates = candidates.filter(gender=profile.looking_for_gender)
        if profile and profile.gender:
            candidates = candidates.filter(looking_for_gender=profile.gender)

        existing_targets = set(
            Like.objects.filter(from_user=viewer).values_list("to_user_id", flat=True)
        )
        candidate_users = [
            item.user
            for item in candidates.select_related("user").order_by("user__email")
            if item.user_id not in existing_targets
        ][:8]
        created_at = timezone.now()
        likes = [
            Like(from_user=demo_user, to_user=viewer, created_at=created_at)
            for demo_user in candidate_users
            if not Like.objects.filter(from_user=demo_user, to_user=viewer).exists()
        ]
        Like.objects.bulk_create(likes, ignore_conflicts=True)
        return len(likes)

    def _remove_demo_data(self):
        users = list(
            User.objects.filter(
                is_demo_seed=True,
                demo_seed_batch=DEMO_BATCH,
                email__endswith=f"@{DEMO_EMAIL_DOMAIN}",
            )
        )
        if not users:
            self.stdout.write("No demo accounts from this command were found.")
            return

        user_ids = [user.id for user in users]
        urls = set(
            Photo.objects.filter(profile__user_id__in=user_ids).values_list(
                "image_url", flat=True
            )
        )
        urls.update(
            Profile.objects.filter(user_id__in=user_ids)
            .exclude(avatar_image_url="")
            .values_list("avatar_image_url", flat=True)
        )
        storage_names = {
            name for name in (_media_name_from_url(url) for url in urls) if name
        }

        with transaction.atomic():
            deleted_rows, _ = User.objects.filter(id__in=user_ids).delete()

        removed_files = 0
        for storage_name in storage_names:
            if (
                Photo.objects.filter(image_url__endswith=storage_name).exists()
                or Profile.objects.filter(
                    avatar_image_url__endswith=storage_name
                ).exists()
            ):
                continue
            if default_storage.exists(storage_name):
                default_storage.delete(storage_name)
                removed_files += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Removed {len(user_ids)} demo users ({deleted_rows} database rows) "
                f"and {removed_files} unreferenced demo image files. "
                "The premium test account was not removed."
            )
        )

    def _revoke_premium(self):
        user = User.objects.filter(email__iexact=PREMIUM_TEST_EMAIL).first()
        if not user:
            self.stdout.write(
                f"No account exists for {PREMIUM_TEST_EMAIL}; nothing to revoke."
            )
            return
        user.is_premium = False
        user.subscription_ends_at = None
        user.save(update_fields=["is_premium", "subscription_ends_at"])
        self.stdout.write(
            self.style.SUCCESS(
                f"Revoked premium access for {PREMIUM_TEST_EMAIL}."
            )
        )
