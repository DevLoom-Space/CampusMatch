from rest_framework import serializers


class InitiateSubscriptionSerializer(serializers.Serializer):
    plan_code = serializers.CharField()
    phone_number = serializers.CharField(max_length=20)
