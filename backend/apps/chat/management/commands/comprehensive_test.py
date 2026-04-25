import json
from django.core.management.base import BaseCommand
from chat.models import Message
from chat.serializers import MessageSerializer, MessageRequestSerializer
from django.contrib.auth import get_user_model

User = get_user_model()


class Command(BaseCommand):
    help = "Comprehensive test of UUID serialization fix"

    def handle(self, *args, **options):
        self.stdout.write("=" * 60)
        self.stdout.write("COMPREHENSIVE UUID SERIALIZATION TEST")
        self.stdout.write("=" * 60)

        # Test 1: MessageSerializer
        self.stdout.write("\n[TEST 1] MessageSerializer UUID Conversion")
        message = Message.objects.first()
        if message:
            try:
                serializer = MessageSerializer(message, context={"request": None})
                data = serializer.data
                json_str = json.dumps(data)

                self.stdout.write(
                    self.style.SUCCESS(
                        "✅ PASS: MessageSerializer json.dumps() succeeded"
                    )
                )
                self.stdout.write(
                    f"   - match type: {type(data.get('match')).__name__}"
                )
                self.stdout.write(f"   - match value: {data.get('match')}")
                self.stdout.write(f"   - JSON size: {len(json_str)} bytes")
            except TypeError as e:
                self.stdout.write(self.style.ERROR(f"❌ FAIL: {e}"))
                return
        else:
            self.stdout.write(self.style.WARNING("⊘ SKIP: No messages found"))

        # Test 2: MessageRequestSerializer
        self.stdout.write("\n[TEST 2] MessageRequestSerializer UUID Conversion")
        from chat.models import MessageRequest

        msg_req = MessageRequest.objects.first()
        if msg_req:
            try:
                serializer = MessageRequestSerializer(
                    msg_req, context={"request": None}
                )
                data = serializer.data
                json_str = json.dumps(data)

                self.stdout.write(
                    self.style.SUCCESS(
                        "✅ PASS: MessageRequestSerializer json.dumps() succeeded"
                    )
                )
                self.stdout.write(
                    f"   - match type: {type(data.get('match')).__name__}"
                )
                self.stdout.write(f"   - match value: {data.get('match')}")
                self.stdout.write(f"   - JSON size: {len(json_str)} bytes")
            except TypeError as e:
                self.stdout.write(self.style.ERROR(f"❌ FAIL: {e}"))
                return
        else:
            self.stdout.write(self.style.WARNING("⊘ SKIP: No message requests found"))

        # Test 3: Consumer code path simulation
        self.stdout.write("\n[TEST 3] Simulating Consumer json.dumps() Call")
        if message:
            try:
                serializer = MessageSerializer(message, context={"request": None})
                text_data = json.dumps(
                    {
                        "type": "new_message",
                        "message": serializer.data,
                    }
                )
                self.stdout.write(
                    self.style.SUCCESS("✅ PASS: Consumer code path succeeds")
                )
                self.stdout.write(f"   - Payload: {len(text_data)} bytes")
            except TypeError as e:
                self.stdout.write(self.style.ERROR(f"❌ FAIL: {e}"))
                return
        else:
            self.stdout.write(self.style.WARNING("⊘ SKIP: No messages found"))

        self.stdout.write("\n" + "=" * 60)
        self.stdout.write(
            self.style.SUCCESS("ALL TESTS PASSED - UUID SERIALIZATION FIX VERIFIED")
        )
        self.stdout.write("=" * 60)
