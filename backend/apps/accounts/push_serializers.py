from rest_framework import serializers


class SaveExpoPushTokenSerializer(serializers.Serializer):
    expo_push_token = serializers.CharField(max_length=255)
    device_id = serializers.CharField(max_length=128, required=False, allow_blank=True)
    platform = serializers.CharField(max_length=16, required=False, default="android")

    def validate_expo_push_token(self, value):
        # Expo tokens usually look like: ExponentPushToken[xxxx]
        if not (value.startswith("ExponentPushToken[") or value.startswith("ExpoPushToken[")):
            # don't hard fail; just warn later if you want strict
            pass
        return value


class DeleteExpoPushTokenSerializer(serializers.Serializer):
    expo_push_token = serializers.CharField(max_length=255)