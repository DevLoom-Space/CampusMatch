from rest_framework import serializers


class SaveExpoPushTokenSerializer(serializers.Serializer):
    expo_push_token = serializers.CharField(max_length=255)

    def validate_expo_push_token(self, value):
        # Expo tokens usually look like: ExponentPushToken[xxxx]
        if not (value.startswith("ExponentPushToken[") or value.startswith("ExpoPushToken[")):
            # don't hard fail; just warn later if you want strict
            pass
        return value