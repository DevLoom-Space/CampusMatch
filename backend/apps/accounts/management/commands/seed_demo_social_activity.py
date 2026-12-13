from __future__ import annotations

import hashlib
import json
import uuid
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.files.storage import default_storage
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from accounts.management.commands.seed_demo_data import (
    DEMO_BATCH,
    DEMO_STORAGE_PREFIX,
    PREMIUM_TEST_EMAIL,
    _media_name_from_url,
)
from accounts.models import Notification
from chat.models import (
    ChatInboxPreference,
    Message,
    MessageReaction,
    MessageRequest,
)
from discovery.models import Follow, Like
from matches.models import Match
from payments.utils import has_active_premium
from posts.models import (
    Comment,
    CommentLike,
    Post,
    PostFeedPreference,
    PostLike,
    PostPhoto,
    SavedPost,
)
from profiles.models import Photo
from profiles.media import get_valid_media_url
from stories.models import (
    Story,
    StoryAudience,
    StoryLike,
    StoryReply,
    StoryView,
)

User = get_user_model()
SEEDER_NAMESPACE = uuid.UUID("f5bdde18-34b6-4f4f-9f2f-62f69ed29ad4")
POST_AUTHOR_COUNT = 20
POSTS_PER_AUTHOR = 2
STORY_AUTHOR_COUNT = 25
POST_LIKE_ACTOR_COUNT = 5
POST_COMMENT_COUNT = 2
STORY_VIEW_ACTOR_COUNT = 2

POST_CAPTIONS = (
    "Found a quiet corner to revise before the afternoon lecture.",
    "A campus walk and a good playlist were exactly what today needed.",
    "Our group project finally came together over tea and too many notes.",
    "Trying a new lunch spot between classes. Would come back.",
    "The best study breaks are the ones that turn into proper conversations.",
    "A little colour from the art club pop-up this afternoon.",
    "Library session, big water bottle, and one chapter at a time.",
    "Spontaneous five-a-side after lectures. We need a rematch.",
    "Sharing a few moments from the student culture evening.",
    "Weekend plan: make something new, then find somewhere nice to eat.",
    "The view on the walk back from campus never gets old.",
    "Learning to take breaks before the deadline, not after it.",
    "A small win: finally finished the reading list for this week.",
    "Good music, familiar faces, and a very long campus afternoon.",
    "Trying to get better at taking photos instead of just saving ideas.",
    "Coffee with course mates turned into our best brainstorming session.",
    "A relaxed afternoon catching up with friends after a busy week.",
    "Made time for a run before the day got away from me.",
    "The campus gardens are a lovely place to reset between classes.",
    "A new recipe, a shared table, and no one checking the time.",
)

COMMENT_TEXTS = (
    "This looks like such a good afternoon.",
    "Adding this spot to my list for next week.",
    "The campus energy in this photo is everything.",
    "That sounds like a perfect study break.",
    "Would definitely join for the rematch.",
    "Love seeing everyone get involved.",
    "A good reminder to slow down a little.",
    "This is making me hungry already.",
)

STORY_CAPTIONS = (
    "Quick break before the next class.",
    "A little campus colour today.",
    "Study session in progress.",
    "Found a new favourite lunch spot.",
    "After-class walk with friends.",
    "Making something for the weekend.",
    "The playlist for today's revision.",
    "Small wins count too.",
    "A sunny moment between lectures.",
    "Taking the scenic route home.",
    "Today's view from the library steps.",
    "Good company after a busy week.",
    "Trying something new this afternoon.",
    "A calm start to a full day.",
    "The best conversations happen on the walk back.",
    "One more page, then a proper break.",
    "Campus was extra lively this evening.",
    "Sharing a little everyday joy.",
    "Fresh air before getting back to work.",
    "A good day to be outside.",
    "Getting ready for the student showcase.",
    "A snack run with the course group.",
    "Quiet moments are underrated.",
    "Making time for a favourite hobby.",
    "Wrapping up the day with good music.",
)

CHAT_EXCHANGES = (
    "Hey, how did your afternoon lecture go?",
    "Pretty well, thanks! We finally finished the group presentation.",
    "Nice work. Hope you get a chance to relax this evening.",
)


def _record_id(record_type: str, *parts) -> uuid.UUID:
    key = "|".join(
        (DEMO_BATCH, "social_activity_v1", record_type, *(str(p) for p in parts))
    )
    return uuid.uuid5(SEEDER_NAMESPACE, key)


def _is_batch_user(user) -> bool:
    return bool(user and user.is_demo_seed and user.demo_seed_batch == DEMO_BATCH)


def _notification_details(kind, target_id, actor_id):
    kind_to_type = {
        "post_like": "post_like",
        "story_like": "story_liked",
        "feed_follow": "started_following",
    }
    notification_type = kind_to_type[kind]
    if kind == "post_like":
        delivery_key = f"post_like:{target_id}:{actor_id}"
        target_metadata = {"post_id": str(target_id)}
    elif kind == "story_like":
        delivery_key = f"story_liked:{target_id}:{actor_id}"
        target_metadata = {"story_id": str(target_id)}
    else:
        delivery_key = f"follow:{target_id}:{actor_id}"
        target_metadata = {"follower_id": str(actor_id)}

    return notification_type, delivery_key, target_metadata


def _seeded_content_fingerprint(kind, target):
    if kind == "post_like":
        content = {
            "author_id": str(target.author_id),
            "caption": target.caption,
            "video_url": target.video_url,
            "photos": [
                {
                    "id": str(photo.pk),
                    "image_url": photo.image_url,
                    "order": photo.order,
                }
                for photo in target.photos.order_by("id")
            ],
        }
    elif kind == "story_like":
        content = {
            "author_id": str(target.author_id),
            "caption": target.caption,
            "image_url": target.image_url,
            "video_url": target.video_url,
        }
    else:
        return None

    encoded_content = json.dumps(
        content,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=True,
    ).encode("utf-8")
    return hashlib.sha256(encoded_content).hexdigest()


class Command(BaseCommand):
    help = "Seed or remove batch-scoped fictional social activity."

    def add_arguments(self, parser):
        parser.add_argument(
            "--remove-demo-social",
            action="store_true",
            help="Remove only social records owned by this command.",
        )

    def handle(self, *args, **options):
        if args:
            raise CommandError("This command does not accept positional arguments.")

        if options["remove_demo_social"]:
            self._remove_demo_social()
        else:
            self._seed_demo_social()

    def _demo_users(self):
        return list(
            User.objects.filter(
                is_demo_seed=True,
                demo_seed_batch=DEMO_BATCH,
                email__endswith="@demo.campusmatch.test",
            ).order_by("email", "id")
        )

    def _premium_user(self, required=True):
        user = User.objects.filter(email__iexact=PREMIUM_TEST_EMAIL).first()
        if required and (
            not user or not user.is_active or not has_active_premium(user)
        ):
            raise CommandError(
                f"The active premium test account {PREMIUM_TEST_EMAIL} is required."
            )
        return user

    def _portrait_urls(self, demo_users):
        urls = {}
        photos = (
            Photo.objects.filter(
                profile__user_id__in=[user.pk for user in demo_users],
                is_primary=True,
            )
            .select_related("profile", "profile__user")
            .order_by("profile__user__email", "created_at", "id")
        )
        for photo in photos:
            user_id = photo.profile.user_id
            if user_id in urls:
                continue
            storage_name = _media_name_from_url(photo.image_url)
            if (
                storage_name
                and storage_name.startswith(DEMO_STORAGE_PREFIX)
                and default_storage.exists(storage_name)
            ):
                validated_url = get_valid_media_url(photo.image_url)
                if validated_url:
                    urls[user_id] = validated_url
        return urls

    def _select_post_authors(self, demo_users, portrait_urls, premium):
        expected_post_ids = {
            _record_id("post", user.pk, index)
            for user in demo_users
            for index in range(POSTS_PER_AUTHOR)
        }
        existing_posts = Post.objects.filter(id__in=expected_post_ids)
        existing_author_ids = set()
        for post in existing_posts.select_related("author"):
            if not _is_batch_user(post.author):
                raise CommandError(
                    "A deterministic demo post ID is already owned by a non-demo account."
                )
            existing_author_ids.add(post.author_id)

        selected = [
            user
            for user in demo_users
            if user.pk in existing_author_ids and user.pk in portrait_urls
        ][:POST_AUTHOR_COUNT]
        selected_ids = {user.pk for user in selected}

        muted_ids = set(
            PostFeedPreference.objects.filter(
                user=premium,
                preference_type=PostFeedPreference.PREFERENCE_MUTE_AUTHOR,
            ).values_list("author_id", flat=True)
        )
        outgoing_follow_ids = set(
            Follow.objects.filter(follower=premium).values_list(
                "following_id", flat=True
            )
        )
        outgoing_like_ids = set(
            Like.objects.filter(from_user=premium).values_list("to_user_id", flat=True)
        )
        matched_ids = set()
        for user1_id, user2_id in Match.objects.filter(
            Q(user1=premium) | Q(user2=premium)
        ).values_list("user1_id", "user2_id"):
            matched_ids.add(user2_id if user1_id == premium.pk else user1_id)
        reverse_follow_ids = set(
            Follow.objects.filter(following=premium).values_list(
                "follower_id", flat=True
            )
        )

        for user in demo_users:
            if len(selected) >= POST_AUTHOR_COUNT:
                break
            if user.pk in selected_ids or user.pk not in portrait_urls:
                continue
            already_eligible = (
                user.pk in outgoing_follow_ids
                or user.pk in outgoing_like_ids
                or user.pk in matched_ids
            )
            if user.pk in muted_ids:
                continue
            if not already_eligible and user.pk in reverse_follow_ids:
                continue
            selected.append(user)
            selected_ids.add(user.pk)

        visible_authors = [user for user in selected if user.pk not in muted_ids]
        if len(selected) < POST_AUTHOR_COUNT:
            raise CommandError(
                f"Need {POST_AUTHOR_COUNT} demo authors with validated portraits and "
                "safe Home-feed eligibility; fewer are available."
            )
        if not visible_authors:
            raise CommandError(
                "All selected demo post authors are muted in the premium account's feed."
            )
        return (
            selected,
            muted_ids,
            outgoing_follow_ids,
            outgoing_like_ids,
            matched_ids,
            reverse_follow_ids,
        )

    def _ensure_feed_relationships(
        self,
        premium,
        authors,
        muted_ids,
        outgoing_follow_ids,
        outgoing_like_ids,
        matched_ids,
        reverse_follow_ids,
    ):
        new_follows = []
        skipped_reverse_follow_ids = []
        for author in authors:
            if author.pk in muted_ids:
                continue
            follow_id = _record_id("feed_follow", premium.pk, author.pk)
            if author.pk in outgoing_follow_ids:
                existing_follow = Follow.objects.filter(
                    follower=premium,
                    following=author,
                ).first()
                if existing_follow and existing_follow.pk == follow_id:
                    self._create_demo_notification(
                        "feed_follow", author, premium, author
                    )
                continue
            if author.pk in outgoing_like_ids or author.pk in matched_ids:
                continue
            if author.pk in reverse_follow_ids:
                skipped_reverse_follow_ids.append(author.pk)
                continue

            existing_follow = Follow.objects.filter(pk=follow_id).first()
            if existing_follow:
                if (
                    existing_follow.follower_id != premium.pk
                    or existing_follow.following_id != author.pk
                ):
                    raise CommandError(
                        f"Deterministic follow {follow_id} conflicts with existing data."
                    )
                self._create_demo_notification("feed_follow", author, premium, author)
                continue
            if Follow.objects.filter(follower=premium, following=author).exists():
                continue

            new_follows.append(Follow(id=follow_id, follower=premium, following=author))

        if new_follows:
            Follow.objects.bulk_create(new_follows)
            for follow in new_follows:
                self._create_demo_notification(
                    "feed_follow", follow.following, follow.follower, follow.following
                )
        return [
            follow.following_id for follow in new_follows
        ], skipped_reverse_follow_ids

    def _create_demo_notification(
        self, kind, target, actor, recipient, content_fingerprint=None
    ):
        target_id = str(target.pk)
        actor_id = str(actor.pk)
        notification_type, delivery_key, target_metadata = _notification_details(
            kind, target_id, actor_id
        )
        notification_id = _record_id("notification", kind, target_id, actor_id)
        metadata = {
            **target_metadata,
            "actor_name": (
                getattr(getattr(actor, "profile", None), "full_name", "")
                or actor.username
            ),
            "demo_seed_batch": DEMO_BATCH,
            "demo_seed_notification_kind": kind,
            "demo_seed_target_id": target_id,
            "demo_seed_actor_id": actor_id,
        }
        if content_fingerprint:
            metadata["demo_seed_content_sha256"] = content_fingerprint

        existing_delivery = Notification.objects.filter(
            recipient=recipient,
            delivery_key=delivery_key,
        ).first()
        if existing_delivery and existing_delivery.pk != notification_id:
            return

        notification, _ = Notification.objects.get_or_create(
            id=notification_id,
            defaults={
                "recipient": recipient,
                "actor": actor,
                "notification_type": notification_type,
                "delivery_channels": [Notification.CHANNEL_IN_APP],
                "delivery_key": delivery_key,
                "metadata": metadata,
            },
        )
        if not self._is_owned_notification(notification, kind, target_id):
            raise CommandError(
                f"Deterministic {kind} notification {notification_id} conflicts with existing data."
            )

    def _is_owned_notification(self, notification, kind, target_id):
        metadata = notification.metadata or {}
        actor_id = metadata.get("demo_seed_actor_id")
        if not actor_id:
            return False
        notification_type, delivery_key, target_metadata = _notification_details(
            kind, str(target_id), str(actor_id)
        )
        return bool(
            notification.pk
            == _record_id("notification", kind, str(target_id), str(actor_id))
            and notification.notification_type == notification_type
            and notification.delivery_key == delivery_key
            and metadata.get("demo_seed_batch") == DEMO_BATCH
            and metadata.get("demo_seed_notification_kind") == kind
            and metadata.get("demo_seed_target_id") == str(target_id)
            and all(
                metadata.get(key) == value for key, value in target_metadata.items()
            )
        )

    def _delete_owned_notifications(self, kind, target_id):
        notification_type, _, target_metadata = _notification_details(
            kind, str(target_id), ""
        )
        filters = {"notification_type": notification_type}
        if kind == "feed_follow":
            filters["recipient_id"] = target_id
        else:
            target_key = next(iter(target_metadata))
            filters[f"metadata__{target_key}"] = str(target_id)

        owned_ids = [
            notification.pk
            for notification in Notification.objects.filter(**filters)
            if self._is_owned_notification(notification, kind, target_id)
        ]
        deleted, _ = Notification.objects.filter(pk__in=owned_ids).delete()
        return deleted

    def _remove_orphaned_owned_notifications(self):
        removed = 0
        candidates = Notification.objects.filter(metadata__demo_seed_batch=DEMO_BATCH)
        for notification in candidates:
            metadata = notification.metadata or {}
            kind = metadata.get("demo_seed_notification_kind")
            if kind in {"post_like", "story_like"}:
                target_id = metadata.get("demo_seed_target_id")
                if not target_id:
                    continue
                target_model = Post if kind == "post_like" else Story
                if target_model.objects.filter(pk=target_id).exists():
                    continue
            elif kind == "feed_follow":
                target_id = notification.recipient_id
                actor_id = metadata.get("demo_seed_actor_id")
                if not actor_id:
                    continue
                follow_id = _record_id("feed_follow", actor_id, target_id)
                if Follow.objects.filter(
                    pk=follow_id,
                    follower_id=actor_id,
                    following_id=target_id,
                ).exists():
                    continue
            else:
                continue

            if self._is_owned_notification(notification, kind, target_id):
                notification.delete()
                removed += 1
        return removed

    def _has_genuine_target_notification(self, kind, target_id):
        _, _, target_metadata = _notification_details(kind, str(target_id), "")
        target_key = next(iter(target_metadata))
        return any(
            not self._is_owned_notification(notification, kind, target_id)
            for notification in Notification.objects.filter(
                **{f"metadata__{target_key}": str(target_id)}
            )
        )

    def _has_original_seeded_content(self, kind, target):
        target_id = str(target.pk)
        notification_type, _, target_metadata = _notification_details(
            kind, target_id, ""
        )
        target_key = next(iter(target_metadata))
        notifications = Notification.objects.filter(
            notification_type=notification_type,
            metadata__demo_seed_batch=DEMO_BATCH,
            metadata__demo_seed_notification_kind=kind,
            metadata__demo_seed_target_id=target_id,
            **{f"metadata__{target_key}": target_id},
        )
        owned_notifications = [
            notification
            for notification in notifications
            if self._is_owned_notification(notification, kind, target_id)
        ]
        fingerprints = [
            (notification.metadata or {}).get("demo_seed_content_sha256")
            for notification in owned_notifications
        ]
        if (
            not fingerprints
            or any(not fingerprint for fingerprint in fingerprints)
            or len(set(fingerprints)) != 1
        ):
            return False
        return fingerprints[0] == _seeded_content_fingerprint(kind, target)

    def _seed_posts(self, authors, portrait_urls, demo_users, now):
        created_posts = 0
        created_photos = 0
        pending_likes = []
        like_notification_events = []
        pending_comments = []
        for author_index, author in enumerate(authors):
            for slot in range(POSTS_PER_AUTHOR):
                post_number = author_index * POSTS_PER_AUTHOR + slot
                post_id = _record_id("post", author.pk, slot)
                created_at = now - timedelta(
                    days=post_number % 7,
                    hours=(post_number * 3) % 12,
                    minutes=(post_number * 11) % 60,
                )
                post, post_created = Post.objects.get_or_create(
                    id=post_id,
                    defaults={
                        "author": author,
                        "caption": POST_CAPTIONS[post_number % len(POST_CAPTIONS)],
                    },
                )
                if post.author_id != author.pk:
                    raise CommandError(
                        f"Deterministic post {post_id} has a different author."
                    )
                if post_created:
                    Post.objects.filter(pk=post.pk).update(
                        created_at=created_at,
                        updated_at=created_at,
                    )
                    created_posts += 1

                photo_id = _record_id("post_photo", post_id, 0)
                photo, photo_created = PostPhoto.objects.get_or_create(
                    id=photo_id,
                    defaults={
                        "post": post,
                        "image_url": portrait_urls[author.pk],
                        "order": 0,
                    },
                )
                if (
                    photo.post_id != post.pk
                    or photo.image_url != portrait_urls[author.pk]
                ):
                    raise CommandError(
                        f"Deterministic photo {photo_id} conflicts with existing data."
                    )
                created_photos += int(photo_created)
                content_fingerprint = (
                    _seeded_content_fingerprint("post_like", post)
                    if post_created
                    else None
                )

                actors = self._actors_for(
                    demo_users, author, post_number, POST_LIKE_ACTOR_COUNT
                )
                for actor_index, actor in enumerate(actors):
                    like_id = _record_id("post_like", post_id, actor.pk)
                    like = PostLike.objects.filter(pk=like_id).first()
                    if like:
                        if like.post_id != post.pk or like.user_id != actor.pk:
                            raise CommandError(
                                f"Deterministic post like {like_id} conflicts with existing data."
                            )
                        like_notification_events.append(
                            (post, actor, content_fingerprint)
                        )
                        continue
                    if PostLike.objects.filter(post=post, user=actor).exists():
                        continue
                    pending_likes.append(
                        PostLike(
                            id=like_id,
                            post=post,
                            user=actor,
                            reaction_type=PostLike.REACTION_CHOICES[
                                (post_number + actor_index)
                                % len(PostLike.REACTION_CHOICES)
                            ][0],
                        )
                    )
                    like_notification_events.append((post, actor, content_fingerprint))

                comment_actors = self._actors_for(
                    demo_users, author, post_number + 7, POST_COMMENT_COUNT
                )
                for comment_index, actor in enumerate(comment_actors):
                    comment_id = _record_id("comment", post_id, comment_index)
                    comment = Comment.objects.filter(pk=comment_id).first()
                    comment_text = COMMENT_TEXTS[
                        (post_number + comment_index) % len(COMMENT_TEXTS)
                    ]
                    if comment and (
                        comment.post_id != post.pk
                        or comment.author_id != actor.pk
                        or comment.text != comment_text
                    ):
                        raise CommandError(
                            f"Deterministic comment {comment_id} conflicts with existing data."
                        )
                    if not comment:
                        comment_at = created_at + timedelta(minutes=15 + comment_index)
                        pending_comments.append(
                            Comment(
                                id=comment_id,
                                post=post,
                                author=actor,
                                text=comment_text,
                                created_at=comment_at,
                                updated_at=comment_at,
                            )
                        )
        if pending_likes:
            PostLike.objects.bulk_create(pending_likes)
        for post, actor, content_fingerprint in like_notification_events:
            self._create_demo_notification(
                "post_like",
                post,
                actor,
                post.author,
                content_fingerprint=content_fingerprint,
            )
        if pending_comments:
            # The existing comment notification receiver reads a nonexistent field.
            Comment.objects.bulk_create(pending_comments)
        return created_posts, created_photos, len(pending_likes), len(pending_comments)

    def _actors_for(self, users, author, offset, count):
        candidates = [user for user in users if user.pk != author.pk]
        if not candidates:
            return []
        start = offset % len(candidates)
        ordered = candidates[start:] + candidates[:start]
        return ordered[: min(count, len(ordered))]

    def _seed_stories(self, authors, portrait_urls, demo_users, now):
        created_stories = 0
        created_views = 0
        pending_likes = []
        like_notification_events = []
        stories_to_reconcile = []
        for story_index, author in enumerate(authors):
            story_id = _record_id("story", author.pk, 0)
            story, created = Story.objects.get_or_create(
                id=story_id,
                defaults={
                    "author": author,
                    "image_url": portrait_urls[author.pk],
                    "caption": STORY_CAPTIONS[story_index % len(STORY_CAPTIONS)],
                    "expires_at": now + timedelta(hours=24),
                },
            )
            if (
                story.author_id != author.pk
                or story.image_url != portrait_urls[author.pk]
            ):
                raise CommandError(
                    f"Deterministic story {story_id} conflicts with existing data."
                )
            created_stories += int(created)
            content_fingerprint = (
                _seeded_content_fingerprint("story_like", story) if created else None
            )
            if not created and story.expires_at <= now:
                refreshed_expiry = now + timedelta(hours=24)
                Story.objects.filter(pk=story.pk).update(
                    created_at=now,
                    expires_at=refreshed_expiry,
                )
                story.created_at = now
                story.expires_at = refreshed_expiry
            stories_to_reconcile.append(story)
            actors = self._actors_for(
                demo_users, author, story_index * 3, STORY_VIEW_ACTOR_COUNT + 1
            )
            for actor_index, actor in enumerate(actors):
                view_id = _record_id("story_view", story_id, actor.pk)
                _, view_created = StoryView.objects.get_or_create(
                    story=story,
                    viewer=actor,
                    defaults={"id": view_id},
                )
                created_views += int(view_created)
                if actor_index == STORY_VIEW_ACTOR_COUNT:
                    like_id = _record_id("story_like", story_id, actor.pk)
                    like = StoryLike.objects.filter(pk=like_id).first()
                    if like:
                        if like.story_id != story.pk or like.user_id != actor.pk:
                            raise CommandError(
                                f"Deterministic story like {like_id} conflicts with existing data."
                            )
                        like_notification_events.append(
                            (story, actor, content_fingerprint)
                        )
                    elif not StoryLike.objects.filter(story=story, user=actor).exists():
                        pending_likes.append(
                            StoryLike(id=like_id, story=story, user=actor)
                        )
                        like_notification_events.append(
                            (story, actor, content_fingerprint)
                        )

        if pending_likes:
            StoryLike.objects.bulk_create(pending_likes)
        for story, actor, content_fingerprint in like_notification_events:
            self._create_demo_notification(
                "story_like",
                story,
                actor,
                story.author,
                content_fingerprint=content_fingerprint,
            )
        for story in stories_to_reconcile:
            self._reconcile_story_state(story)

        return created_stories, created_views, len(pending_likes)

    def _reconcile_story_state(self, story):
        views = dict(
            StoryView.objects.filter(story=story).values_list("viewer_id", "viewed_at")
        )
        likes = dict(
            StoryLike.objects.filter(story=story).values_list("user_id", "created_at")
        )
        for actor_id in views.keys() | likes.keys():
            viewed_at = views.get(actor_id)
            liked_at = likes.get(actor_id)
            interactions = [
                timestamp for timestamp in (viewed_at, liked_at) if timestamp
            ]
            StoryAudience.objects.update_or_create(
                story=story,
                viewer_id=actor_id,
                defaults={
                    "has_viewed": viewed_at is not None,
                    "viewed_at": viewed_at,
                    "has_liked": liked_at is not None,
                    "liked_at": liked_at,
                    "last_interaction_at": max(interactions, default=story.created_at),
                },
            )

        Story.objects.filter(pk=story.pk).update(
            likes_count_cached=len(likes),
            replies_count_cached=StoryReply.objects.filter(story=story).count(),
            audience_count_cached=StoryAudience.objects.filter(story=story)
            .exclude(viewer_id=story.author_id)
            .count(),
        )

    def _seed_chats(self, premium, demo_users, now):
        demo_by_id = {user.pk: user for user in demo_users}
        active_matches = (
            Match.objects.filter(
                is_active=True,
            )
            .filter(Q(user1=premium) | Q(user2=premium))
            .order_by("created_at", "id")
        )
        seeded_conversations = 0
        created_messages = 0
        skipped = []
        batch_match_count = 0

        from chat.views import _can_send_message

        for match in active_matches:
            other_id = (
                match.user2_id if match.user1_id == premium.pk else match.user1_id
            )
            other = demo_by_id.get(other_id)
            if not other:
                continue
            batch_match_count += 1
            if ChatInboxPreference.objects.filter(
                user=premium, match=match, is_deleted=True
            ).exists():
                skipped.append("premium account deleted this conversation")
                continue
            message_senders = (other, premium, other)
            existing_sent_counts = {
                other.pk: Message.objects.filter(match=match, sender=other).count(),
                premium.pk: Message.objects.filter(match=match, sender=premium).count(),
            }
            planned_sent_counts = {other.pk: 0, premium.pk: 0}
            permission_error = None
            for slot, sender in enumerate(message_senders):
                message_id = _record_id("chat_message", match.pk, slot)
                if Message.objects.filter(id=message_id, match=match).exists():
                    continue
                recipient = premium if sender.pk == other.pk else other
                allowed, reason = _can_send_message(sender, recipient, match)
                if not allowed:
                    permission_error = reason or "send permission denied"
                    break
                if (
                    not has_active_premium(sender)
                    and sender.is_verified
                    and existing_sent_counts[sender.pk] + planned_sent_counts[sender.pk]
                    >= 3
                ):
                    permission_error = (
                        "Basic verified accounts are limited to 3 messages per match."
                    )
                    break
                planned_sent_counts[sender.pk] += 1

            if permission_error:
                skipped.append(permission_error)
                continue

            match_messages_created = 0
            for slot, (sender, content) in enumerate(
                zip(message_senders, CHAT_EXCHANGES)
            ):
                message_id = _record_id("chat_message", match.pk, slot)
                message, created = Message.objects.get_or_create(
                    id=message_id,
                    defaults={
                        "match": match,
                        "sender": sender,
                        "content": content,
                        "message_type": "text",
                        "is_read": False,
                        "delivered_at": None,
                        "read_at": None,
                    },
                )
                if message.match_id != match.pk or message.sender_id != sender.pk:
                    raise CommandError(
                        f"Deterministic message {message_id} conflicts with existing data."
                    )
                if created:
                    Message.objects.filter(pk=message.pk).update(
                        created_at=now
                        - timedelta(minutes=(len(CHAT_EXCHANGES) - slot) * 4)
                    )
                    created_messages += 1
                    match_messages_created += 1
            if match_messages_created:
                seeded_conversations += 1

        if not batch_match_count:
            skipped.append("no active match with a demo-batch account")
        elif not seeded_conversations and not skipped:
            skipped.append("no active demo match passed chat send permissions")
        return seeded_conversations, created_messages, sorted(set(skipped))

    def _seed_demo_social(self):
        demo_users = self._demo_users()
        if len(demo_users) < STORY_AUTHOR_COUNT:
            raise CommandError(
                f"At least {STORY_AUTHOR_COUNT} users in batch {DEMO_BATCH} are required."
            )
        premium = self._premium_user()
        portrait_urls = self._portrait_urls(demo_users)
        (
            post_authors,
            muted_ids,
            outgoing_follow_ids,
            outgoing_like_ids,
            matched_ids,
            reverse_follow_ids,
        ) = self._select_post_authors(demo_users, portrait_urls, premium)
        story_authors = [user for user in demo_users if user.pk in portrait_urls][
            :STORY_AUTHOR_COUNT
        ]
        if len(story_authors) < STORY_AUTHOR_COUNT:
            raise CommandError(
                f"At least {STORY_AUTHOR_COUNT} validated demo portrait files are required."
            )

        now = timezone.now()
        with transaction.atomic():
            new_follow_ids, skipped_follow_ids = self._ensure_feed_relationships(
                premium,
                post_authors,
                muted_ids,
                outgoing_follow_ids,
                outgoing_like_ids,
                matched_ids,
                reverse_follow_ids,
            )
            post_counts = self._seed_posts(post_authors, portrait_urls, demo_users, now)
            story_counts = self._seed_stories(
                story_authors, portrait_urls, demo_users, now
            )
            chat_counts = self._seed_chats(premium, demo_users, now)
            self._schedule_follow_cache_invalidation(premium.pk, new_follow_ids)

        self.stdout.write(self.style.SUCCESS("Demo social activity is ready."))
        self.stdout.write(f"Posts created: {post_counts[0]}.")
        self.stdout.write(f"Post photos created: {post_counts[1]}.")
        self.stdout.write(
            f"Post likes/comments created: {post_counts[2]}/{post_counts[3]}."
        )
        self.stdout.write(f"Feed relationships established: {len(new_follow_ids)}.")
        if skipped_follow_ids:
            self.stdout.write(
                f"Feed relationships skipped to avoid an implicit mutual follow: "
                f"{len(skipped_follow_ids)}."
            )
        self.stdout.write(
            f"Stories created: {story_counts[0]} "
            f"(demo views/likes: {story_counts[1]}/{story_counts[2]})."
        )
        self.stdout.write(
            f"Eligible conversations/messages created: "
            f"{chat_counts[0]}/{chat_counts[1]}."
        )
        if chat_counts[2]:
            self.stdout.write("Chat items skipped: " + "; ".join(chat_counts[2]) + ".")

    def _schedule_follow_cache_invalidation(self, premium_id, target_ids):
        if not target_ids:
            return
        from discovery.views import (
            _bump_discovery_cache_version,
            _bump_related_viewers_mutuals_cache_versions,
        )

        normalized_target_ids = tuple(str(user_id) for user_id in target_ids)
        normalized_premium_id = str(premium_id)

        def invalidate_follow_caches():
            for target_id in normalized_target_ids:
                _bump_discovery_cache_version(normalized_premium_id)
                _bump_discovery_cache_version(target_id)
                _bump_related_viewers_mutuals_cache_versions(
                    normalized_premium_id, target_id
                )

        transaction.on_commit(invalidate_follow_caches)

    def _remove_demo_social(self):
        demo_users = self._demo_users()
        demo_ids = {user.pk for user in demo_users}
        premium = self._premium_user(required=False)

        post_ids = {
            _record_id("post", user.pk, slot)
            for user in demo_users
            for slot in range(POSTS_PER_AUTHOR)
        }
        story_ids = {_record_id("story", user.pk, 0) for user in demo_users}
        post_photo_ids = {_record_id("post_photo", post_id, 0) for post_id in post_ids}
        post_comment_ids = {
            _record_id("comment", post_id, slot)
            for post_id in post_ids
            for slot in range(POST_COMMENT_COUNT)
        }
        post_like_ids = {
            _record_id("post_like", post_id, user_id)
            for post_id in post_ids
            for user_id in demo_ids
        }
        story_view_ids = {
            _record_id("story_view", story_id, user_id)
            for story_id in story_ids
            for user_id in demo_ids
        }
        story_like_ids = {
            _record_id("story_like", story_id, user_id)
            for story_id in story_ids
            for user_id in demo_ids
        }

        removed = {
            "posts": 0,
            "post_photos": 0,
            "post_likes": 0,
            "comments": 0,
            "stories": 0,
            "story_views": 0,
            "story_likes": 0,
            "notifications": 0,
            "messages": 0,
            "feed_relationships": 0,
            "retained_posts": 0,
            "retained_stories": 0,
            "retained_messages": 0,
            "retained_feed_relationships": 0,
        }
        removed_follow_target_ids = []

        with transaction.atomic():
            retained_post_author_ids = set()
            for post in Post.objects.filter(id__in=post_ids).select_related("author"):
                if post.author_id not in demo_ids or not _is_batch_user(post.author):
                    continue
                if not self._has_original_seeded_content("post_like", post) or (
                    self._post_has_non_seeder_activity(post, demo_ids)
                ):
                    removed["retained_posts"] += 1
                    retained_post_author_ids.add(post.author_id)
                    continue
                removed["notifications"] += self._delete_owned_notifications(
                    "post_like", post.pk
                )
                removed["post_photos"] += PostPhoto.objects.filter(
                    post=post, id__in=post_photo_ids
                ).count()
                removed["post_likes"] += PostLike.objects.filter(
                    post=post, id__in=post_like_ids
                ).count()
                removed["comments"] += Comment.objects.filter(
                    post=post, id__in=post_comment_ids
                ).count()
                post.delete()
                removed["posts"] += 1

            for story in Story.objects.filter(id__in=story_ids).select_related(
                "author"
            ):
                if story.author_id not in demo_ids or not _is_batch_user(story.author):
                    continue
                if not self._has_original_seeded_content("story_like", story) or (
                    self._story_has_non_seeder_activity(story, demo_ids)
                ):
                    removed["retained_stories"] += 1
                    continue
                removed["notifications"] += self._delete_owned_notifications(
                    "story_like", story.pk
                )
                removed["story_views"] += StoryView.objects.filter(
                    story=story, id__in=story_view_ids
                ).count()
                removed["story_likes"] += StoryLike.objects.filter(
                    story=story, id__in=story_like_ids
                ).count()
                story.delete()
                removed["stories"] += 1

            if premium:
                matches = Match.objects.filter(
                    Q(user1=premium, user2_id__in=demo_ids)
                    | Q(user2=premium, user1_id__in=demo_ids)
                )
                for match in matches:
                    for slot in range(len(CHAT_EXCHANGES)):
                        message_id = _record_id("chat_message", match.pk, slot)
                        message = Message.objects.filter(
                            id=message_id, match=match
                        ).first()
                        if not message:
                            continue
                        other_id = (
                            match.user2_id
                            if match.user1_id == premium.pk
                            else match.user1_id
                        )
                        expected_sender_id = premium.pk if slot == 1 else other_id
                        if (
                            message.sender_id != expected_sender_id
                            or message.message_type != "text"
                            or message.content != CHAT_EXCHANGES[slot]
                            or message.is_read
                            or message.delivered_at
                            or message.read_at
                            or message.deleted_for_sender
                            or message.deleted_for_receiver
                            or message.deleted_for_everyone
                            or message.reply_to_id
                            or MessageReaction.objects.filter(message=message).exists()
                            or Message.objects.filter(reply_to=message)
                            .exclude(
                                id__in={
                                    _record_id("chat_message", match.pk, idx)
                                    for idx in range(len(CHAT_EXCHANGES))
                                }
                            )
                            .exists()
                            or Notification.objects.filter(
                                metadata__message_id=str(message.pk)
                            ).exists()
                        ):
                            removed["retained_messages"] += 1
                            continue
                        message.delete()
                        removed["messages"] += 1

            if premium:
                follow_ids = [
                    _record_id("feed_follow", premium.pk, user.pk)
                    for user in demo_users
                ]
                follows = Follow.objects.filter(
                    id__in=follow_ids,
                    follower=premium,
                    following_id__in=demo_ids,
                )
                removed["retained_feed_relationships"] = follows.filter(
                    following_id__in=retained_post_author_ids
                ).count()
                removable_follows = follows.exclude(
                    following_id__in=retained_post_author_ids
                )
                followed_ids = list(
                    removable_follows.values_list("following_id", flat=True)
                )
                removed_follow_target_ids = followed_ids
                for followed_id in followed_ids:
                    removed["notifications"] += self._delete_owned_notifications(
                        "feed_follow", followed_id
                    )
                removed["feed_relationships"], _ = removable_follows.delete()
            removed["notifications"] += self._remove_orphaned_owned_notifications()
            self._schedule_follow_cache_invalidation(
                premium.pk if premium else None,
                removed_follow_target_ids,
            )

        self.stdout.write(self.style.SUCCESS("Demo social cleanup complete."))
        self.stdout.write(
            "Removed: "
            f"{removed['posts']} posts, {removed['post_photos']} post photos, "
            f"{removed['post_likes']} post likes, {removed['comments']} comments, "
            f"{removed['stories']} stories, {removed['story_views']} story views, "
            f"{removed['story_likes']} story likes, {removed['messages']} messages, "
            f"{removed['feed_relationships']} feed relationships, "
            f"{removed['notifications']} in-app notifications."
        )
        self.stdout.write(
            f"Retained for non-demo activity or unverified content: "
            f"{removed['retained_posts']} posts, "
            f"{removed['retained_stories']} stories, "
            f"{removed['retained_messages']} messages, "
            f"{removed['retained_feed_relationships']} feed relationships."
        )

    def _post_has_non_seeder_activity(self, post, demo_ids):
        expected_photo_id = _record_id("post_photo", post.pk, 0)
        expected_like_ids = {
            _record_id("post_like", post.pk, user_id) for user_id in demo_ids
        }
        expected_comment_ids = {
            _record_id("comment", post.pk, slot) for slot in range(POST_COMMENT_COUNT)
        }
        if PostPhoto.objects.filter(post=post).exclude(id=expected_photo_id).exists():
            return True
        for like in PostLike.objects.filter(post=post):
            if like.user_id not in demo_ids or like.pk != _record_id(
                "post_like", post.pk, like.user_id
            ):
                return True
        for comment in Comment.objects.filter(post=post):
            if (
                comment.pk not in expected_comment_ids
                or comment.author_id not in demo_ids
            ):
                return True
        if CommentLike.objects.filter(comment__post=post).exists():
            return True
        if SavedPost.objects.filter(post=post).exists():
            return True
        if self._has_genuine_target_notification("post_like", post.pk):
            return True
        return False

    def _story_has_non_seeder_activity(self, story, demo_ids):
        seeded_actor_ids = set()
        for view in StoryView.objects.filter(story=story):
            if view.viewer_id not in demo_ids or view.pk != _record_id(
                "story_view", story.pk, view.viewer_id
            ):
                return True
            seeded_actor_ids.add(view.viewer_id)
        for like in StoryLike.objects.filter(story=story):
            if like.user_id not in demo_ids or like.pk != _record_id(
                "story_like", story.pk, like.user_id
            ):
                return True
            seeded_actor_ids.add(like.user_id)
        if StoryReply.objects.filter(story=story).exists():
            return True
        if (
            StoryAudience.objects.filter(story=story)
            .exclude(viewer_id__in=seeded_actor_ids)
            .exists()
        ):
            return True
        if Message.objects.filter(story=story).exists():
            return True
        if MessageRequest.objects.filter(story=story).exists():
            return True
        if self._has_genuine_target_notification("story_like", story.pk):
            return True
        return False
