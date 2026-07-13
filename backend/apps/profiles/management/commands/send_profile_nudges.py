from django.core.management.base import BaseCommand
from django.utils import timezone
from ...models import ProfileNudge
from ...models import Profile
from accounts import services as account_services
from services.notification_service import send_notification


class Command(BaseCommand):
    help = "Send scheduled profile nudges (email + push + in-app)"

    def handle(self, *args, **options):
        now = timezone.now()
        pending = ProfileNudge.objects.filter(is_sent=False, send_at__lte=now)[:200]
        count = 0
        for nudge in pending:
            try:
                profile = nudge.profile
                user = profile.user
                # Send unified notification (in-app + push + email)
                message = "Complete your profile to get 2x more matches! 🚀 Add your hobbies and interests now to see who shares your vibe."
                send_notification(
                    recipient=user,
                    notification_type="profile_nudge",
                    context={"message": message},
                    delivery_channels=["in_app", "push", "email"],
                )
                nudge.is_sent = True
                nudge.save(update_fields=["is_sent"])
                count += 1
            except Exception as exc:
                self.stderr.write(f"Failed sending nudge id={nudge.id} error={exc}")

        self.stdout.write(f"Processed {count} profile nudges.")
