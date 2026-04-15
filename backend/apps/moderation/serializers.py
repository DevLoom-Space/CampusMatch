from rest_framework import serializers
from .models import PostReport, UserReport


class CreateReportSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserReport
        fields = ("reason", "details")


class CreatePostReportSerializer(serializers.ModelSerializer):
    class Meta:
        model = PostReport
        fields = ("reason", "details")
