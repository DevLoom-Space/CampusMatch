import asyncio
import json
from django.core.management.base import BaseCommand
from chat.models import Message
from chat.serializers import MessageSerializer
from asgiref.sync import sync_to_async


class Command(BaseCommand):
    help = "Test WebSocket message serialization as it would occur in the consumer"

    def handle(self, *args, **options):
        # Get a test message
        message = Message.objects.first()

        if not message:
            self.stdout.write(self.style.WARNING("No messages in database"))
            return

        # This simulates what happens in consumers.py line 200-206
        self.stdout.write("\n" + "=" * 70)
        self.stdout.write("WEBSOCKET CONSUMER MESSAGE SERIALIZATION TEST")
        self.stdout.write("=" * 70)

        self.stdout.write("\n[STEP 1] Serialize message with MessageSerializer")
        serializer = MessageSerializer(message, context={"request": None})
        serialized_data = serializer.data
        self.stdout.write(f"✓ Serialization successful")
        self.stdout.write(f"  Fields: {list(serialized_data.keys())}")

        self.stdout.write(
            "\n[STEP 2] Create payload dict (as in consumer line 201-203)"
        )
        payload = {
            "type": "new_message",
            "message": serialized_data,
        }
        self.stdout.write(f"✓ Payload dict created")

        self.stdout.write("\n[STEP 3] Call json.dumps() (as in consumer line 200)")
        try:
            text_data = json.dumps(payload)
            self.stdout.write(
                self.style.SUCCESS("✅ SUCCESS: json.dumps() completed without error")
            )
            self.stdout.write(f"   Serialized bytes: {len(text_data)}")
            self.stdout.write(f"   Sample: {text_data[:100]}...")
        except TypeError as e:
            self.stdout.write(self.style.ERROR(f"❌ FAILURE: {e}"))
            return

        self.stdout.write("\n[STEP 4] Verify all UUID fields are strings in payload")
        message_obj = payload["message"]
        critical_fields = ["id", "match", "sender_id"]
        all_strings = True
        for field in critical_fields:
            if field in message_obj:
                value = message_obj[field]
                is_string = isinstance(value, str)
                status = "✓" if is_string else "✗"
                self.stdout.write(
                    f"  {status} {field}: {type(value).__name__} = {value}"
                )
                if not is_string:
                    all_strings = False

        if all_strings:
            self.stdout.write(self.style.SUCCESS("✅ All UUID fields are strings"))
        else:
            self.stdout.write(self.style.ERROR("❌ Some UUID fields are not strings"))
            return

        self.stdout.write("\n" + "=" * 70)
        self.stdout.write(
            self.style.SUCCESS("WEBSOCKET CONSUMER TEST PASSED - FIX VERIFIED")
        )
        self.stdout.write("=" * 70 + "\n")
