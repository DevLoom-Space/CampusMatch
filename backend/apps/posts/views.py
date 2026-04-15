from datetime import timedelta

from django.core.files.storage import default_storage
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.text import get_valid_filename
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.models import Notification
from accounts.services.expo_push import send_expo_push

from .models import Comment, CommentLike, Post, PostFeedPreference, PostLike
from .serializers import CommentSerializer, PostCreateSerializer, PostDetailSerializer


class PostViewSet(viewsets.ModelViewSet):
    """Posts for Instagram-style feed."""

    EDIT_WINDOW_MINUTES = 15

    permission_classes = [IsAuthenticated]
    serializer_class = PostDetailSerializer

    class FeedPagination(PageNumberPagination):
        page_size = 15
        page_size_query_param = "page_size"
        max_page_size = 50

    pagination_class = FeedPagination

    def get_queryset(self):
        queryset = Post.objects.select_related(
            "author", "author__profile"
        ).prefetch_related(
            "photos",
            "likes",
            "comments",
            "comments__likes",
            "comments__author",
            "author__profile__photos",
            "comments__author__profile__photos",
        )

        author_id = self.request.query_params.get("author_id")
        if author_id:
            queryset = queryset.filter(author_id=author_id)

        return queryset.order_by("-created_at")

    def get_serializer_class(self):
        if self.action == "create":
            return PostCreateSerializer
        return PostDetailSerializer

    def perform_create(self, serializer):
        serializer.save(author=self.request.user)

    def _ensure_owner(self, post):
        if post.author_id != self.request.user.id:
            raise PermissionDenied("You can only modify your own posts.")

    def _ensure_edit_window(self, post):
        edit_deadline = post.created_at + timedelta(minutes=self.EDIT_WINDOW_MINUTES)
        if timezone.now() > edit_deadline:
            raise PermissionDenied(
                f"Posts can only be edited within {self.EDIT_WINDOW_MINUTES} minutes of creation."
            )

    def _validate_update_payload(self):
        allowed_fields = {"caption"}
        payload_fields = set(self.request.data.keys())
        invalid_fields = payload_fields - allowed_fields
        if invalid_fields:
            invalid_list = ", ".join(sorted(invalid_fields))
            return Response(
                {
                    "detail": (
                        "Only caption can be edited for now. "
                        f"Unsupported fields: {invalid_list}."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        return None

    def update(self, request, *args, **kwargs):
        invalid_response = self._validate_update_payload()
        if invalid_response is not None:
            return invalid_response

        post = self.get_object()
        self._ensure_owner(post)
        self._ensure_edit_window(post)
        return super().update(request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):
        invalid_response = self._validate_update_payload()
        if invalid_response is not None:
            return invalid_response

        post = self.get_object()
        self._ensure_owner(post)
        self._ensure_edit_window(post)
        return super().partial_update(request, *args, **kwargs)

    def perform_destroy(self, instance):
        self._ensure_owner(instance)
        instance.delete()

    @action(detail=False, methods=["get"], url_path="my-posts")
    def my_posts(self, request):
        queryset = self.get_queryset().filter(author=request.user)
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)

        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

    def _actor_name(self, user):
        return getattr(getattr(user, "profile", None), "full_name", None) or "Someone"

    def _create_notification(self, *, recipient, actor, notification_type, metadata):
        Notification.objects.create(
            recipient=recipient,
            actor=actor,
            notification_type=notification_type,
            metadata=metadata,
        )

    def _send_push_if_enabled(self, *, recipient, title, body, data):
        if not (
            getattr(recipient, "notifications_enabled", False)
            and getattr(recipient, "expo_push_token", None)
        ):
            return

        send_expo_push(
            token=recipient.expo_push_token,
            title=title,
            body=body,
            data=data,
        )

    def _record_feed_preference(self, *, post, preference_type):
        if post.author_id == self.request.user.id:
            raise PermissionDenied("You cannot set feed preferences on your own post.")

        preference, created = PostFeedPreference.objects.get_or_create(
            user=self.request.user,
            author=post.author,
            preference_type=preference_type,
        )
        return preference, created

    @action(detail=False, methods=["post"], permission_classes=[IsAuthenticated])
    def upload(self, request):
        uploaded_file = request.FILES.get("file")
        if not uploaded_file:
            return Response(
                {"error": "No file provided."}, status=status.HTTP_400_BAD_REQUEST
            )

        safe_name = get_valid_filename(uploaded_file.name or "post-media")
        saved_path = default_storage.save(
            f"post_uploads/{request.user.id}/{safe_name}", uploaded_file
        )
        file_url = request.build_absolute_uri(default_storage.url(saved_path))

        return Response(
            {
                "url": file_url,
                "name": uploaded_file.name,
                "size": getattr(uploaded_file, "size", None),
                "content_type": getattr(uploaded_file, "content_type", None),
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"], permission_classes=[IsAuthenticated])
    def like(self, request, pk=None):
        """Set, replace, or remove a single reaction for the current user."""
        post = self.get_object()
        requested_reaction = (
            request.data.get("reaction_type")
            or request.data.get("reaction")
            or PostLike.REACTION_LOVE
        )
        valid_reactions = {choice[0] for choice in PostLike.REACTION_CHOICES}
        if requested_reaction not in valid_reactions:
            return Response(
                {"detail": "Unsupported reaction type."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        post_like = PostLike.objects.filter(post=post, user=request.user).first()
        created = False
        removed = False

        if post_like:
            if post_like.reaction_type == requested_reaction:
                post_like.delete()
                post_like = None
                removed = True
            else:
                post_like.reaction_type = requested_reaction
                post_like.save(update_fields=["reaction_type"])
        else:
            post_like = PostLike.objects.create(
                post=post,
                user=request.user,
                reaction_type=requested_reaction,
            )
            created = True

        if post_like and post.author_id != request.user.id:
            sender_name = self._actor_name(request.user)
            self._create_notification(
                recipient=post.author,
                actor=request.user,
                notification_type="post_like",
                metadata={
                    "post_id": str(post.id),
                    "reaction_type": requested_reaction,
                },
            )
            self._send_push_if_enabled(
                recipient=post.author,
                title="New reaction",
                body=f"{sender_name} reacted to your post",
                data={"type": "post_like", "post_id": str(post.id)},
            )

        refreshed_post = self.get_queryset().get(pk=post.pk)
        serializer = PostDetailSerializer(refreshed_post, context={"request": request})
        return Response(
            {
                "detail": (
                    "Reaction removed"
                    if removed
                    else ("Reaction updated" if not created else "Reaction added")
                ),
                "removed": removed,
                "reaction_type": post_like.reaction_type if post_like else None,
                "likes_count": serializer.data["likes_count"],
                "is_liked": serializer.data["is_liked"],
                "my_reaction": serializer.data["my_reaction"],
                "reaction_counts": serializer.data["reaction_counts"],
            },
            status=status.HTTP_200_OK if removed else status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"], permission_classes=[IsAuthenticated])
    def comment(self, request, pk=None):
        """Add a comment to a post."""
        post = self.get_object()
        serializer = CommentSerializer(data=request.data)
        if serializer.is_valid():
            comment = Comment.objects.create(
                post=post, author=request.user, text=serializer.validated_data["text"]
            )

            if post.author_id != request.user.id:
                sender_name = self._actor_name(request.user)
                preview = comment.text[:80]
                self._create_notification(
                    recipient=post.author,
                    actor=request.user,
                    notification_type="post_comment",
                    metadata={
                        "post_id": str(post.id),
                        "comment_id": str(comment.id),
                        "preview": preview,
                    },
                )
                self._send_push_if_enabled(
                    recipient=post.author,
                    title="New comment",
                    body=f"{sender_name}: {comment.text[:50]}",
                    data={
                        "type": "post_comment",
                        "post_id": str(post.id),
                        "comment_id": str(comment.id),
                    },
                )

            return Response(
                CommentSerializer(comment, context={"request": request}).data,
                status=status.HTTP_201_CREATED,
            )
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=["post"], permission_classes=[IsAuthenticated])
    def comment_like(self, request, pk=None):
        """Toggle a like on a comment for the current user."""
        post = self.get_object()
        comment_id = request.data.get("comment_id")
        comment = get_object_or_404(Comment, id=comment_id, post=post)

        comment_like = CommentLike.objects.filter(
            comment=comment, user=request.user
        ).first()
        removed = False

        if comment_like:
            comment_like.delete()
            removed = True
        else:
            CommentLike.objects.create(comment=comment, user=request.user)
            if comment.author_id != request.user.id:
                sender_name = self._actor_name(request.user)
                preview = comment.text[:80]
                self._create_notification(
                    recipient=comment.author,
                    actor=request.user,
                    notification_type="comment_like",
                    metadata={
                        "post_id": str(post.id),
                        "comment_id": str(comment.id),
                        "preview": preview,
                    },
                )
                self._send_push_if_enabled(
                    recipient=comment.author,
                    title="Comment liked",
                    body=f"{sender_name} liked your comment",
                    data={
                        "type": "comment_like",
                        "post_id": str(post.id),
                        "comment_id": str(comment.id),
                    },
                )

        refreshed_comment = (
            Comment.objects.select_related("author", "author__profile")
            .prefetch_related("likes", "author__profile__photos")
            .get(id=comment.id)
        )
        serializer = CommentSerializer(refreshed_comment, context={"request": request})

        return Response(
            {
                "detail": "Comment like removed" if removed else "Comment liked",
                "removed": removed,
                "comment": serializer.data,
            },
            status=status.HTTP_200_OK if removed else status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["delete"], permission_classes=[IsAuthenticated])
    def delete_comment(self, request, pk=None):
        """Delete a comment."""
        comment_id = request.query_params.get("comment_id")
        comment = get_object_or_404(Comment, id=comment_id, post_id=pk)

        if comment.author_id != request.user.id:
            raise PermissionDenied("You can only delete your own comments")

        comment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["patch"], permission_classes=[IsAuthenticated])
    def edit_comment(self, request, pk=None):
        """Edit a comment authored by the current user."""
        comment_id = request.data.get("comment_id")
        next_text = (request.data.get("text") or "").strip()

        if not comment_id:
            return Response(
                {"detail": "comment_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not next_text:
            return Response(
                {"detail": "Comment text cannot be empty."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        comment = get_object_or_404(Comment, id=comment_id, post_id=pk)

        if comment.author_id != request.user.id:
            raise PermissionDenied("You can only edit your own comments")

        comment.text = next_text
        comment.save(update_fields=["text", "updated_at"])

        refreshed_comment = (
            Comment.objects.select_related("author", "author__profile")
            .prefetch_related("likes", "author__profile__photos")
            .get(id=comment.id)
        )
        serializer = CommentSerializer(refreshed_comment, context={"request": request})

        return Response(
            {
                "detail": "Comment updated",
                "comment": serializer.data,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], permission_classes=[IsAuthenticated])
    def mute_author(self, request, pk=None):
        post = self.get_object()
        self._record_feed_preference(
            post=post,
            preference_type=PostFeedPreference.PREFERENCE_MUTE_AUTHOR,
        )
        return Response({"muted": True}, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"], permission_classes=[IsAuthenticated])
    def see_fewer(self, request, pk=None):
        post = self.get_object()
        self._record_feed_preference(
            post=post,
            preference_type=PostFeedPreference.PREFERENCE_SEE_FEWER_AUTHOR,
        )
        return Response({"seen_fewer": True}, status=status.HTTP_200_OK)
