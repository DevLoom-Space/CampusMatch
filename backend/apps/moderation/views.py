from django.shortcuts import get_object_or_404
from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.exceptions import ValidationError

from django.contrib.auth import get_user_model
from posts.models import Post

from .models import PostReport, UserReport
from .serializers import CreatePostReportSerializer, CreateReportSerializer

User = get_user_model()


class ReportUserView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, user_id):
        reporter = request.user

        if str(reporter.id) == str(user_id):
            raise ValidationError("You cannot report yourself.")

        reported_user = get_object_or_404(User, id=user_id)

        serializer = CreateReportSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        # Prevent spamming same reason
        report, created = UserReport.objects.get_or_create(
            reporter=reporter,
            reported_user=reported_user,
            reason=serializer.validated_data["reason"],
            defaults={"details": serializer.validated_data.get("details", "")},
        )

        if not created:
            return Response(
                {
                    "reported": True,
                    "message": "Report already submitted for this reason.",
                }
            )

        return Response({"reported": True})


class ReportPostView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, post_id):
        reporter = request.user

        post = get_object_or_404(Post.objects.select_related("author"), id=post_id)

        if str(post.author_id) == str(reporter.id):
            raise ValidationError("You cannot report your own post.")

        serializer = CreatePostReportSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        report, created = PostReport.objects.get_or_create(
            reporter=reporter,
            post=post,
            reason=serializer.validated_data["reason"],
            defaults={"details": serializer.validated_data.get("details", "")},
        )

        if not created:
            return Response(
                {
                    "reported": True,
                    "message": "Report already submitted for this reason.",
                }
            )

        return Response({"reported": True})
