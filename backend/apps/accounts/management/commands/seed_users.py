import random
import uuid
from datetime import timedelta, date

from django.core.management.base import BaseCommand
from django.utils import timezone
from django.contrib.auth import get_user_model

from campuses.models import Campus
from profiles.models import Profile, Photo
from accounts.demo_seeding import DEMO_PASSWORD, LEGACY_DEMO_SEED_BATCH

User = get_user_model()


FIRST_NAMES = [
    "Brian", "Kevin", "Mark", "Daniel", "Alex", "Victor", "Samuel", "John",
    "Grace", "Diana", "Faith", "Joy", "Esther", "Mercy", "Brenda", "Angela",
    "Peter", "James", "Dennis", "Lilian", "Sharon", "Cynthia", "Kelvin",
    "Aisha", "Zawadi", "Ian", "Michelle", "Beryl", "Maureen", "Dennis",
    "Talia", "Moses", "Irene", "Caroline", "Vera", "Nelly", "Ryan", "Steve"
]

MAJORS = [
    "Computer Science",
    "Software Engineering",
    "Business",
    "Economics",
    "Medicine",
    "Law",
    "Architecture",
    "Statistics",
    "Mathematics",
    "Education",
    "Nursing",
    "Finance",
    "Procurement",
    "Journalism",
    "Psychology",
]

YEARS = [
    "Year 1",
    "Year 2",
    "Year 3",
    "Year 4",
    "Masters"
]

BIOS = [
    "Just here to meet genuine people.",
    "Coffee, books, and good vibes.",
    "Soft life with serious ambition.",
    "I like deep conversations and clean energy.",
    "Campus life, big dreams, calm heart.",
    "Looking for someone intentional and fun.",
    "Techie by day, chill soul always.",
    "Music, laughter, and meaningful connection.",
    "Simple person, real intentions.",
    "Exploring CampusMatch and seeing where it goes.",
]


def random_dob():
    start = date(1998, 1, 1)
    end = date(2005, 12, 31)
    delta = end - start
    return start + timedelta(days=random.randint(0, delta.days))


class Command(BaseCommand):
    help = "Legacy demo user seeder for discovery testing. Created users are marked as demo-safe."

    def add_arguments(self, parser):
        parser.add_argument(
            "--count",
            type=int,
            default=150,
            help="Number of demo users to create"
        )

    def handle(self, *args, **kwargs):
        count = kwargs["count"]

        campus = Campus.objects.filter(is_active=True).first()
        if not campus:
            self.stdout.write(self.style.ERROR("No active campus found. Create a campus first."))
            return

        domain = campus.domains[0] if campus.domains else "campus.edu"

        created = 0
        skipped = 0

        for _ in range(count):
            first_name = random.choice(FIRST_NAMES)
            unique_part = uuid.uuid4().hex[:8]
            email = f"{first_name.lower()}.{unique_part}@{domain}"

            if User.objects.filter(email=email).exists():
                skipped += 1
                continue

            gender = random.choice(["male", "female"])
            looking_for_gender = random.choice(["male", "female"])

            user = User.objects.create_user(
                email=email,
                password=DEMO_PASSWORD,
                campus=campus,
                is_verified=True,
                is_active=True,
                is_demo_seed=True,
                demo_seed_batch=LEGACY_DEMO_SEED_BATCH,
            )

            profile = Profile.objects.create(
                user=user,
                full_name=first_name,
                bio=random.choice(BIOS),
                gender=gender,
                looking_for_gender=looking_for_gender,
                major=random.choice(MAJORS),
                year_of_study=random.choice(YEARS),
                date_of_birth=random_dob(),
                last_active_at=timezone.now() - timedelta(minutes=random.randint(1, 1000)),
            )

            Photo.objects.create(
                profile=profile,
                image_url=f"https://i.pravatar.cc/500?img={random.randint(1, 70)}",
                is_primary=True,
            )

            created += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Created {created} demo users. Skipped {skipped} duplicates."
            )
        )
