import csv
from pathlib import Path

from django.core.management.base import BaseCommand

from campuses.models import Campus


class Command(BaseCommand):
    help = "Export campuses and domains to CSV for audit/review"

    def add_arguments(self, parser):
        parser.add_argument(
            "--output",
            dest="output",
            default="campuses_export.csv",
            help="Output CSV path relative to backend root (default: campuses_export.csv)",
        )

    def handle(self, *args, **options):
        output_arg = options["output"]
        output_path = Path(output_arg)

        if not output_path.is_absolute():
            output_path = Path.cwd() / output_path

        output_path.parent.mkdir(parents=True, exist_ok=True)

        campuses = Campus.objects.all().order_by("name")

        with output_path.open("w", newline="", encoding="utf-8") as csvfile:
            writer = csv.writer(csvfile)
            writer.writerow(["short_code", "name", "is_active", "domains"])

            for campus in campuses:
                domains = ";".join(campus.domains or [])
                writer.writerow(
                    [campus.short_code, campus.name, campus.is_active, domains]
                )

        self.stdout.write(
            self.style.SUCCESS(f"Exported {campuses.count()} campuses to {output_path}")
        )
