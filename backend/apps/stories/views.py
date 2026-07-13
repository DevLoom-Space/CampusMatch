import logging
import base64
import json
import hashlib
from concurrent.futures import ThreadPoolExecutor
from time import perf_counter
from email.utils import format_datetime
from rest_framework import generics, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from django.core.cache import cache
from django.http import HttpResponse
from django.utils import timezone
from django.core.files.storage import default_storage
from django.utils.text import get_valid_filename
from django.db.models import Count, Exists, OuterRef, Q
from django.conf import settings
from django.utils.dateparse import parse_datetime
from datetime import timedelta

from profiles.media import get_primary_photo_url
from chat.views import _build_chat_error_payload, _deliver_message_or_request
from .models import Story, StoryAudience, StoryLike, StoryReply, StoryView
from .serializers import (
    StoryCreateSerializer,
    StoryReplyCreateSerializer,
    StoryReplySerializer,
    StorySerializer,
    StoryViewerSerializer,
)

logger = logging.getLogger(__name__)

STORY_AUDIENCE_CACHE_TTL_SECONDS = 20
STORY_PROFILE_PHOTO_CACHE_TTL_SECONDS = 120
STORY_TELEMETRY_BUCKET_WINDOW_MINUTES = 180
STORY_TELEMETRY_CACHE_KEY = "story:telemetry:minute_buckets"
_story_telemetry_executor = ThreadPoolExecutor(
    max_workers=1, thread_name_prefix="story-telemetry"
)


class StoryViewSet(viewsets.ModelViewSet):
    """
    Stories for Instagram-style 24hr expiring content.
    """

    permission_classes = [IsAuthenticated]
    serializer_class = StorySerializer

    @staticmethod
    def _story_telemetry_minute_key():
        return timezone.now().replace(second=0, microsecond=0).isoformat()

    @classmethod
    def _record_story_telemetry(cls, **metrics):
        try:
            payload = cache.get(STORY_TELEMETRY_CACHE_KEY) or {}
            minute_key = cls._story_telemetry_minute_key()
            bucket = payload.get(minute_key, {})

            for metric_name, delta in metrics.items():
                if delta is None:
                    continue
                try:
                    bucket[metric_name] = float(bucket.get(metric_name, 0.0)) + float(delta)
                except (TypeError, ValueError):
                    continue

            payload[minute_key] = bucket

            minute_keys = sorted(payload.keys())
            overflow = len(minute_keys) - STORY_TELEMETRY_BUCKET_WINDOW_MINUTES
            if overflow > 0:
                for old_key in minute_keys[:overflow]:
                    payload.pop(old_key, None)

            cache.set(STORY_TELEMETRY_CACHE_KEY, payload, timeout=None)
        except Exception:
            logger.debug("story telemetry record failed", exc_info=True)

    @classmethod
    def _record_story_telemetry_async(cls, **metrics):
        try:
            _story_telemetry_executor.submit(cls._record_story_telemetry, **metrics)
        except Exception:
            logger.debug("story telemetry queue failed", exc_info=True)

    @staticmethod
    def _get_profile_photo_cached(user_id, profile):
        cache_key = f"story:viewer_photo:{user_id}"
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

        url = get_primary_photo_url(profile)
        cache.set(cache_key, url, STORY_PROFILE_PHOTO_CACHE_TTL_SECONDS)
        return url

    @staticmethod
    def _optimize_avatar_url(url):
        if not url:
            return None
        if "cloudinary" in url and "f_auto" not in url:
            sep = "&" if "?" in url else "?"
            return f"{url}{sep}f_auto,q_auto,w_96,h_96,c_fill"
        return url

    @staticmethod
    def _get_redis_connection():
        try:
            from django_redis import get_redis_connection

            return get_redis_connection("default")
        except Exception:
            return None

    @staticmethod
    def _redis_story_rank_key(story_id):
        return f"story:audience:rank:{story_id}"

    @classmethod
    def _redis_story_rank_upsert(cls, story_id, viewer_id, has_liked, timestamp):
        conn = cls._get_redis_connection()
        if conn is None:
            return

        ts = timestamp or timezone.now()
        ts_ms = int(ts.timestamp() * 1000)
        score = ts_ms + (10**15 if has_liked else 0)
        try:
            conn.zadd(cls._redis_story_rank_key(story_id), {str(viewer_id): score})
        except Exception:
            logger.debug("redis rank upsert failed", exc_info=True)

    @classmethod
    def _redis_story_rank_remove(cls, story_id, viewer_id):
        conn = cls._get_redis_connection()
        if conn is None:
            return
        try:
            conn.zrem(cls._redis_story_rank_key(story_id), str(viewer_id))
        except Exception:
            logger.debug("redis rank remove failed", exc_info=True)

    @staticmethod
    def _encode_audience_cursor_keyset(has_liked: bool, timestamp, viewer_id) -> str:
        ts = timestamp.isoformat() if timestamp else ""
        payload = f"aud2:{1 if has_liked else 0}:{ts}:{viewer_id}"
        return base64.urlsafe_b64encode(payload.encode("utf-8")).decode("ascii")

    @staticmethod
    def _decode_audience_cursor(raw_cursor: str | None) -> dict:
        if not raw_cursor:
            return {"mode": "start"}

        try:
            decoded = base64.urlsafe_b64decode(raw_cursor.encode("ascii")).decode("utf-8")
        except Exception:
            return {"mode": "start"}

        if decoded.startswith("aud2:"):
            _, liked_flag, ts_raw, viewer_id = decoded.split(":", 3)
            ts = parse_datetime(ts_raw) if ts_raw else None
            return {
                "mode": "keyset",
                "has_liked": liked_flag == "1",
                "timestamp": ts,
                "viewer_id": viewer_id,
            }

        if decoded.startswith("aud:"):
            _, idx = decoded.split(":", 1)
            try:
                return {"mode": "offset", "offset": max(0, int(idx))}
            except Exception:
                return {"mode": "start"}

        return {"mode": "start"}

    @classmethod
    def _story_telemetry_snapshot(cls, window_minutes: int = 60) -> dict:
        payload = cache.get(STORY_TELEMETRY_CACHE_KEY) or {}
        minute_keys = sorted(payload.keys())
        window_minutes = max(
            5, min(int(window_minutes), STORY_TELEMETRY_BUCKET_WINDOW_MINUTES)
        )
        selected_keys = minute_keys[-window_minutes:]

        series = []
        totals = {
            "sheet_open_count": 0.0,
            "sheet_open_duration_sum_ms": 0.0,
            "page_loaded_count": 0.0,
            "page_loaded_duration_sum_ms": 0.0,
            "prefetch_count": 0.0,
            "prefetch_hit_count": 0.0,
            "viewers_requests": 0.0,
            "cache_hit_count": 0.0,
            "cache_miss_count": 0.0,
            "viewers_latency_sum_ms": 0.0,
            "sheet_error_count": 0.0,
        }

        for minute_key in selected_keys:
            row = payload.get(minute_key) or {}
            point = {
                "minute": minute_key,
                "sheet_open_count": float(row.get("sheet_open_count", 0.0)),
                "sheet_open_avg_latency_ms": (
                    float(row.get("sheet_open_duration_sum_ms", 0.0))
                    / max(1.0, float(row.get("sheet_open_count", 0.0)))
                ),
                "prefetch_hit_rate": (
                    float(row.get("prefetch_hit_count", 0.0))
                    / max(1.0, float(row.get("page_loaded_count", 0.0)))
                ),
                "cache_hit_rate": (
                    float(row.get("cache_hit_count", 0.0))
                    / max(1.0, float(row.get("viewers_requests", 0.0)))
                ),
                "sheet_error_count": float(row.get("sheet_error_count", 0.0)),
            }
            series.append(point)

            for total_key in totals:
                totals[total_key] += float(row.get(total_key, 0.0))

        summary = {
            "window_minutes": window_minutes,
            "points": len(series),
            "sheet_open_avg_latency_ms": (
                totals["sheet_open_duration_sum_ms"] / max(1.0, totals["sheet_open_count"])
            ),
            "viewer_request_avg_latency_ms": (
                totals["viewers_latency_sum_ms"] / max(1.0, totals["viewers_requests"])
            ),
            "prefetch_hit_rate": totals["prefetch_hit_count"]
            / max(1.0, totals["page_loaded_count"]),
            "cache_hit_rate": totals["cache_hit_count"]
            / max(1.0, totals["viewers_requests"]),
            "sheet_error_rate": totals["sheet_error_count"]
            / max(1.0, totals["sheet_open_count"]),
            "totals": totals,
        }

        return {"summary": summary, "series": series}

    @staticmethod
    def _story_audience_version_key(story_id) -> str:
        return f"story:audience:version:{story_id}"

    @classmethod
    def _get_story_audience_version(cls, story_id) -> int:
        key = cls._story_audience_version_key(story_id)
        version = cache.get(key)
        if version is None:
            cache.set(key, 1, None)
            return 1
        return int(version)

    @classmethod
    def _bump_story_audience_version(cls, story_id) -> None:
        key = cls._story_audience_version_key(story_id)
        try:
            cache.incr(key)
        except Exception:
            current = cache.get(key)
            next_value = int(current) + 1 if current is not None else 2
            cache.set(key, next_value, None)

    @classmethod
    def _story_audience_page_cache_key(cls, story_id, author_id, page_size, start) -> str:
        version = cls._get_story_audience_version(story_id)
        return (
            f"story:audience:{story_id}:author:{author_id}:v:{version}:"
            f"start:{start}:size:{page_size}"
        )

    def get_queryset(self):
        # Only return non-expired stories
        user = getattr(self.request, "user", None)
        is_authenticated = bool(user and user.is_authenticated)

        queryset = (
            Story.objects.filter(expires_at__gt=timezone.now())
            .select_related("author", "author__profile")
            .annotate(
                likes_count_annotated=Count("likes", distinct=True),
                replies_count_annotated=Count("replies", distinct=True),
            )
        )

        if is_authenticated:
            queryset = queryset.annotate(
                viewed_by_me_annotated=Exists(
                    StoryView.objects.filter(
                        story_id=OuterRef("pk"),
                        viewer_id=user.id,
                    )
                ),
                is_liked_annotated=Exists(
                    StoryLike.objects.filter(
                        story_id=OuterRef("pk"),
                        user_id=user.id,
                    )
                ),
            )

        return queryset

    def get_serializer_class(self):
        if self.action == "create":
            return StoryCreateSerializer
        return StorySerializer

    def perform_create(self, serializer):
        serializer.save(author=self.request.user)

    def destroy(self, request, *args, **kwargs):
        story = self.get_object()
        if story.author_id != request.user.id:
            raise PermissionDenied("You can only delete your own story.")

        self.perform_destroy(story)
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(
        detail=False,
        methods=["post"],
        permission_classes=[IsAuthenticated],
        url_path="debug-telemetry",
    )
    def debug_telemetry(self, request):
        if not settings.DEBUG and not request.user.is_staff:
            raise PermissionDenied("Debug telemetry is only available to staff.")

        event_name = str(request.data.get("event_name") or "").strip()
        payload = request.data.get("payload") if isinstance(request.data, dict) else {}
        payload = payload if isinstance(payload, dict) else {}

        if not event_name:
            return Response(
                {"detail": "event_name is required"}, status=status.HTTP_400_BAD_REQUEST
            )

        if event_name == "story_viewers_sheet_opened":
            self._record_story_telemetry_async(
                sheet_open_count=1,
                sheet_open_duration_sum_ms=payload.get("duration_ms") or 0,
            )
        elif event_name == "story_viewers_page_loaded":
            self._record_story_telemetry_async(
                page_loaded_count=1,
                page_loaded_duration_sum_ms=payload.get("duration_ms") or 0,
                prefetch_hit_count=(
                    1 if payload.get("source") == "prefetch_cache" else 0
                ),
            )
        elif event_name == "story_viewers_page_prefetched":
            self._record_story_telemetry_async(prefetch_count=1)
        elif event_name == "story_viewers_sheet_error":
            self._record_story_telemetry_async(sheet_error_count=1)

        return Response({"ok": True}, status=status.HTTP_202_ACCEPTED)

    @action(
        detail=False,
        methods=["get"],
        permission_classes=[IsAuthenticated],
        url_path="debug-metrics",
    )
    def debug_metrics(self, request):
        if not settings.DEBUG and not request.user.is_staff:
            raise PermissionDenied("Debug metrics are only available to staff.")

        try:
            window_minutes = int(request.query_params.get("window_minutes", 60))
        except (TypeError, ValueError):
            window_minutes = 60

        return Response(self._story_telemetry_snapshot(window_minutes=window_minutes))

    @action(
        detail=False,
        methods=["get"],
        permission_classes=[IsAuthenticated],
        url_path="debug-dashboard",
    )
    def debug_dashboard(self, request):
        if not settings.DEBUG and not request.user.is_staff:
            raise PermissionDenied("Debug dashboard is only available to staff.")

        try:
            window_minutes = int(request.query_params.get("window_minutes", 60))
        except (TypeError, ValueError):
            window_minutes = 60

        snapshot = self._story_telemetry_snapshot(window_minutes=window_minutes)
        snapshot_json = json.dumps(snapshot)
        html = f"""
<!doctype html>
<html>
  <head>
    <meta charset=\"utf-8\" />
    <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />
    <title>Story Viewers Debug Dashboard</title>
    <style>
      body {{ font-family: Segoe UI, sans-serif; margin: 20px; background: #f7fafc; color: #0f172a; }}
      .row {{ display: grid; grid-template-columns: repeat(auto-fit,minmax(220px,1fr)); gap: 12px; margin-bottom: 14px; }}
      .card {{ background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; }}
      .k {{ font-size: 12px; color: #475569; }}
      .v {{ font-size: 22px; font-weight: 700; margin-top: 4px; }}
      canvas {{ width: 100%; height: 230px; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; }}
      .bar {{ margin-top: 10px; }}
      a {{ color: #0369a1; }}
    </style>
  </head>
  <body>
    <h2>Story Viewers Debug Dashboard</h2>
    <div class=\"bar\">Window: <strong>{window_minutes}m</strong> | <a href=\"?window_minutes={window_minutes}\">Refresh</a> | <a href=\"../debug-metrics/?window_minutes={window_minutes}\">JSON</a></div>
    <div id=\"cards\" class=\"row\"></div>
    <canvas id=\"chart\" width=\"1200\" height=\"300\"></canvas>
    <script>
      const payload = {snapshot_json};
      const summary = payload.summary || {{}};
      const cards = [
        ['Sheet Open Avg Latency (ms)', Number(summary.sheet_open_avg_latency_ms || 0).toFixed(1)],
        ['Viewer Request Avg Latency (ms)', Number(summary.viewer_request_avg_latency_ms || 0).toFixed(1)],
        ['Prefetch Hit Rate', (Number(summary.prefetch_hit_rate || 0) * 100).toFixed(1) + '%'],
        ['Cache Hit Rate', (Number(summary.cache_hit_rate || 0) * 100).toFixed(1) + '%'],
        ['Sheet Error Rate', (Number(summary.sheet_error_rate || 0) * 100).toFixed(2) + '%'],
      ];
      const cardsRoot = document.getElementById('cards');
      cards.forEach(([k,v]) => {{
        const node = document.createElement('div');
        node.className = 'card';
        node.innerHTML = `<div class=\"k\">${{k}}</div><div class=\"v\">${{v}}</div>`;
        cardsRoot.appendChild(node);
      }});

      const series = payload.series || [];
      const cvs = document.getElementById('chart');
      const ctx = cvs.getContext('2d');
      const W = cvs.width; const H = cvs.height; const pad = 36;
      ctx.clearRect(0,0,W,H);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0,0,W,H);
      const valsA = series.map(s => Number(s.sheet_open_avg_latency_ms || 0));
      const valsB = series.map(s => Number(s.cache_hit_rate || 0) * 100);
      const valsC = series.map(s => Number(s.prefetch_hit_rate || 0) * 100);
      const maxY = Math.max(1, ...valsA, ...valsB, ...valsC);
      const toX = (i) => pad + (i * (W - pad * 2) / Math.max(1, series.length - 1));
      const toY = (v) => H - pad - (v / maxY) * (H - pad * 2);

      ctx.strokeStyle = '#cbd5e1'; ctx.beginPath(); ctx.moveTo(pad,pad); ctx.lineTo(pad,H-pad); ctx.lineTo(W-pad,H-pad); ctx.stroke();

      function line(values, color) {{
        if (!values.length) return;
        ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
        values.forEach((v,i) => {{
          const x = toX(i), y = toY(v);
          if (i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
        }});
        ctx.stroke();
      }}

      line(valsA, '#0ea5e9');
      line(valsB, '#16a34a');
      line(valsC, '#7c3aed');
      ctx.fillStyle = '#334155';
      ctx.fillText('Blue: sheet latency(ms) | Green: cache hit rate(%) | Purple: prefetch hit rate(%)', pad, 18);
      setTimeout(() => window.location.reload(), 30000);
    </script>
  </body>
</html>
"""
        return HttpResponse(html)

    @action(detail=False, methods=["post"], permission_classes=[IsAuthenticated])
    def upload(self, request):
        uploaded_file = request.FILES.get("file")
        if not uploaded_file:
            return Response(
                {"error": "No file provided."}, status=status.HTTP_400_BAD_REQUEST
            )

        safe_name = get_valid_filename(uploaded_file.name or "story-media")
        saved_path = default_storage.save(
            f"story_uploads/{request.user.id}/{safe_name}", uploaded_file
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
    def view(self, request, pk=None):
        """Mark a story as viewed"""
        story = self.get_object()
        if story.author_id == request.user.id:
            StoryView.objects.filter(story=story, viewer=request.user).delete()
            self._bump_story_audience_version(story.id)
            self._redis_story_rank_remove(story.id, request.user.id)
            return Response(
                {"detail": "Owners do not count as viewers"},
                status=status.HTTP_200_OK,
            )

        story_view, created = StoryView.objects.get_or_create(
            story=story, viewer=request.user
        )

        if created:
            self._bump_story_audience_version(story.id)
            row = StoryAudience.objects.filter(story=story, viewer=request.user).first()
            if row:
                self._redis_story_rank_upsert(
                    story.id,
                    request.user.id,
                    row.has_liked,
                    row.last_interaction_at,
                )

        if created:
            return Response({"detail": "Story viewed"}, status=status.HTTP_201_CREATED)
        return Response({"detail": "Already viewed"}, status=status.HTTP_200_OK)

    @action(detail=False, methods=["get"], permission_classes=[IsAuthenticated])
    def active(self, request):
        """Get all active (non-expired) stories"""
        stories = self.get_queryset()
        serializer = self.get_serializer(stories, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=["post"], permission_classes=[IsAuthenticated])
    def like(self, request, pk=None):
        """Toggle like on a story"""
        story = self.get_object()
        if story.author_id != request.user.id:
            StoryView.objects.get_or_create(story=story, viewer=request.user)
        story_like, created = StoryLike.objects.get_or_create(
            story=story, user=request.user
        )

        if not created:
            story_like.delete()
            self._bump_story_audience_version(story.id)
            row = StoryAudience.objects.filter(story=story, viewer=request.user).first()
            if row:
                self._redis_story_rank_upsert(
                    story.id,
                    request.user.id,
                    row.has_liked,
                    row.last_interaction_at,
                )
            else:
                self._redis_story_rank_remove(story.id, request.user.id)
            story.refresh_from_db(fields=["likes_count_cached"])
            likes_count = max(0, int(story.likes_count_cached))
            return Response(
                {
                    "liked": False,
                    "likes_count": likes_count,
                },
                status=status.HTTP_200_OK,
            )

        story.refresh_from_db(fields=["likes_count_cached"])
        likes_count = int(story.likes_count_cached)
        self._bump_story_audience_version(story.id)
        row = StoryAudience.objects.filter(story=story, viewer=request.user).first()
        if row:
            self._redis_story_rank_upsert(
                story.id,
                request.user.id,
                row.has_liked,
                row.last_interaction_at,
            )

        # Notify the story author (never notify yourself)
        if story.author_id != request.user.id:
            self._send_story_liked_notification(story, request.user)

        return Response(
            {
                "liked": True,
                "likes_count": likes_count,
            },
            status=status.HTTP_201_CREATED,
        )

    def _send_story_liked_notification(self, story, actor):
        """Create in-app + push notification for a story like."""
        try:
            from accounts.models import Notification
            from accounts.services.expo_push import send_expo_push
            from profiles.models import Profile

            # Deduplicate: one notification per (actor, story) per day
            already_notified = Notification.objects.filter(
                recipient=story.author,
                actor=actor,
                notification_type="story_liked",
                created_at__gte=timezone.now() - timedelta(hours=24),
            ).exists()

            if not already_notified:
                Notification.objects.create(
                    recipient=story.author,
                    actor=actor,
                    notification_type="story_liked",
                    metadata={
                        "story_id": str(story.id),
                        "status_owner_id": str(story.author_id),
                        "liker_user_id": str(actor.id),
                    },
                )

            # Push notification
            if story.author.notifications_enabled and story.author.expo_push_token:
                actor_profile = Profile.objects.filter(user=actor).first()
                actor_name = actor_profile.full_name if actor_profile else "Someone"
                send_expo_push(
                    token=story.author.expo_push_token,
                    title="New Status Like",
                    body=f"{actor_name} liked your status",
                    data={
                        "type": "status_like",
                        "status_id": str(story.id),
                        "status_owner_id": str(story.author_id),
                        "liker_user_id": str(actor.id),
                    },
                )
        except Exception:
            logger.exception(
                "Failed to create story-like notification story=%s actor=%s",
                getattr(story, "id", None),
                getattr(actor, "id", None),
            )

    @action(detail=True, methods=["post"], permission_classes=[IsAuthenticated])
    def reply(self, request, pk=None):
        """Send a reply to a story"""
        story = self.get_object()
        payload = StoryReplyCreateSerializer(data=request.data)
        payload.is_valid(raise_exception=True)

        if story.author_id == request.user.id:
            return Response(
                _build_chat_error_payload(
                    "You can’t reply to your own status.",
                    "cannot_reply_to_own_story",
                ),
                status=status.HTTP_400_BAD_REQUEST,
            )

        delivery = _deliver_message_or_request(
            request=request,
            sender=request.user,
            recipient=story.author,
            content=payload.validated_data["text"],
            message_type="text",
            story=story,
        )
        if not delivery["ok"]:
            return Response(delivery["error"], status=delivery["status_code"])

        reply = StoryReply.objects.create(
            story=story,
            author=request.user,
            text=payload.validated_data["text"],
        )

        serializer = StoryReplySerializer(reply, context={"request": request})
        response_data = {
            "flow": delivery["flow"],
            "detail": (
                "Reply sent in chat."
                if delivery["flow"] == "direct_chat"
                else "Reply sent as a message request."
            ),
            "story_reply": serializer.data,
        }

        if delivery["flow"] == "direct_chat":
            response_data["match_id"] = str(delivery["match"].id)
            response_data["message_id"] = str(delivery["message"].id)
        else:
            response_data["request_id"] = str(delivery["request_obj"].id)

        return Response(response_data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["get"], permission_classes=[IsAuthenticated])
    def replies(self, request, pk=None):
        """List replies for a story (author only)"""
        story = self.get_object()
        if story.author_id != request.user.id:
            return Response(
                {"detail": "Only the story author can view replies."},
                status=status.HTTP_403_FORBIDDEN,
            )

        replies = story.replies.select_related("author", "author__profile")
        serializer = StoryReplySerializer(
            replies,
            many=True,
            context={"request": request},
        )
        return Response(serializer.data)

    @action(detail=True, methods=["get"], permission_classes=[IsAuthenticated])
    def viewers(self, request, pk=None):
        """List who viewed the story (author only)."""
        started_at = perf_counter()
        story = self.get_object()
        if story.author_id != request.user.id:
            return Response(
                {"detail": "Only the story author can view their audience."},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Backward compatibility: keep returning a plain list unless cursor
        # pagination is explicitly requested.
        raw_page_size = request.query_params.get("page_size")
        raw_cursor = request.query_params.get("cursor")
        use_cursor_pagination = bool(raw_page_size or raw_cursor)

        default_page_size = 20
        try:
            page_size = int(raw_page_size or default_page_size)
        except (TypeError, ValueError):
            page_size = default_page_size
        page_size = max(1, min(page_size, 50))

        cursor_info = self._decode_audience_cursor(raw_cursor)

        base_qs = (
            StoryAudience.objects.filter(story=story)
            .exclude(viewer_id=story.author_id)
            .select_related("viewer", "viewer__profile")
            .prefetch_related("viewer__profile__photos")
        )
        total_count = int(story.audience_count_cached)
        latest_row = base_qs.order_by("-last_interaction_at").first()

        def _serialize_audience_row(row):
            profile = getattr(row.viewer, "profile", None)
            full_photo = self._get_profile_photo_cached(row.viewer_id, profile)
            return {
                "viewer_id": str(row.viewer_id),
                "viewer_name": getattr(profile, "full_name", None),
                "viewer_photo": full_photo,
                "viewer_photo_small": self._optimize_avatar_url(full_photo),
                "viewer_is_verified": bool(getattr(row.viewer, "is_verified", False)),
                "viewed_at": row.viewed_at,
                "has_liked": bool(row.has_liked),
                "liked_at": row.liked_at,
            }

        etag_value = None
        last_modified = (
            latest_row.last_interaction_at if latest_row else story.created_at
        )
        if use_cursor_pagination and not raw_cursor:
            version = self._get_story_audience_version(story.id)
            etag_src = f"{story.id}:{version}:{page_size}:{int(total_count)}"
            etag_value = (
                f'W/"{hashlib.sha256(etag_src.encode("utf-8")).hexdigest()[:16]}"'
            )
            if request.headers.get("If-None-Match") == etag_value:
                return Response(status=status.HTTP_304_NOT_MODIFIED)

        start = 0
        if cursor_info.get("mode") == "offset":
            start = max(0, int(cursor_info.get("offset") or 0))
        cache_key = None
        if use_cursor_pagination and not raw_cursor:
            cache_key = self._story_audience_page_cache_key(
                story.id,
                request.user.id,
                page_size,
                0,
            )
            cached_payload = cache.get(cache_key)
            if cached_payload is not None:
                self._record_story_telemetry_async(
                    viewers_requests=1,
                    cache_hit_count=1,
                    viewers_latency_sum_ms=(perf_counter() - started_at) * 1000,
                )
                logger.info(
                    "story_viewers_cache_hit story_id=%s user_id=%s page_size=%s duration_ms=%.2f",
                    story.id,
                    request.user.id,
                    page_size,
                    (perf_counter() - started_at) * 1000,
                )
                response = Response(cached_payload)
                response["ETag"] = etag_value
                response["Last-Modified"] = format_datetime(last_modified, usegmt=True)
                return response

        ordered_qs = base_qs.order_by("-has_liked", "-last_interaction_at", "viewer_id")

        # Optional Redis first-page acceleration for ranked user IDs.
        redis_first_page_ids = None
        if use_cursor_pagination and not raw_cursor:
            redis_conn = _get_redis_connection()
            if redis_conn is not None:
                try:
                    raw_ids = redis_conn.zrevrange(
                        self._redis_story_rank_key(story.id),
                        0,
                        page_size,
                    )
                    redis_first_page_ids = [
                        item.decode("utf-8") if isinstance(item, bytes) else str(item)
                        for item in raw_ids
                    ]
                except Exception:
                    redis_first_page_ids = None

        if not use_cursor_pagination:
            audience = [_serialize_audience_row(row) for row in ordered_qs]
            serializer = StoryViewerSerializer(audience, many=True)
            payload = serializer.data
            self._record_story_telemetry_async(
                viewers_requests=1,
                cache_miss_count=1,
                viewers_latency_sum_ms=(perf_counter() - started_at) * 1000,
            )
            logger.info(
                "story_viewers_legacy story_id=%s user_id=%s count=%s duration_ms=%.2f",
                story.id,
                request.user.id,
                len(payload),
                (perf_counter() - started_at) * 1000,
            )
            return Response(payload)

        if redis_first_page_ids:
            by_id = {
                str(row.viewer_id): row
                for row in ordered_qs.filter(viewer_id__in=redis_first_page_ids)
            }
            page_rows = [
                by_id[user_id] for user_id in redis_first_page_ids if user_id in by_id
            ]
            page_rows = page_rows[:page_size]
            has_more = len(redis_first_page_ids) > page_size
        else:
            page_qs = ordered_qs
            if cursor_info.get("mode") == "keyset" and cursor_info.get("timestamp"):
                c_liked = bool(cursor_info.get("has_liked"))
                c_ts = cursor_info.get("timestamp")
                c_viewer_id = str(cursor_info.get("viewer_id") or "")
                page_qs = page_qs.filter(
                    Q(has_liked__lt=c_liked)
                    | Q(has_liked=c_liked, last_interaction_at__lt=c_ts)
                    | Q(
                        has_liked=c_liked,
                        last_interaction_at=c_ts,
                        viewer_id__gt=c_viewer_id,
                    )
                )
            elif cursor_info.get("mode") == "offset":
                page_qs = page_qs[start:]

            page_rows = list(page_qs[: page_size + 1])
            has_more = len(page_rows) > page_size
            page_rows = page_rows[:page_size]

        page_items = [_serialize_audience_row(row) for row in page_rows]
        serializer = StoryViewerSerializer(page_items, many=True)

        next_cursor = None
        if has_more and page_rows:
            last_row = page_rows[-1]
            next_cursor = self._encode_audience_cursor_keyset(
                has_liked=bool(last_row.has_liked),
                timestamp=last_row.last_interaction_at,
                viewer_id=str(last_row.viewer_id),
            )
        previous_cursor = None

        base_url = request.build_absolute_uri(request.path)
        next_url = (
            f"{base_url}?cursor={next_cursor}&page_size={page_size}"
            if next_cursor
            else None
        )
        previous_url = None

        payload = {
            "count": total_count,
            "next": next_url,
            "previous": previous_url,
            "next_cursor": next_cursor,
            "previous_cursor": previous_cursor,
            "results": serializer.data,
            # Alias for easier client migration and explicit backward compatibility.
            "audience": serializer.data,
        }

        if cache_key:
            cache.set(cache_key, payload, STORY_AUDIENCE_CACHE_TTL_SECONDS)

        self._record_story_telemetry_async(
            viewers_requests=1,
            cache_miss_count=1,
            viewers_latency_sum_ms=(perf_counter() - started_at) * 1000,
        )

        logger.info(
            "story_viewers_paged story_id=%s user_id=%s count=%s page_size=%s start=%s duration_ms=%.2f",
            story.id,
            request.user.id,
            total_count,
            page_size,
            cursor_info.get("mode", "start"),
            (perf_counter() - started_at) * 1000,
        )

        response = Response(payload)
        if etag_value:
            response["ETag"] = etag_value
            response["Last-Modified"] = format_datetime(last_modified, usegmt=True)
        return response
