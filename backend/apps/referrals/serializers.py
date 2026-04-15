from rest_framework import serializers


class MyReferralSerializer(serializers.Serializer):
    code = serializers.CharField()
    referrals_count = serializers.IntegerField()
    who_liked_unlocked = serializers.BooleanField()
    who_liked_unlock_until = serializers.DateTimeField(allow_null=True)

    # NEW fields for UI/viral sharing
    target_referrals = serializers.IntegerField()
    needed_for_reward = serializers.IntegerField()
    reward_hours = serializers.IntegerField()
    share_message = serializers.CharField()
    share_url = serializers.CharField()


class ApplyReferralSerializer(serializers.Serializer):
    code = serializers.CharField()
