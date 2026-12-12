from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from campuses.management.commands.seed_kenet_campuses import KENET_CAMPUSES
from campuses.models import Campus


DEMO_CAMPUS_SHORT_CODES = (
    "KU",
    "UON",
    "JKUAT",
    "MOI",
    "EGERTON",
    "MASENO",
    "TUK",
    "STRATH",
    "MKU",
    "PU",
)


class Command(BaseCommand):
    help = "Create missing demo campuses without changing existing campus records"

    def handle(self, *args, **options):
        catalogue = {
            short_code: name for name, short_code, _domains in KENET_CAMPUSES
        }
        missing_codes = [
            short_code
            for short_code in DEMO_CAMPUS_SHORT_CODES
            if short_code not in catalogue
        ]
        if missing_codes:
            raise CommandError(
                "Demo campus short codes are missing from the KENET catalogue: "
                + ", ".join(missing_codes)
            )

        created = 0
        unchanged = 0
        inactive = []
        conflicts = []

        with transaction.atomic():
            for short_code in DEMO_CAMPUS_SHORT_CODES:
                name = catalogue[short_code]
                other_name_record = (
                    Campus.objects.filter(name__iexact=name)
                    .exclude(short_code=short_code)
                    .first()
                )
                if other_name_record is not None:
                    conflicts.append(
                        f"{short_code} ({name}) already exists as "
                        f"{other_name_record.short_code}; skipped."
                    )
                    continue

                campus, was_created = Campus.objects.get_or_create(
                    short_code=short_code,
                    defaults={
                        "name": name,
                        "domains": [],
                        "is_active": True,
                    },
                )
                if was_created:
                    created += 1
                elif campus.name != name:
                    conflicts.append(
                        f"{short_code} has the conflicting name "
                        f"{campus.name!r}; expected {name!r}. Left unchanged."
                    )
                elif not campus.is_active:
                    inactive.append(
                        f"{short_code} ({campus.name}) is inactive; left unchanged."
                    )
                else:
                    unchanged += 1

        for message in inactive:
            self.stdout.write(self.style.WARNING(message))
        for message in conflicts:
            self.stdout.write(self.style.WARNING(message))

        summary = (
            "Demo campus seed complete: "
            f"created={created}, unchanged={unchanged}, "
            f"inactive={len(inactive)}, conflicts={len(conflicts)}."
        )
        if inactive or conflicts:
            self.stdout.write(self.style.WARNING(summary))
        else:
            self.stdout.write(self.style.SUCCESS(summary))
