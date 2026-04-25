import json
from django.core.management.base import BaseCommand
from chat.models import Message
from chat.serializers import MessageSerializer


class Command(BaseCommand):
    help = "Test the exact json.dumps() call from chat consumer"

    def handle(self, *args, **options):
        message = Message.objects.first()

        if not message:
            self.stdout.write(
                self.style.WARNING("No messages in database - cannot test")
            )
            return

        serializer = MessageSerializer(message, context={"request": None})
        serialized_data = serializer.data

        # This is the exact code from consumers.py line 200-206
        try:
            text_data = json.dumps(
                {
                    "type": "new_message",
                    "message": serialized_data,
                }
            )
            self.stdout.write(
                self.style.SUCCESS("✅ Consumer json.dumps() call SUCCEEDED")
            )
            self.stdout.write(f"   Serialized {len(text_data)} bytes of JSON")
            self.stdout.write(
                f"   match UUID in payload: {serialized_data.get('match')}"
            )

        except TypeError as e:
            self.stdout.write(
                self.style.ERROR(f"❌ Consumer json.dumps() call FAILED: {e}")
            )
