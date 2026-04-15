from datetime import timedelta, date

from django.core.management.base import BaseCommand
from django.utils import timezone
from django.db import transaction
from django.db.models import Q

from campuses.models import Campus
from accounts.models import User
from weekly.models import WeeklyDrop, WeeklyDropPick
from profiles.models import Profile
from matches.models import Match
from discovery.models import Pass


def calculate_age(dob):
    if not dob:
        return None

    today = date.today()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


def score_candidate(user_profile, candidate_profile):
    score = 0

    # 1. User's preference matches candidate gender
    if user_profile.looking_for_gender in ("", None, candidate_profile.gender):
        score += 40

    # 2. Candidate's preference matches user gender
    if (
        candidate_profile.looking_for_gender
        and user_profile.gender
        and candidate_profile.looking_for_gender == user_profile.gender
    ):
        score += 20

    # 3. Recent activity
    if candidate_profile.last_active_at:
        score += 20

    # 4. Same major
    if (
        user_profile.major
        and candidate_profile.major
        and user_profile.major.strip().lower() == candidate_profile.major.strip().lower()
    ):
        score += 10

    # 5. Same year of study
    if (
        user_profile.year_of_study
        and candidate_profile.year_of_study
        and user_profile.year_of_study == candidate_profile.year_of_study
    ):
        score += 5

    # 6. Age similarity
    user_age = calculate_age(user_profile.date_of_birth)
    candidate_age = calculate_age(candidate_profile.date_of_birth)

    if user_age is not None and candidate_age is not None:
        diff = abs(user_age - candidate_age)
        score += max(0, 10 - diff)

    return score


def get_matched_user_ids(user):
    """
    Return a set of user IDs already matched with this user.
    """
    match_pairs = Match.objects.filter(
        Q(user1=user) | Q(user2=user),
        is_active=True
    ).values_list("user1_id", "user2_id")

    matched_ids = set()
    for user1_id, user2_id in match_pairs:
        matched_ids.add(user1_id)
        matched_ids.add(user2_id)

    matched_ids.discard(user.id)
    return matched_ids


def get_passed_user_ids(user):
    """
    Return a set of user IDs this user has already passed.
    """
    return set(
        Pass.objects.filter(from_user=user).values_list("to_user_id", flat=True)
    )


def get_recently_picked_user_ids(user, weeks=4):
    """
    Avoid showing the same candidates too frequently.
    """
    since = timezone.now() - timedelta(weeks=weeks)

    return set(
        WeeklyDropPick.objects.filter(
            user=user,
            drop__starts_at__gte=since
        ).values_list("picked_user_id", flat=True)
    )


class Command(BaseCommand):
    help = "Generate weekly match drop for each campus (3 smart picks per verified user)."

    def handle(self, *args, **options):
        now = timezone.now()
        starts_at = now
        ends_at = now + timedelta(hours=24)

        campuses = Campus.objects.filter(is_active=True)
        created_drops = 0
        created_picks = 0

        for campus in campuses:
            existing = WeeklyDrop.objects.filter(
                campus=campus,
                starts_at__lte=now,
                ends_at__gte=now
            ).exists()

            if existing:
                self.stdout.write(
                    self.style.WARNING(
                        f"Drop already active for {campus.short_code}, skipping."
                    )
                )
                continue

            with transaction.atomic():
                drop = WeeklyDrop.objects.create(
                    campus=campus,
                    starts_at=starts_at,
                    ends_at=ends_at
                )
                created_drops += 1

                users = User.objects.filter(
                    campus=campus,
                    is_verified=True,
                    is_active=True,
                ).select_related("profile")

                for user in users:
                    # Skip users with no profile
                    if not hasattr(user, "profile"):
                        continue

                    user_profile = user.profile

                    matched_ids = get_matched_user_ids(user)
                    passed_ids = get_passed_user_ids(user)
                    recent_pick_ids = get_recently_picked_user_ids(user, weeks=4)

                    candidate_profiles = (
                        Profile.objects.filter(
                            user__campus=campus,
                            user__is_verified=True,
                            user__is_active=True,
                            user__is_incognito=False
                        )
                        .exclude(user=user)
                        .exclude(user__id__in=matched_ids)
                        .exclude(user__id__in=passed_ids)
                        .exclude(user__id__in=recent_pick_ids)
                        .select_related("user")
                    )

                    scored_candidates = []

                    for candidate_profile in candidate_profiles:
                        candidate_user = candidate_profile.user
                        score = score_candidate(user_profile, candidate_profile)
                        scored_candidates.append((score, candidate_user))

                    scored_candidates.sort(key=lambda x: x[0], reverse=True)
                    top_candidates = [candidate for _, candidate in scored_candidates[:3]]

                    for idx, picked_user in enumerate(top_candidates, start=1):
                        WeeklyDropPick.objects.create(
                            drop=drop,
                            user=user,
                            picked_user=picked_user,
                            rank=idx
                        )
                        created_picks += 1

                self.stdout.write(
                    self.style.SUCCESS(f"Created weekly drop for {campus.short_code}")
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"Done ✅ Drops: {created_drops}, Picks: {created_picks}"
            )
        )