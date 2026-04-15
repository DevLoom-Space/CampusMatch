import re
import random
from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db.models import Q
from django.utils import timezone

from accounts.demo_seeding import (
    COMMENT_LIBRARY,
    DEMO_EMAIL_PREFIX,
    DEMO_PASSWORD,
    DEMO_SEED_BATCH,
    LEGACY_DEMO_SEED_BATCH,
    LEGACY_SEED_BIOS,
    LEGACY_SEED_MAJORS,
    LEGACY_SEED_YEARS,
    MESSAGE_PROMPTS,
    MESSAGE_REQUEST_LIBRARY,
    POST_IMAGE_CAPTIONS,
    POST_TEXT_ONLY_CAPTIONS,
    STORY_CAPTIONS,
    avatar_url,
    build_demo_personas,
    cover_url,
    gallery_photo_url,
    post_image_url,
    story_image_url,
)
from accounts.models import Notification
from accounts.usernames import generate_unique_username
from campuses.models import Campus
from chat.models import Message, MessageRequest
from discovery.models import Follow, Like, Pass, ProfileView
from matches.models import Match
from posts.models import Comment, Post, PostLike, PostPhoto
from profiles.models import Photo, Profile
from stories.models import Story, StoryLike, StoryReply, StoryView


User = get_user_model()

LEGACY_SEED_EMAIL_RE = re.compile(r"^[a-z]+\.[0-9a-f]{8}$")


def dob_for_index(index: int) -> date:
    start = date(1998, 1, 1)
    return start + timedelta(days=(index * 173) % 2555)


class Command(BaseCommand):
    help = "Safely refresh realistic demo users and linked social data for app testing."

    def add_arguments(self, parser):
        parser.add_argument(
            "--count",
            type=int,
            default=20,
            help="Number of demo users to create/update.",
        )
        parser.add_argument(
            "--viewer-email",
            type=str,
            default="",
            help="Email of the real account to prepare seeded social activity around.",
        )
        parser.add_argument(
            "--refresh-demo",
            action="store_true",
            help="Delete previously seeded demo users before rebuilding the dataset.",
        )
        parser.add_argument(
            "--reset-demo",
            action="store_true",
            help="Backward-compatible alias for --refresh-demo.",
        )
        parser.add_argument(
            "--seed",
            type=int,
            default=20260330,
            help="Deterministic random seed used for timestamps and social variety.",
        )

    def handle(self, *args, **options):
        self.rng = random.Random(int(options["seed"]))
        self.now = timezone.now()

        count = max(12, int(options["count"]))
        viewer_email = (options.get("viewer_email") or "").strip().lower()
        refresh_demo = bool(options.get("refresh_demo") or options.get("reset_demo"))

        if refresh_demo:
            purge_summary = self._purge_demo_users()
            self.stdout.write(
                self.style.WARNING(
                    "Removed existing demo users safely: "
                    f"{purge_summary['users']} accounts, {purge_summary['rows']} rows, "
                    f"{purge_summary['legacy_users']} legacy accounts."
                )
            )

        viewer = self._resolve_viewer(viewer_email)
        campuses = self._resolve_campus_pool(viewer)
        self._prepare_viewer(viewer, campuses[0])

        seeded_users = self._create_or_update_demo_users(campuses, count)
        self._clear_demo_activity([user for user, _ in seeded_users])

        social_summary = self._seed_relationships(viewer, seeded_users)
        home_summary = self._seed_home_feed(viewer, seeded_users)
        story_summary = self._seed_stories(viewer, seeded_users)
        chat_summary = self._seed_chat(viewer, seeded_users)
        notification_summary = self._seed_notifications(viewer, seeded_users)

        self.stdout.write(self.style.SUCCESS("Demo social data refreshed successfully."))
        self.stdout.write(f"Viewer account: {viewer.email}")
        self.stdout.write(f"Demo users ready: {len(seeded_users)}")
        self.stdout.write(f"Demo users password: {DEMO_PASSWORD}")
        self.stdout.write(
            "Relationships: "
            f"{social_summary['viewer_follows']} follows, "
            f"{social_summary['likes_received']} incoming likes, "
            f"{social_summary['matches']} matches."
        )
        self.stdout.write(
            "Home feed: "
            f"{home_summary['posts']} posts, "
            f"{home_summary['comments']} comments, "
            f"{home_summary['likes']} likes."
        )
        self.stdout.write(
            "Stories: "
            f"{story_summary['stories']} active stories, "
            f"{story_summary['likes']} likes, "
            f"{story_summary['replies']} replies."
        )
        self.stdout.write(
            "Chat: "
            f"{chat_summary['threads']} threads, "
            f"{chat_summary['messages']} messages, "
            f"{chat_summary['requests']} requests."
        )
        self.stdout.write(
            "Notifications: "
            f"{notification_summary['total']} total, "
            f"profile likes {notification_summary['profile_likes']}, "
            f"profile visits {notification_summary['profile_visits']}, "
            f"matches {notification_summary['matches']}, "
            f"messages {notification_summary['messages']}, "
            f"requests {notification_summary['requests']}, "
            f"story likes {notification_summary['story_likes']}."
        )
        self.stdout.write(
            "Run this again with --refresh-demo to replace the demo dataset cleanly."
        )

    def _resolve_viewer(self, viewer_email: str):
        if viewer_email:
            viewer = User.objects.filter(email=viewer_email).first()
            if not viewer:
                raise CommandError(f"Viewer not found for email: {viewer_email}")
            return viewer

        viewer = (
            User.objects.filter(is_active=True, is_demo_seed=False)
            .exclude(email__startswith=DEMO_EMAIL_PREFIX)
            .exclude(email__isnull=True)
            .exclude(email="")
            .order_by("-created_at")
            .first()
        )
        if not viewer:
            raise CommandError(
                "No manual viewer account found. Create a real account first or pass --viewer-email."
            )
        return viewer

    def _resolve_campus_pool(self, viewer):
        primary = viewer.campus
        if not primary:
            primary = Campus.objects.filter(is_active=True).order_by("name").first()
        if not primary:
            raise CommandError("No active campus found. Create a campus first.")

        others = list(
            Campus.objects.filter(is_active=True).exclude(id=primary.id).order_by("name")[:3]
        )
        return [primary, *others]

    def _prepare_viewer(self, viewer, campus):
        update_fields = []
        if viewer.campus_id != campus.id:
            viewer.campus = campus
            update_fields.append("campus")
        if not viewer.is_verified:
            viewer.is_verified = True
            update_fields.append("is_verified")
        if viewer.verification_status != "approved":
            viewer.verification_status = "approved"
            update_fields.append("verification_status")
        if not viewer.verification_type:
            viewer.verification_type = "email"
            update_fields.append("verification_type")
        if update_fields:
            viewer.save(update_fields=update_fields)

        profile, _ = Profile.objects.get_or_create(user=viewer)
        if not profile.full_name:
            profile.full_name = viewer.username or viewer.email.split("@", 1)[0]
        if not profile.last_active_at:
            profile.last_active_at = self.now - timedelta(minutes=3)
        profile.save(update_fields=["full_name", "last_active_at"])

    def _collect_demo_users(self):
        marked_ids = set(
            User.objects.filter(is_demo_seed=True).values_list("id", flat=True)
        )
        prefixed_ids = set(
            User.objects.filter(email__startswith=DEMO_EMAIL_PREFIX).values_list("id", flat=True)
        )
        candidate_ids = marked_ids | prefixed_ids

        legacy_ids = set()
        candidate_users = (
            User.objects.filter(is_active=True, is_staff=False, is_superuser=False)
            .exclude(id__in=candidate_ids)
            .select_related("profile")
            .prefetch_related("profile__photos")
        )

        for user in candidate_users:
            if self._is_legacy_demo_candidate(user):
                legacy_ids.add(user.id)

        all_ids = list(candidate_ids | legacy_ids)
        users = User.objects.filter(id__in=all_ids).order_by("created_at")
        return list(users), len(legacy_ids)

    def _is_legacy_demo_candidate(self, user) -> bool:
        if user.is_demo_seed or not user.email or "@" not in user.email:
            return False

        local_part = user.email.split("@", 1)[0]
        if not LEGACY_SEED_EMAIL_RE.fullmatch(local_part):
            return False

        try:
            profile = user.profile
        except Profile.DoesNotExist:
            return False

        if (profile.cover_image_url or "").strip():
            return False
        if (profile.bio or "").strip() not in LEGACY_SEED_BIOS:
            return False
        if (profile.major or "").strip() not in LEGACY_SEED_MAJORS:
            return False
        if (profile.year_of_study or "").strip() not in LEGACY_SEED_YEARS:
            return False

        primary_photo = next((photo for photo in profile.photos.all() if photo.is_primary), None)
        primary_photo = primary_photo or next(iter(profile.photos.all()), None)
        if not primary_photo:
            return False
        if not primary_photo.image_url.startswith("https://i.pravatar.cc/500?img="):
            return False

        if (
            user.posts.exists()
            or user.stories.exists()
            or user.comments.exists()
            or user.post_likes.exists()
            or user.messages_sent.exists()
            or user.message_requests_sent.exists()
            or user.message_requests_received.exists()
            or user.notifications.exists()
            or user.sent_notifications.exists()
            or user.matches_as_user1.exists()
            or user.matches_as_user2.exists()
            or user.following.exists()
            or user.followers.exists()
            or user.likes_sent.exists()
            or user.likes_received.exists()
            or user.passes_sent.exists()
            or user.passes_received.exists()
        ):
            return False

        return True

    def _purge_demo_users(self):
        demo_users, legacy_user_count = self._collect_demo_users()
        if not demo_users:
            return {"users": 0, "rows": 0, "legacy_users": 0}

        demo_ids = [user.id for user in demo_users]
        Notification.objects.filter(
            Q(actor_id__in=demo_ids) | Q(recipient_id__in=demo_ids)
        ).delete()
        deleted_rows, _ = User.objects.filter(id__in=demo_ids).delete()
        return {
            "users": len(demo_ids),
            "rows": deleted_rows,
            "legacy_users": legacy_user_count,
        }

    def _create_or_update_demo_users(self, campuses, count: int):
        personas = build_demo_personas(count)
        seeded_users = []

        for index, persona in enumerate(personas, start=1):
            campus = campuses[persona.campus_slot % len(campuses)]
            email = f"{DEMO_EMAIL_PREFIX}.{persona.slug}@campusmatch.test"

            user, created = User.objects.get_or_create(
                email=email,
                defaults={
                    "username": generate_unique_username(
                        User,
                        desired_username=persona.username,
                    ),
                    "campus": campus,
                    "is_verified": persona.is_verified,
                    "verification_status": "approved",
                    "verification_type": "email",
                    "is_active": True,
                    "is_demo_seed": True,
                    "demo_seed_batch": DEMO_SEED_BATCH,
                    "is_premium": persona.is_premium,
                },
            )

            if created or not user.check_password(DEMO_PASSWORD):
                user.set_password(DEMO_PASSWORD)

            user.username = generate_unique_username(
                User,
                desired_username=persona.username,
                exclude_user_id=user.id,
            )
            user.campus = campus
            user.is_verified = persona.is_verified
            user.verification_status = "approved"
            user.verification_type = "email"
            user.is_active = True
            user.is_demo_seed = True
            user.demo_seed_batch = DEMO_SEED_BATCH
            user.is_premium = persona.is_premium
            user.subscription_ends_at = (
                self.now + timedelta(days=30) if persona.is_premium else None
            )
            user.save()

            profile, _ = Profile.objects.get_or_create(user=user)
            profile.full_name = persona.full_name
            profile.bio = persona.bio
            profile.gender = persona.gender
            profile.looking_for_gender = persona.looking_for_gender
            profile.major = persona.major
            profile.year_of_study = persona.year_of_study
            profile.date_of_birth = dob_for_index(index)
            profile.interests = persona.interests
            profile.hobbies = persona.hobbies
            profile.height_cm = persona.height_cm
            profile.last_active_at = self.now - timedelta(minutes=persona.activity_minutes_ago)
            profile.chat_is_online = persona.activity_minutes_ago <= 5
            profile.chat_presence_heartbeat_at = (
                self.now - timedelta(minutes=2)
                if persona.activity_minutes_ago <= 5
                else self.now - timedelta(minutes=persona.activity_minutes_ago)
            )
            profile.avatar_image_url = avatar_url(persona.slug, persona.avatar_index)
            profile.cover_image_url = cover_url(persona.slug)
            profile.save()

            Photo.objects.filter(profile=profile).delete()
            Photo.objects.create(
                profile=profile,
                image_url=profile.avatar_image_url,
                is_primary=True,
            )
            for photo_index in range(1, persona.extra_photos + 1):
                Photo.objects.create(
                    profile=profile,
                    image_url=gallery_photo_url(persona.slug, photo_index),
                    is_primary=False,
                )

            seeded_users.append((user, persona))

        return seeded_users

    def _clear_demo_activity(self, demo_users):
        demo_ids = [user.id for user in demo_users]
        if not demo_ids:
            return

        Notification.objects.filter(
            Q(actor_id__in=demo_ids) | Q(recipient_id__in=demo_ids)
        ).delete()
        Comment.objects.filter(Q(author_id__in=demo_ids) | Q(post__author_id__in=demo_ids)).delete()
        PostLike.objects.filter(Q(user_id__in=demo_ids) | Q(post__author_id__in=demo_ids)).delete()
        Post.objects.filter(author_id__in=demo_ids).delete()
        StoryReply.objects.filter(Q(author_id__in=demo_ids) | Q(story__author_id__in=demo_ids)).delete()
        StoryLike.objects.filter(Q(user_id__in=demo_ids) | Q(story__author_id__in=demo_ids)).delete()
        StoryView.objects.filter(Q(viewer_id__in=demo_ids) | Q(story__author_id__in=demo_ids)).delete()
        Story.objects.filter(author_id__in=demo_ids).delete()
        MessageRequest.objects.filter(Q(sender_id__in=demo_ids) | Q(recipient_id__in=demo_ids)).delete()
        Match.objects.filter(Q(user1_id__in=demo_ids) | Q(user2_id__in=demo_ids)).delete()
        Follow.objects.filter(Q(follower_id__in=demo_ids) | Q(following_id__in=demo_ids)).delete()
        Like.objects.filter(Q(from_user_id__in=demo_ids) | Q(to_user_id__in=demo_ids)).delete()
        Pass.objects.filter(Q(from_user_id__in=demo_ids) | Q(to_user_id__in=demo_ids)).delete()
        ProfileView.objects.filter(Q(viewer_id__in=demo_ids) | Q(viewed_id__in=demo_ids)).delete()

    def _stamp(self, model, instance, created_at, **extra_fields):
        updates = {"created_at": created_at, **extra_fields}
        if hasattr(instance, "updated_at") and "updated_at" not in updates:
            updates["updated_at"] = created_at
        model.objects.filter(pk=instance.pk).update(**updates)

    def _seed_relationships(self, viewer, seeded_users):
        likes_received = 0
        demo_user_ids = [user.id for user, _ in seeded_users]

        viewer_follow_targets = seeded_users[: min(14, len(seeded_users))]
        for user, _persona in viewer_follow_targets:
            Follow.objects.get_or_create(follower=viewer, following=user)

        for user, _persona in seeded_users[2:12]:
            Follow.objects.get_or_create(follower=user, following=viewer)

        for index, (user, _persona) in enumerate(seeded_users[: min(5, len(seeded_users))], start=1):
            Like.objects.get_or_create(from_user=viewer, to_user=user)
            _, created = Like.objects.get_or_create(from_user=user, to_user=viewer)
            if created:
                likes_received += 1
            ordered_ids = sorted([str(viewer.id), str(user.id)])
            match, _created = Match.objects.get_or_create(
                user1_id=ordered_ids[0],
                user2_id=ordered_ids[1],
                defaults={"is_active": True},
            )
            if not match.is_active:
                match.is_active = True
                match.save(update_fields=["is_active"])
            self._stamp(Match, match, self.now - timedelta(days=index, hours=index))
            Follow.objects.get_or_create(follower=viewer, following=user)
            Follow.objects.get_or_create(follower=user, following=viewer)

        for index, (user, _persona) in enumerate(seeded_users[5:9], start=1):
            _, created = Like.objects.get_or_create(from_user=user, to_user=viewer)
            if created:
                likes_received += 1
            if index % 2 == 0:
                Follow.objects.get_or_create(follower=user, following=viewer)

        for index, (user, _persona) in enumerate(seeded_users[9:13], start=1):
            ProfileView.objects.get_or_create(viewer=user, viewed=viewer)
            ProfileView.objects.get_or_create(viewer=viewer, viewed=user)
            Follow.objects.get_or_create(follower=viewer, following=user)

        return {
            "viewer_follows": Follow.objects.filter(follower=viewer, following_id__in=demo_user_ids).count(),
            "likes_received": Like.objects.filter(from_user_id__in=demo_user_ids, to_user=viewer).count(),
            "matches": Match.objects.filter(
                Q(user1=viewer, user2_id__in=demo_user_ids)
                | Q(user2=viewer, user1_id__in=demo_user_ids)
            ).count(),
        }

    def _seed_home_feed(self, viewer, seeded_users):
        posts_created = 0
        comments_created = 0
        likes_created = 0

        authors = seeded_users[: min(12, len(seeded_users))]
        for author_index, (author, persona) in enumerate(authors, start=1):
            post_total = 2 if author_index <= 7 else 1
            for post_index in range(post_total):
                image_post = (author_index + post_index) % 4 != 0
                caption = self.rng.choice(
                    POST_IMAGE_CAPTIONS if image_post else POST_TEXT_ONLY_CAPTIONS
                )
                post = Post.objects.create(
                    author=author,
                    caption=caption,
                )
                if image_post:
                    image_count = 2 if author_index % 5 == 0 and post_index == 0 else 1
                    for image_order in range(image_count):
                        PostPhoto.objects.create(
                            post=post,
                            image_url=post_image_url(persona.slug, image_order),
                            order=image_order,
                        )

                created_at = self.now - timedelta(
                    hours=(author_index * 5) + (post_index * 2),
                    minutes=(author_index * 9) % 47,
                )
                self._stamp(Post, post, created_at, updated_at=created_at)
                posts_created += 1

                like_candidates = [viewer]
                other_seeded = [u for u, _ in authors if u.id != author.id]
                like_candidates.extend(other_seeded[: 2 + (author_index % 3)])
                for like_offset, like_user in enumerate(like_candidates):
                    post_like, created = PostLike.objects.get_or_create(post=post, user=like_user)
                    if not created:
                        continue
                    reaction_cycle = ["love", "fire", "wow", "laugh"]
                    post_like.reaction_type = reaction_cycle[(author_index + like_offset) % len(reaction_cycle)]
                    post_like.save(update_fields=["reaction_type"])
                    likes_created += 1

                comment_authors = [viewer]
                comment_authors.extend(other_seeded[: 1 + (author_index % 2)])
                for comment_offset, comment_author in enumerate(comment_authors):
                    comment = Comment.objects.create(
                        post=post,
                        author=comment_author,
                        text=self.rng.choice(COMMENT_LIBRARY),
                    )
                    self._stamp(
                        Comment,
                        comment,
                        created_at + timedelta(minutes=12 + (comment_offset * 6)),
                        updated_at=created_at + timedelta(minutes=12 + (comment_offset * 6)),
                    )
                    comments_created += 1

        return {
            "posts": posts_created,
            "comments": comments_created,
            "likes": likes_created,
        }

    def _seed_stories(self, viewer, seeded_users):
        stories_created = 0
        likes_created = 0
        replies_created = 0

        storytellers = seeded_users[: min(9, len(seeded_users))]
        for story_user_index, (author, persona) in enumerate(storytellers, start=1):
            story_total = 2 if story_user_index <= 3 else 1
            for story_index in range(story_total):
                created_at = self.now - timedelta(hours=story_user_index * 2, minutes=story_index * 17)
                story = Story.objects.create(
                    author=author,
                    image_url=story_image_url(persona.slug, story_index),
                    caption=self.rng.choice(STORY_CAPTIONS),
                    expires_at=created_at + timedelta(hours=24),
                )
                self._stamp(Story, story, created_at)
                stories_created += 1

                if story_user_index <= 4:
                    StoryView.objects.get_or_create(story=story, viewer=viewer)
                    story_like, created = StoryLike.objects.get_or_create(story=story, user=viewer)
                    if created:
                        likes_created += 1
                    reply = StoryReply.objects.create(
                        story=story,
                        author=viewer,
                        text=f"Okay but this whole vibe is clean {story_user_index}",
                    )
                    self._stamp(
                        StoryReply,
                        reply,
                        created_at + timedelta(minutes=25),
                    )
                    replies_created += 1

        return {
            "stories": stories_created,
            "likes": likes_created,
            "replies": replies_created,
        }

    def _seed_chat(self, viewer, seeded_users):
        threads_created = 0
        messages_created = 0
        requests_created = 0

        viewer_name = (
            getattr(getattr(viewer, "profile", None), "full_name", None)
            or viewer.username
            or "there"
        )

        thread_users = seeded_users[: min(6, len(seeded_users))]
        for thread_index, (other, persona) in enumerate(thread_users, start=1):
            ordered_ids = sorted([str(viewer.id), str(other.id)])
            match, created = Match.objects.get_or_create(
                user1_id=ordered_ids[0],
                user2_id=ordered_ids[1],
                defaults={"is_active": True},
            )
            if not match.is_active:
                match.is_active = True
                match.save(update_fields=["is_active"])
            if created:
                threads_created += 1

            base_time = self.now - timedelta(days=thread_index - 1, hours=thread_index * 3)
            self._stamp(Match, match, base_time)

            script = [
                (
                    other,
                    f"Hey {viewer_name.split(' ', 1)[0]}, {self.rng.choice(MESSAGE_PROMPTS)}",
                ),
                (
                    viewer,
                    "Depends on the day honestly 😅 but I usually end up around campus pretty late.",
                ),
                (
                    other,
                    f"Same. {persona.major} has been stealing my evenings lately.",
                ),
                (
                    viewer,
                    "That sounds very real. At least we're all surviving together.",
                ),
                (
                    other,
                    "We definitely deserve a reward after this week.",
                ),
            ]

            if thread_index % 2 == 0:
                script.append(
                    (
                        viewer,
                        "I'm claiming coffee or fries as that reward, no debate.",
                    )
                )
            else:
                script.append(
                    (
                        other,
                        "Let's compare schedules later and make that happen.",
                    )
                )

            for message_offset, (sender, content) in enumerate(script):
                created_at = base_time + timedelta(minutes=message_offset * 18)
                other_sent = sender.id == other.id
                last_incoming_unread = (
                    other_sent
                    and message_offset == len(script) - 1
                    and thread_index <= 3
                )

                message = Message.objects.create(
                    match=match,
                    sender=sender,
                    content=content,
                    message_type="text",
                    is_read=not last_incoming_unread,
                    delivered_at=created_at + timedelta(minutes=1),
                    read_at=None if last_incoming_unread else created_at + timedelta(minutes=4),
                )
                self._stamp(
                    Message,
                    message,
                    created_at,
                    delivered_at=created_at + timedelta(minutes=1),
                    read_at=None if last_incoming_unread else created_at + timedelta(minutes=4),
                    is_read=not last_incoming_unread,
                )
                messages_created += 1

        for request_index, (other, _persona) in enumerate(
            seeded_users[6:9],
            start=1,
        ):
            request = MessageRequest.objects.create(
                sender=other,
                recipient=viewer,
                content=self.rng.choice(MESSAGE_REQUEST_LIBRARY),
                status=MessageRequest.STATUS_PENDING,
                message_type="text",
            )
            self._stamp(
                MessageRequest,
                request,
                self.now - timedelta(hours=request_index * 5, minutes=request_index * 11),
            )
            requests_created += 1

        return {
            "threads": Match.objects.filter(Q(user1=viewer) | Q(user2=viewer)).count(),
            "messages": messages_created,
            "requests": requests_created,
        }

    def _seed_notifications(self, viewer, seeded_users):
        total = 0
        profile_likes = 0
        profile_visits = 0
        matches_count = 0
        message_count = 0
        request_count = 0
        story_like_count = 0

        def create_notification(
            *,
            actor,
            notification_type: str,
            created_at,
            is_read: bool,
            metadata: dict | None = None,
        ):
            notification = Notification.objects.create(
                recipient=viewer,
                actor=actor,
                notification_type=notification_type,
                metadata=metadata or {},
                is_read=is_read,
            )
            self._stamp(
                Notification,
                notification,
                created_at,
                is_read=is_read,
            )
            return notification

        profile_like_users = seeded_users[5:9]
        profile_like_schedule = [
            (timedelta(minutes=18), False),
            (timedelta(hours=6, minutes=25), False),
            (timedelta(days=1, hours=2), True),
            (timedelta(days=3, hours=4), True),
        ]
        for (actor, _persona), (offset, is_read) in zip(
            profile_like_users,
            profile_like_schedule,
        ):
            create_notification(
                actor=actor,
                notification_type="profile_like",
                created_at=self.now - offset,
                is_read=is_read,
            )
            total += 1
            profile_likes += 1

        visit_lines = [
            "viewed your profile",
            "checked out your profile",
            "came across your profile again",
        ]
        profile_visit_schedule = [
            (timedelta(hours=14), False),
            (timedelta(days=2, hours=1), True),
            (timedelta(days=5, hours=6), True),
        ]
        for index, ((actor, _persona), (offset, is_read)) in enumerate(
            zip(seeded_users[9:12], profile_visit_schedule),
            start=1,
        ):
            create_notification(
                actor=actor,
                notification_type="profile_visit",
                created_at=self.now - offset,
                is_read=is_read,
                metadata={"teaser_line": visit_lines[(index - 1) % len(visit_lines)]},
            )
            total += 1
            profile_visits += 1

        viewer_matches = list(
            Match.objects.filter(Q(user1=viewer) | Q(user2=viewer))
            .order_by("-created_at")
            .select_related("user1__profile", "user2__profile")[:2]
        )
        match_schedule = [
            (timedelta(hours=20), False),
            (timedelta(days=4, hours=3), True),
        ]
        for index, match in enumerate(viewer_matches, start=1):
            actor = match.user2 if match.user1_id == viewer.id else match.user1
            offset, is_read = match_schedule[min(index - 1, len(match_schedule) - 1)]
            create_notification(
                actor=actor,
                notification_type="new_match",
                created_at=self.now - offset,
                is_read=is_read,
                metadata={"match_id": str(match.id)},
            )
            total += 1
            matches_count += 1

        latest_messages = list(
            Message.objects.filter(match__in=viewer_matches, sender__is_demo_seed=True)
            .order_by("-created_at")[:3]
        )
        message_offsets = [
            timedelta(minutes=9),
            timedelta(hours=1, minutes=12),
            timedelta(hours=21),
        ]
        for index, message in enumerate(latest_messages, start=1):
            offset = message_offsets[min(index - 1, len(message_offsets) - 1)]
            is_read = index == len(latest_messages)
            create_notification(
                actor=message.sender,
                notification_type="message",
                created_at=max(message.created_at + timedelta(minutes=1), self.now - offset),
                is_read=is_read,
                metadata={
                    "match_id": str(message.match_id),
                    "message_id": str(message.id),
                    "preview": message.content[:80],
                },
            )
            total += 1
            message_count += 1

        pending_requests = list(
            MessageRequest.objects.filter(
                recipient=viewer,
                sender__is_demo_seed=True,
                status=MessageRequest.STATUS_PENDING,
            ).order_by("-created_at")[:3]
        )
        request_schedule = [
            (timedelta(minutes=42), False),
            (timedelta(hours=8, minutes=10), False),
            (timedelta(days=1, hours=7), True),
        ]
        for index, request in enumerate(pending_requests, start=1):
            offset, is_read = request_schedule[min(index - 1, len(request_schedule) - 1)]
            create_notification(
                actor=request.sender,
                notification_type="message_request",
                created_at=max(request.created_at + timedelta(minutes=1), self.now - offset),
                is_read=is_read,
                metadata={
                    "request_id": str(request.id),
                    "preview": request.content[:80],
                },
            )
            total += 1
            request_count += 1

        active_viewer_story = (
            Story.objects.filter(author=viewer, expires_at__gt=self.now)
            .order_by("-created_at")
            .first()
        )
        if active_viewer_story is None:
            active_viewer_story = Story.objects.create(
                author=viewer,
                image_url=story_image_url("viewer-notification", 0),
                caption="Just a little status for notification testing",
                expires_at=self.now + timedelta(hours=20),
            )
            self._stamp(
                Story,
                active_viewer_story,
                self.now - timedelta(hours=5),
                expires_at=self.now + timedelta(hours=20),
            )

        story_like_users = seeded_users[2:4]
        story_like_schedule = [
            (timedelta(hours=2, minutes=18), False),
            (timedelta(days=1, hours=4), True),
        ]
        for index, (actor, _persona) in enumerate(story_like_users, start=1):
            StoryLike.objects.get_or_create(story=active_viewer_story, user=actor)
            offset, is_read = story_like_schedule[min(index - 1, len(story_like_schedule) - 1)]
            create_notification(
                actor=actor,
                notification_type="story_liked",
                created_at=self.now - offset,
                is_read=is_read,
                metadata={
                    "story_id": str(active_viewer_story.id),
                    "status_owner_id": str(viewer.id),
                    "liker_user_id": str(actor.id),
                    "story_index": 0,
                },
            )
            total += 1
            story_like_count += 1

        return {
            "total": total,
            "profile_likes": profile_likes,
            "profile_visits": profile_visits,
            "matches": matches_count,
            "messages": message_count,
            "requests": request_count,
            "story_likes": story_like_count,
        }
