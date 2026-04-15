from django.core.management.base import BaseCommand

from campuses.models import Campus

# Seed list compiled from KENET membership pages for public/private universities
# and university colleges (Kenya).
KENET_CAMPUSES = [
    # Public universities
    ("Alupe University", "AUC", ["auc.ac.ke"]),
    ("Chuka University", "CHUKA", ["chuka.ac.ke"]),
    ("Dedan Kimathi University of Technology", "DKUT", ["dkut.ac.ke"]),
    ("Egerton University", "EGERTON", ["egerton.ac.ke"]),
    ("Garissa University", "GARISSA", ["garissauniversity.ac.ke"]),
    (
        "Jaramogi Oginga Odinga University of Science and Technology",
        "JOOUST",
        ["jooust.ac.ke"],
    ),
    (
        "Jomo Kenyatta University of Agriculture and Technology",
        "JKUAT",
        ["jkuat.ac.ke"],
    ),
    ("Kaimosi Friends University", "KAFU", ["kafu.ac.ke"]),
    ("Karatina University", "KARATINA", ["karatinauniversity.ac.ke"]),
    ("Kenyatta University", "KU", ["ku.ac.ke"]),
    ("Kibabii University", "KIBU", ["kibu.ac.ke"]),
    ("Kirinyaga University", "KYU", ["kyu.ac.ke"]),
    ("Kisii University", "KISII", ["kisiiuniversity.ac.ke"]),
    ("Laikipia University", "LAIKIPIA", ["laikipia.ac.ke"]),
    ("Machakos University", "MKSU", ["mksu.ac.ke"]),
    ("Maasai Mara University", "MMARAU", ["mmarau.ac.ke"]),
    ("Maseno University", "MASENO", ["maseno.ac.ke"]),
    ("Masinde Muliro University of Science and Technology", "MMUST", ["mmust.ac.ke"]),
    ("Meru University of Science and Technology", "MUST", ["must.ac.ke"]),
    ("Moi University", "MOI", ["mu.ac.ke"]),
    ("Multimedia University of Kenya", "MMU", ["mmu.ac.ke"]),
    ("Murang'a University of Technology", "MUT", ["mut.ac.ke"]),
    ("Pwani University", "PU", ["pu.ac.ke"]),
    ("Rongo University", "RONGO", ["rongovarsity.ac.ke"]),
    ("South Eastern Kenya University", "SEKU", ["seku.ac.ke"]),
    ("Taita Taveta University", "TTU", ["ttu.ac.ke"]),
    ("Technical University of Mombasa", "TUM", ["tum.ac.ke"]),
    ("Technical University of Kenya", "TUK", ["tukenya.ac.ke"]),
    ("The Co-operative University of Kenya", "CUK", ["cuk.ac.ke"]),
    ("Tharaka University", "THARAKA", ["tharaka.ac.ke"]),
    ("University of Eldoret", "UOELD", ["uoeld.ac.ke"]),
    ("University of Embu", "UOEMBU", ["embuni.ac.ke"]),
    ("University of Kabianga", "KABIANGA", ["kabianga.ac.ke"]),
    ("University of Nairobi", "UON", ["uonbi.ac.ke"]),
    ("National Defence University", "NDU", ["ndu.ac.ke"]),
    # Private universities
    ("Adventist University of Africa", "AUA", ["aua.ac.ke"]),
    ("Africa International University", "AIU", ["aiu.ac.ke"]),
    ("Africa Nazarene University", "ANU", ["anu.ac.ke"]),
    ("Aga Khan University", "AKU", ["aku.edu"]),
    ("AMREF International University", "AMIU", ["amref.ac.ke"]),
    ("Catholic University of Eastern Africa", "CUEA", ["cuea.edu"]),
    ("Daystar University", "DAYSTAR", ["daystar.ac.ke"]),
    ("East African University", "TEAU", ["teau.ac.ke"]),
    ("GRETSA University", "GRETSA", ["gretsauniversity.ac.ke"]),
    ("International Leadership University", "ILU", ["kenya.ilu.edu", "ilu.edu"]),
    ("Kabarak University", "KABARAK", ["kabarak.ac.ke"]),
    ("KCA University", "KCA", ["kca.ac.ke"]),
    ("Kenya Methodist University", "KEMU", ["kemu.ac.ke"]),
    ("Kenya Highlands University", "KHU", ["khu.ac.ke"]),
    ("Lukenya University", "LUKENYA", ["lukenyauniversity.ac.ke"]),
    ("Mount Kenya University", "MKU", ["mku.ac.ke"]),
    ("Pan Africa Christian University", "PAC", ["pacuniversity.ac.ke"]),
    ("Pioneer International University", "PIU", ["piu.ac.ke"]),
    ("RAF International University", "RIU", ["riu.ac.ke"]),
    ("Riara University", "RIARA", ["riarauniversity.ac.ke"]),
    ("Scott Christian University", "SCOTT", ["scott.ac.ke"]),
    ("St Paul's University", "SPU", ["spu.ac.ke"]),
    ("Strathmore University", "STRATH", ["strathmore.edu"]),
    ("The Presbyterian University of East Africa", "PUEA", ["puea.ac.ke"]),
    ("Umma University", "UMMA", ["umma.ac.ke"]),
    ("United States International University - Africa", "USIU", ["usiu.ac.ke"]),
    ("University of Eastern Africa, Baraton", "UEAB", ["ueab.ac.ke"]),
    ("Zetech University", "ZETECH", ["zetech.ac.ke"]),
    # University colleges
    ("Bomet University College", "BUC", ["buc.ac.ke"]),
    ("Turkana University College", "TUC", ["tuc.ac.ke"]),
    ("Hekima University College", "HEKIMA", ["hekima.ac.ke"]),
    ("Tangaza University College", "TANGAZA", ["tangaza.ac.ke"]),
    ("Uzima University College", "UZIMA", ["uzimauniversity.ac.ke"]),
]


class Command(BaseCommand):
    help = "Seed or update campuses using KENET membership institutions and domains"

    def handle(self, *args, **options):
        created = 0
        updated = 0

        for name, short_code, domains in KENET_CAMPUSES:
            campus, was_created = Campus.objects.get_or_create(
                short_code=short_code,
                defaults={
                    "name": name,
                    "domains": domains,
                    "is_active": True,
                },
            )

            if was_created:
                created += 1
                continue

            changed = False
            if campus.name != name:
                campus.name = name
                changed = True

            merged_domains = sorted(set((campus.domains or []) + domains))
            if sorted(campus.domains or []) != merged_domains:
                campus.domains = merged_domains
                changed = True

            if not campus.is_active:
                campus.is_active = True
                changed = True

            if changed:
                campus.save(update_fields=["name", "domains", "is_active"])
                updated += 1

        total_active_verifiable = (
            Campus.objects.filter(is_active=True).exclude(domains=[]).count()
        )
        self.stdout.write(
            self.style.SUCCESS(
                f"KENET campuses seeded. created={created}, updated={updated}"
            )
        )
        self.stdout.write(
            self.style.SUCCESS(
                f"Active verifiable campuses now: {total_active_verifiable}"
            )
        )
