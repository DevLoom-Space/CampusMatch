import json
from django.core.management.base import BaseCommand
from chat.models import Message
from chat.serializers import MessageSerializer


class Command(BaseCommand):
    help = "Test MessageSerializer UUID serialization fix"

    def handle(self, *args, **options):
        message = Message.objects.first()

        if not message:
            self.stdout.write(
                self.style.WARNING(
                    "No messages in database - cannot test serialization"
                )
            )
            return

        serializer = MessageSerializer(message, context={"request": None})
        serialized_data = serializer.data

        try:
            json_str = json.dumps(serialized_data)
            self.stdout.write(
                self.style.SUCCESS("✅ MessageSerializer data is JSON serializable")
            )
            self.stdout.write(f"   match field value: {serialized_data.get('match')}")
            self.stdout.write(
                f"   match field type: {type(serialized_data.get('match')).__name__}"
            )

            if isinstance(serialized_data.get("match"), str):
                self.stdout.write(
                    self.style.SUCCESS(
                        "✅ match field is a string - UUID serialization FIXED"
                    )
                )
            else:
                self.stdout.write(
                    self.style.WARNING(
                        f"⚠️  match field is {type(serialized_data.get('match')).__name__}"
                    )
                )

        except TypeError as e:
            self.stdout.write(self.style.ERROR(f"❌ FAILED: {e}"))
