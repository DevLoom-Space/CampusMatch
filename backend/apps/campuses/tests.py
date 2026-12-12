from io import StringIO
from unittest.mock import patch

from django.core.management import call_command
from django.test import TestCase

from campuses.management.commands.seed_demo_campuses import (
    DEMO_CAMPUS_SHORT_CODES,
)
from campuses.management.commands.seed_kenet_campuses import KENET_CAMPUSES
from campuses.models import Campus


class SeedDemoCampusesCommandTests(TestCase):
    def setUp(self):
        self.catalogue = {
            short_code: name for name, short_code, _domains in KENET_CAMPUSES
        }

    def run_command(self):
        output = StringIO()
        call_command("seed_demo_campuses", stdout=output)
        return output.getvalue()

    def test_creates_catalogue_campuses_active_with_empty_domains(self):
        output = self.run_command()

        self.assertEqual(Campus.objects.count(), len(DEMO_CAMPUS_SHORT_CODES))
        for short_code in DEMO_CAMPUS_SHORT_CODES:
            campus = Campus.objects.get(short_code=short_code)
            self.assertEqual(campus.name, self.catalogue[short_code])
            self.assertTrue(campus.is_active)
            self.assertEqual(campus.domains, [])
        self.assertIn("created=10", output)

    def test_repeat_execution_is_idempotent_and_preserves_existing_values(self):
        self.run_command()
        campus = Campus.objects.get(short_code="KU")
        campus.domains = ["existing.example"]
        campus.save(update_fields=["domains"])

        output = self.run_command()

        self.assertEqual(Campus.objects.count(), len(DEMO_CAMPUS_SHORT_CODES))
        campus.refresh_from_db()
        self.assertEqual(campus.name, self.catalogue["KU"])
        self.assertEqual(campus.domains, ["existing.example"])
        self.assertTrue(campus.is_active)
        self.assertIn("created=0, unchanged=10", output)

    def test_existing_inactive_campus_is_reported_and_left_unchanged(self):
        existing = Campus.objects.create(
            name=self.catalogue["KU"],
            short_code="KU",
            domains=["existing.example"],
            is_active=False,
        )

        output = self.run_command()

        existing.refresh_from_db()
        self.assertFalse(existing.is_active)
        self.assertEqual(existing.domains, ["existing.example"])
        self.assertIn("KU (Kenyatta University) is inactive", output)
        self.assertIn("inactive=1", output)

    def test_conflicting_short_code_is_reported_and_left_unchanged(self):
        existing = Campus.objects.create(
            name="Unrelated Existing Name",
            short_code="KU",
            domains=["existing.example"],
            is_active=False,
        )

        output = self.run_command()

        existing.refresh_from_db()
        self.assertEqual(existing.name, "Unrelated Existing Name")
        self.assertEqual(existing.domains, ["existing.example"])
        self.assertFalse(existing.is_active)
        self.assertIn("KU has the conflicting name", output)
        self.assertIn("conflicts=1", output)

    def test_existing_name_under_another_code_is_not_duplicated(self):
        existing = Campus.objects.create(
            name=self.catalogue["KU"],
            short_code="KENYATTA",
            domains=["existing.example"],
            is_active=True,
        )

        output = self.run_command()

        existing.refresh_from_db()
        self.assertEqual(Campus.objects.filter(name__iexact=existing.name).count(), 1)
        self.assertEqual(existing.short_code, "KENYATTA")
        self.assertEqual(existing.domains, ["existing.example"])
        self.assertIn("already exists as KENYATTA", output)
        self.assertIn("conflicts=1", output)

    def test_failure_rolls_back_campuses_created_earlier_in_the_command(self):
        original_get_or_create = Campus.objects.get_or_create
        call_count = 0

        def fail_on_second_create(*args, **kwargs):
            nonlocal call_count
            call_count += 1
            if call_count == 2:
                raise RuntimeError("simulated database failure")
            return original_get_or_create(*args, **kwargs)

        with patch.object(
            Campus.objects,
            "get_or_create",
            side_effect=fail_on_second_create,
        ):
            with self.assertRaisesRegex(RuntimeError, "simulated database failure"):
                self.run_command()

        self.assertFalse(Campus.objects.exists())
