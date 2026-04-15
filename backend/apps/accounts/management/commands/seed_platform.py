import random
from collections import defaultdict
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from accounts.models import Notification
from campuses.models import Campus
from chat.models import Message, MessageRequest
from discovery.models import Follow, Like, Pass, ProfileView
from matches.models import Match
from posts.models import Comment, Post, PostLike, PostPhoto
from profiles.models import Photo, Profile

try:
    from faker import Faker
except ImportError:  # pragma: no cover - explicit runtime guidance
    Faker = None


User = get_user_model()
SEED_BATCH = "platform_seed_v1"
EMAIL_PREFIX = "platform.seed"
DEFAULT_PASSWORD = "SeedPass!123"

KENYAN_CITIES = [
    "Nairobi",
    "Mombasa",
    "Kisumu",
    "Nakuru",
    "Eldoret",
    "Thika",
    "Malindi",
    "Naivasha",
]

GLOBAL_CITIES = [
    "London",
    "Toronto",
    "New York",
    "Berlin",
    "Paris",
    "Tokyo",
    "Sydney",
    "Amsterdam",
    "Cape Town",
    "Lagos",
    "Dubai",
    "Singapore",
    "Sao Paulo",
    "Mumbai",
    "Barcelona",
]

SHORT_BIOS = [
    "Coffee before classes.",
    "Building things one sprint at a time.",
    "Into films, football, and late-night ideas.",
    "Campus life + clean energy dreams.",
    "Always down for a bookstore date.",
    "Fitness, faith, and focused growth.",
    "Designer mind, engineer heart.",
    "Quiet energy, loud ambition.",
    "A little chaos, a lot of consistency.",
    "Looking for good vibes and better playlists.",
]

MAJORS = [
    "Computer Science",
    "Software Engineering",
    "Business Analytics",
    "Economics",
    "Data Science",
    "Law",
    "Journalism",
    "Architecture",
    "Medicine",
    "Psychology",
    "Finance",
    "Statistics",
]

YEARS_OF_STUDY = ["Year 1", "Year 2", "Year 3", "Year 4", "Masters"]

TEXT_POSTS = [
    "Today felt like a reset. New week, new energy.",
    "Who else studies better after a long walk?",
    "Campus sunsets are undefeated.",
    "Small wins still count. Keep pushing.",
    "Trying a no-phone evening. Let us see how it goes.",
    "If you are building something, keep shipping.",
]

MIXED_CAPTIONS = [
    "Weekend mood.",
    "Quick photo dump from today.",
    "Little moments, big gratitude.",
    "Caught this and had to post.",
    "A calm day on campus.",
]

CHAT_LINES = [
    "Hey, how is your day going?",
    "I just saw your post, nice one.",
    "Are you around later?",
    "That sounds good to me.",
    "No pressure, we can plan tomorrow.",
    "I am near campus library now.",
    "Haha true 😄",
    "Perfect, see you then.",
    "I will text you in a bit.",
    "Goodnight ✨",
]

COMMENT_LINES = [
    "This is clean 👏",
    "Love this energy.",
    "Needed this reminder.",
    "Real one.",
    "This is too good 🔥",
    "Accurate 😂",
    "Big mood.",
    "Well said.",
]


def _ordered_pair(user_a_id, user_b_id):
    left = str(user_a_id)
    right = str(user_b_id)
    return (user_a_id, user_b_id) if left < right else (user_b_id, user_a_id)


class Command(BaseCommand):
    help = "Seed large-scale social platform data for realism and load testing."

    def add_arguments(self, parser):
        parser.add_argument(
            "--users",
            type=int,
            default=500,
            help="Number of platform users to seed/update.",
        )
        parser.add_argument(
            "--seed",
            type=int,
            default=20260411,
            help="Deterministic random seed.",
        )
        parser.add_argument(
            "--viewer-email",
            type=str,
            default="",
            help="Optional real user email to auto-link with seeded follows/posts/chats.",
        )

    def handle(self, *args, **options):
        if Faker is None:
            raise CommandError("Faker is required. Install it first: pip install faker")

        requested_users = max(50, int(options["users"]))
        viewer = self._resolve_viewer((options.get("viewer_email") or "").strip())
        self.rng = random.Random(int(options["seed"]))
        self.now = timezone.now()

        self.fake_ke = Faker("en_KE")
        self.fake_global = Faker("en_US")
        Faker.seed(options["seed"])
        self.campuses = list(Campus.objects.filter(is_active=True).order_by("name"))

        with transaction.atomic():
            users = self._create_or_update_users(requested_users)
            self._clear_seeded_social_graph(users)
            profiles = self._upsert_profiles_and_photos(users)
            follows = self._seed_follow_graph(users)
            likes_and_passes = self._seed_discovery_swipes(users, follows)
            posts_summary = self._seed_posts(users, follows)
            chat_summary = self._seed_chat(users)
            activity_summary = self._seed_presence(profiles)
            engagement_summary = self._apply_engagement_scores(
                users, follows, posts_summary
            )
            viewer_summary = self._link_viewer_to_seeded_graph(viewer, users)

        self.stdout.write(self.style.SUCCESS("Platform seeding completed."))
        self.stdout.write(f"Users: {len(users)}")
        self.stdout.write(
            "Discovery: "
            f"follows={len(follows)}, "
            f"likes={likes_and_passes['likes']}, "
            f"passes={likes_and_passes['passes']}"
        )
        self.stdout.write(
            "Feed: "
            f"posts={posts_summary['posts']}, "
            f"photos={posts_summary['photos']}, "
            f"likes={posts_summary['likes']}, "
            f"comments={posts_summary['comments']}, "
            f"viral_posts={posts_summary['viral_posts']}"
        )
        self.stdout.write(
            "Chat: "
            f"threads={chat_summary['threads']}, "
            f"messages={chat_summary['messages']}"
        )
        self.stdout.write(
            "Presence: "
            f"online={activity_summary['online']}, "
            f"offline={activity_summary['offline']}"
        )
        self.stdout.write(
            "Virality: "
            f"influencers={engagement_summary['influencers']}, "
            f"engagement_scored={engagement_summary['engagement_scored_users']}"
        )
        if viewer_summary["linked"]:
            self.stdout.write(
                "Viewer bridge: "
                f"viewer={viewer_summary['viewer_email']}, "
                f"follows={viewer_summary['follows']}, "
                f"likes={viewer_summary['likes']}, "
                f"matches={viewer_summary['matches']}, "
                f"messages={viewer_summary['messages']}"
            )

    def _target_email(self, idx: int) -> str:
        return f"{EMAIL_PREFIX}.{idx:04d}@campusmatch.test"

    def _resolve_viewer(self, viewer_email: str):
        if not viewer_email:
            return None

        viewer = User.objects.filter(email__iexact=viewer_email).first()
        if not viewer:
            raise CommandError(f"Viewer not found for email: {viewer_email}")
        if viewer.is_demo_seed:
            raise CommandError(
                "Viewer account must be a real account (is_demo_seed=False)."
            )
        if not viewer.is_active:
            raise CommandError("Viewer account is inactive.")

        return viewer

    def _link_viewer_to_seeded_graph(self, viewer, users):
        if viewer is None or not users:
            return {
                "linked": False,
                "viewer_email": "",
                "follows": 0,
                "likes": 0,
                "matches": 0,
                "messages": 0,
            }

        candidate_ids = [user.id for user in users if user.id != viewer.id]
        if not candidate_ids:
            return {
                "linked": False,
                "viewer_email": str(viewer.email),
                "follows": 0,
                "likes": 0,
                "matches": 0,
                "messages": 0,
            }

        self.rng.shuffle(candidate_ids)

        follow_target = max(10, min(len(candidate_ids), self.rng.randint(20, 45)))
        follow_ids = candidate_ids[:follow_target]

        like_target = max(6, min(len(follow_ids), self.rng.randint(12, 24)))
        like_ids = follow_ids[:like_target]

        match_target = max(3, min(len(follow_ids), self.rng.randint(8, 16)))
        match_ids = follow_ids[:match_target]

        follows = [
            Follow(
                follower_id=viewer.id,
                following_id=target_id,
                created_at=self.now - timedelta(days=self.rng.randint(0, 30)),
            )
            for target_id in follow_ids
        ]
        likes = [
            Like(
                from_user_id=viewer.id,
                to_user_id=target_id,
                created_at=self.now - timedelta(days=self.rng.randint(0, 30)),
            )
            for target_id in like_ids
        ]

        if follows:
            Follow.objects.bulk_create(follows, batch_size=2000, ignore_conflicts=True)
        if likes:
            Like.objects.bulk_create(likes, batch_size=2000, ignore_conflicts=True)

        matches = []
        for target_id in match_ids:
            user1_id, user2_id = _ordered_pair(viewer.id, target_id)
            created_at = self.now - timedelta(
                days=self.rng.randint(0, 30), hours=self.rng.randint(0, 23)
            )
            matches.append(
                Match(
                    user1_id=user1_id,
                    user2_id=user2_id,
                    created_at=created_at,
                    is_active=True,
                )
            )

        if matches:
            Match.objects.bulk_create(matches, batch_size=1000, ignore_conflicts=True)

        viewer_matches = list(
            Match.objects.filter(is_active=True).filter(
                Q(user1_id=viewer.id, user2_id__in=match_ids)
                | Q(user2_id=viewer.id, user1_id__in=match_ids)
            )
        )

        messages = []
        for match in viewer_matches:
            left_id = match.user1_id
            right_id = match.user2_id
            sender_id = right_id if viewer.id == left_id else left_id
            if self.rng.random() < 0.45:
                sender_id = viewer.id

            thread_start = self.now - timedelta(
                days=self.rng.randint(0, 30), hours=self.rng.randint(0, 12)
            )
            total_messages = self.rng.randint(3, 8)

            for idx in range(total_messages):
                created_at = thread_start + timedelta(
                    minutes=idx * self.rng.randint(4, 35)
                )
                mark_read = created_at < (self.now - timedelta(hours=6))
                messages.append(
                    Message(
                        match_id=match.id,
                        sender_id=sender_id,
                        content=self.rng.choice(CHAT_LINES),
                        message_type="text",
                        is_read=mark_read,
                        delivered_at=created_at + timedelta(minutes=1),
                        read_at=(
                            (created_at + timedelta(minutes=3)) if mark_read else None
                        ),
                        created_at=created_at,
                    )
                )

                if sender_id == viewer.id:
                    sender_id = right_id if viewer.id == left_id else left_id
                else:
                    sender_id = viewer.id

        if messages:
            Message.objects.bulk_create(messages, batch_size=3000)

        return {
            "linked": True,
            "viewer_email": str(viewer.email),
            "follows": len(follows),
            "likes": len(likes),
            "matches": len(viewer_matches),
            "messages": len(messages),
        }

    def _create_or_update_users(self, total: int):
        target_emails = [self._target_email(i) for i in range(1, total + 1)]
        existing = {
            user.email: user for user in User.objects.filter(email__in=target_emails)
        }

        extra_seeded = User.objects.filter(
            is_demo_seed=True,
            demo_seed_batch=SEED_BATCH,
        ).exclude(email__in=target_emails)
        if extra_seeded.exists():
            Notification.objects.filter(
                Q(actor__in=extra_seeded) | Q(recipient__in=extra_seeded)
            ).delete()
            extra_seeded.delete()

        users = []
        for idx, email in enumerate(target_emails, start=1):
            user = existing.get(email)
            is_male = self.rng.random() < 0.55
            fake = self.fake_ke if self.rng.random() < 0.45 else self.fake_global
            first_name = fake.first_name_male() if is_male else fake.first_name_female()
            last_name = fake.last_name()
            username = self._build_username(first_name, last_name, idx)
            created_at = self.now - timedelta(
                days=self.rng.randint(0, 89), hours=self.rng.randint(0, 23)
            )

            if user is None:
                user = User.objects.create_user(
                    email=email,
                    password=DEFAULT_PASSWORD,
                    username=username,
                )

            campus = None
            if self.campuses:
                campus = self.campuses[(idx - 1) % len(self.campuses)]

            if not user.check_password(DEFAULT_PASSWORD):
                user.set_password(DEFAULT_PASSWORD)

            user.username = username
            user.campus = campus
            user.is_active = True
            user.is_verified = True
            user.verification_status = "approved"
            user.verification_type = "email"
            user.is_campus_user = bool(campus)
            user.is_demo_seed = True
            user.demo_seed_batch = SEED_BATCH
            user.is_premium = self.rng.random() < 0.2
            user.subscription_ends_at = (
                self.now + timedelta(days=self.rng.randint(15, 60))
                if user.is_premium
                else None
            )
            user.created_at = created_at
            user.save()

            users.append(user)

        return users

    def _build_username(self, first_name: str, last_name: str, idx: int) -> str:
        base = f"{first_name}.{last_name}".lower().replace("'", "").replace(" ", "")
        base = "".join(ch for ch in base if ch.isalnum() or ch in "._")
        base = base.strip("._") or "user"
        return f"{base[:18]}{idx:04d}"[:24]

    def _clear_seeded_social_graph(self, users):
        user_ids = [user.id for user in users]

        Notification.objects.filter(
            Q(actor_id__in=user_ids) | Q(recipient_id__in=user_ids)
        ).delete()
        Comment.objects.filter(
            Q(author_id__in=user_ids) | Q(post__author_id__in=user_ids)
        ).delete()
        PostLike.objects.filter(
            Q(user_id__in=user_ids) | Q(post__author_id__in=user_ids)
        ).delete()
        PostPhoto.objects.filter(post__author_id__in=user_ids).delete()
        Post.objects.filter(author_id__in=user_ids).delete()

        MessageRequest.objects.filter(
            Q(sender_id__in=user_ids) | Q(recipient_id__in=user_ids)
        ).delete()
        Match.objects.filter(
            Q(user1_id__in=user_ids) | Q(user2_id__in=user_ids)
        ).delete()

        Follow.objects.filter(
            Q(follower_id__in=user_ids) | Q(following_id__in=user_ids)
        ).delete()
        Like.objects.filter(
            Q(from_user_id__in=user_ids) | Q(to_user_id__in=user_ids)
        ).delete()
        Pass.objects.filter(
            Q(from_user_id__in=user_ids) | Q(to_user_id__in=user_ids)
        ).delete()
        ProfileView.objects.filter(
            Q(viewer_id__in=user_ids) | Q(viewed_id__in=user_ids)
        ).delete()

    def _upsert_profiles_and_photos(self, users):
        profiles = {}
        existing_profiles = Profile.objects.filter(user__in=users)
        for profile in existing_profiles:
            profiles[profile.user_id] = profile

        to_create = []
        for user in users:
            if user.id not in profiles:
                to_create.append(Profile(user=user))
        if to_create:
            Profile.objects.bulk_create(to_create, batch_size=500)
            for profile in Profile.objects.filter(user__in=users):
                profiles[profile.user_id] = profile

        profile_updates = []
        for idx, user in enumerate(users, start=1):
            profile = profiles[user.id]
            is_male = self.rng.random() < 0.55
            fake = self.fake_ke if self.rng.random() < 0.45 else self.fake_global
            full_name = f"{fake.first_name_male() if is_male else fake.first_name_female()} {fake.last_name()}"
            city = self.rng.choice(
                KENYAN_CITIES if self.rng.random() < 0.4 else GLOBAL_CITIES
            )
            major = self.rng.choice(MAJORS)
            year_of_study = self.rng.choice(YEARS_OF_STUDY)
            portrait_id = self.rng.randint(0, 99)
            portrait_base = "men" if is_male else "women"
            portrait_url = (
                f"https://randomuser.me/api/portraits/{portrait_base}/{portrait_id}.jpg"
            )

            profile.full_name = full_name
            profile.gender = "male" if is_male else "female"
            profile.bio = f"{self.rng.choice(SHORT_BIOS)} • {city}"
            profile.major = major
            profile.year_of_study = year_of_study
            profile.interests = ", ".join(
                self.rng.sample(
                    [
                        "music",
                        "fitness",
                        "design",
                        "coding",
                        "travel",
                        "books",
                        "football",
                        "fashion",
                    ],
                    3,
                )
            )
            profile.hobbies = ", ".join(
                self.rng.sample(
                    [
                        "coffee runs",
                        "sunset walks",
                        "gym sessions",
                        "film nights",
                        "playlist curation",
                        "campus events",
                        "brunch plans",
                        "road trips",
                    ],
                    3,
                )
            )
            profile.avatar_image_url = portrait_url
            profile.cover_image_url = ""
            profile.chat_is_online = False
            profile.last_active_at = self.now - timedelta(hours=self.rng.randint(1, 24))
            profile.chat_presence_heartbeat_at = profile.last_active_at
            profile_updates.append(profile)

        Profile.objects.bulk_update(
            profile_updates,
            [
                "full_name",
                "gender",
                "bio",
                "major",
                "year_of_study",
                "interests",
                "hobbies",
                "avatar_image_url",
                "cover_image_url",
                "chat_is_online",
                "last_active_at",
                "chat_presence_heartbeat_at",
            ],
            batch_size=500,
        )

        profile_ids = [profile.id for profile in profile_updates]
        Photo.objects.filter(profile_id__in=profile_ids).delete()
        photos = [
            Photo(profile=profile, image_url=profile.avatar_image_url, is_primary=True)
            for profile in profile_updates
        ]
        Photo.objects.bulk_create(photos, batch_size=500)

        return profile_updates

    def _seed_follow_graph(self, users):
        user_ids = [user.id for user in users]
        influencers = set(self.rng.sample(user_ids, max(1, int(len(user_ids) * 0.05))))
        follows = []
        follow_pairs = set()

        for user in users:
            target_count = self.rng.randint(5, 30)
            pool = [uid for uid in user_ids if uid != user.id]
            self.rng.shuffle(pool)

            weighted = []
            for target_id in pool:
                weight = 3 if target_id in influencers else 1
                weighted.extend([target_id] * weight)

            chosen = set()
            while weighted and len(chosen) < target_count:
                target_id = weighted.pop(self.rng.randrange(len(weighted)))
                if target_id == user.id:
                    continue
                pair = (user.id, target_id)
                if pair in follow_pairs:
                    continue
                chosen.add(target_id)
                follow_pairs.add(pair)
                follows.append(
                    Follow(
                        follower_id=user.id,
                        following_id=target_id,
                        created_at=self.now - timedelta(days=self.rng.randint(0, 89)),
                    )
                )

        Follow.objects.bulk_create(follows, batch_size=4000)
        return follows

    def _seed_discovery_swipes(self, users, follows):
        user_ids = [user.id for user in users]

        likes = []
        passes = []
        like_pairs = set()
        pass_pairs = set()

        follow_map = defaultdict(list)
        for edge in follows:
            follow_map[edge.follower_id].append(edge.following_id)

        for user in users:
            follow_targets = follow_map.get(user.id, [])
            like_count = min(len(follow_targets), self.rng.randint(8, 22))
            pass_count = min(
                max(0, len(follow_targets) - like_count), self.rng.randint(2, 10)
            )
            self.rng.shuffle(follow_targets)

            for target_id in follow_targets[:like_count]:
                pair = (user.id, target_id)
                if pair in like_pairs:
                    continue
                like_pairs.add(pair)
                likes.append(
                    Like(
                        from_user_id=user.id,
                        to_user_id=target_id,
                        created_at=self.now - timedelta(days=self.rng.randint(0, 30)),
                    )
                )

            for target_id in follow_targets[like_count : like_count + pass_count]:
                pair = (user.id, target_id)
                if pair in pass_pairs:
                    continue
                pass_pairs.add(pair)
                passes.append(
                    Pass(
                        from_user_id=user.id,
                        to_user_id=target_id,
                        created_at=self.now - timedelta(days=self.rng.randint(0, 30)),
                    )
                )

        Like.objects.bulk_create(likes, batch_size=3000)
        Pass.objects.bulk_create(passes, batch_size=3000)

        return {"likes": len(likes), "passes": len(passes)}

    def _seed_posts(self, users, follows):
        user_ids = [user.id for user in users]
        influencers = set(self.rng.sample(user_ids, max(1, int(len(user_ids) * 0.05))))

        posting_users = [user for user in users if self.rng.random() < 0.72]
        posts = []
        photos = []
        post_likes = []
        comments = []

        for user in posting_users:
            post_count = self.rng.randint(2, 5)
            for slot in range(post_count):
                created_at = self.now - timedelta(
                    days=self.rng.randint(0, 30), hours=self.rng.randint(0, 23)
                )
                post_type_roll = self.rng.random()

                if post_type_roll < 0.34:
                    caption = self.rng.choice(TEXT_POSTS)
                    has_photo = False
                elif post_type_roll < 0.67:
                    caption = self.rng.choice(MIXED_CAPTIONS)
                    has_photo = True
                else:
                    caption = f"{self.rng.choice(MIXED_CAPTIONS)} {self.rng.choice(TEXT_POSTS).split('.')[0]}."
                    has_photo = True

                post = Post(
                    author_id=user.id,
                    caption=caption,
                    created_at=created_at,
                    updated_at=created_at,
                )
                posts.append(post)

                if has_photo:
                    photos.append(
                        PostPhoto(
                            post=post,
                            image_url=f"https://picsum.photos/seed/cm-post-{post.id}/1080/1350",
                            order=0,
                            created_at=created_at,
                        )
                    )

        Post.objects.bulk_create(posts, batch_size=3000)
        if photos:
            PostPhoto.objects.bulk_create(photos, batch_size=3000)

        viral_count = max(1, int(len(posts) * 0.10))
        viral_posts = (
            set(self.rng.sample([post.id for post in posts], viral_count))
            if posts
            else set()
        )

        post_like_pairs = set()
        for post in posts:
            is_viral = post.id in viral_posts
            is_influencer_post = post.author_id in influencers

            if is_viral:
                likes_target = self.rng.randint(140, 300)
                comments_target = self.rng.randint(18, 50)
                synthetic_shares = self.rng.randint(8, 30)
            elif is_influencer_post:
                likes_target = self.rng.randint(55, 180)
                comments_target = self.rng.randint(8, 24)
                synthetic_shares = self.rng.randint(2, 12)
            else:
                likes_target = self.rng.randint(0, 90)
                comments_target = self.rng.randint(0, 18)
                synthetic_shares = self.rng.randint(0, 6)

            like_candidates = [uid for uid in user_ids if uid != post.author_id]
            self.rng.shuffle(like_candidates)
            for liker_id in like_candidates[:likes_target]:
                pair = (post.id, liker_id)
                if pair in post_like_pairs:
                    continue
                post_like_pairs.add(pair)
                post_likes.append(
                    PostLike(
                        post_id=post.id,
                        user_id=liker_id,
                        reaction_type=self.rng.choice(["love", "fire", "laugh", "wow"]),
                        created_at=post.created_at
                        + timedelta(hours=self.rng.randint(0, 72)),
                    )
                )

            comment_candidates = [
                uid for uid in like_candidates if uid != post.author_id
            ]
            self.rng.shuffle(comment_candidates)
            for commenter_id in comment_candidates[:comments_target]:
                comment_time = post.created_at + timedelta(
                    hours=self.rng.randint(0, 96)
                )
                comments.append(
                    Comment(
                        post_id=post.id,
                        author_id=commenter_id,
                        text=self.rng.choice(COMMENT_LINES),
                        created_at=comment_time,
                        updated_at=comment_time,
                    )
                )

            # Synthetic shares are folded into engagement scoring.
            setattr(post, "_synthetic_shares", synthetic_shares)

        if post_likes:
            PostLike.objects.bulk_create(post_likes, batch_size=4000)
        if comments:
            Comment.objects.bulk_create(comments, batch_size=4000)

        return {
            "posts": len(posts),
            "photos": len(photos),
            "likes": len(post_likes),
            "comments": len(comments),
            "viral_posts": len(viral_posts),
            "post_objects": posts,
        }

    def _seed_chat(self, users):
        user_ids = [user.id for user in users]
        degree = defaultdict(int)
        target_degree = {uid: self.rng.randint(1, 3) for uid in user_ids}

        pairs = set()
        shuffled_ids = user_ids[:]
        self.rng.shuffle(shuffled_ids)

        for uid in shuffled_ids:
            attempts = 0
            while degree[uid] < target_degree[uid] and attempts < 1000:
                attempts += 1
                candidate = self.rng.choice(user_ids)
                if candidate == uid:
                    continue
                if degree[candidate] >= 3:
                    continue
                ordered = _ordered_pair(uid, candidate)
                if ordered in pairs:
                    continue
                pairs.add(ordered)
                degree[uid] += 1
                degree[candidate] += 1

        matches = []
        for left_id, right_id in pairs:
            created_at = self.now - timedelta(
                days=self.rng.randint(0, 30), hours=self.rng.randint(0, 23)
            )
            matches.append(
                Match(
                    user1_id=left_id,
                    user2_id=right_id,
                    created_at=created_at,
                    is_active=True,
                )
            )

        Match.objects.bulk_create(matches, batch_size=3000, ignore_conflicts=True)

        match_lookup = {
            (str(match.user1_id), str(match.user2_id)): match
            for match in Match.objects.filter(
                Q(user1_id__in=user_ids) | Q(user2_id__in=user_ids)
            )
        }

        messages = []
        for left_id, right_id in pairs:
            key = (
                (str(left_id), str(right_id))
                if str(left_id) < str(right_id)
                else (str(right_id), str(left_id))
            )
            match = match_lookup.get(key)
            if not match:
                continue

            total_messages = self.rng.randint(2, 10)
            thread_start = self.now - timedelta(
                days=self.rng.randint(0, 30), hours=self.rng.randint(0, 12)
            )
            sender = left_id if self.rng.random() < 0.5 else right_id

            for idx in range(total_messages):
                created_at = thread_start + timedelta(
                    minutes=idx * self.rng.randint(4, 30)
                )
                receiver = right_id if sender == left_id else left_id
                mark_read = created_at < (self.now - timedelta(hours=6))
                messages.append(
                    Message(
                        match_id=match.id,
                        sender_id=sender,
                        content=self.rng.choice(CHAT_LINES),
                        message_type="text",
                        is_read=mark_read,
                        delivered_at=created_at + timedelta(minutes=1),
                        read_at=(
                            (created_at + timedelta(minutes=3)) if mark_read else None
                        ),
                        created_at=created_at,
                    )
                )
                if self.rng.random() < 0.78:
                    sender = receiver

        if messages:
            Message.objects.bulk_create(messages, batch_size=5000)

        return {"threads": len(pairs), "messages": len(messages)}

    def _seed_presence(self, profiles):
        profile_list = list(profiles)
        if not profile_list:
            return {"online": 0, "offline": 0}

        online_count = max(1, int(len(profile_list) * 0.30))
        online_ids = set(
            profile.id for profile in self.rng.sample(profile_list, online_count)
        )

        for profile in profile_list:
            if profile.id in online_ids:
                profile.chat_is_online = True
                profile.last_active_at = self.now - timedelta(
                    minutes=self.rng.randint(0, 12)
                )
                profile.chat_presence_heartbeat_at = self.now - timedelta(
                    minutes=self.rng.randint(0, 3)
                )
            else:
                profile.chat_is_online = False
                hours_back = self.rng.randint(1, 24 * 7)
                profile.last_active_at = self.now - timedelta(hours=hours_back)
                profile.chat_presence_heartbeat_at = profile.last_active_at

        Profile.objects.bulk_update(
            profile_list,
            ["chat_is_online", "last_active_at", "chat_presence_heartbeat_at"],
            batch_size=500,
        )

        return {"online": online_count, "offline": len(profile_list) - online_count}

    def _apply_engagement_scores(self, users, follows, posts_summary):
        followers_count = defaultdict(int)
        following_count = defaultdict(int)

        for edge in follows:
            following_count[edge.follower_id] += 1
            followers_count[edge.following_id] += 1

        likes_per_author = defaultdict(int)
        comments_per_author = defaultdict(int)
        shares_per_author = defaultdict(int)

        for post in posts_summary.get("post_objects", []):
            shares_per_author[post.author_id] += int(
                getattr(post, "_synthetic_shares", 0)
            )

        like_rows = PostLike.objects.filter(post__author__in=users).values_list(
            "post__author_id", flat=True
        )
        for author_id in like_rows:
            likes_per_author[author_id] += 1

        comment_rows = Comment.objects.filter(post__author__in=users).values_list(
            "post__author_id", flat=True
        )
        for author_id in comment_rows:
            comments_per_author[author_id] += 1

        influencers = max(1, int(len(users) * 0.05))
        top_influencers = sorted(
            users, key=lambda u: followers_count[u.id], reverse=True
        )[:influencers]
        influencer_ids = {u.id for u in top_influencers}

        profile_field_names = {field.name for field in Profile._meta.get_fields()}
        can_store_counts = {
            "followers_count",
            "following_count",
            "engagement_score",
        }.issubset(profile_field_names)

        engagement_updates = []
        profiles = {
            profile.user_id: profile
            for profile in Profile.objects.filter(user__in=users)
        }

        for user in users:
            base = (
                followers_count[user.id] * 0.45
                + following_count[user.id] * 0.15
                + likes_per_author[user.id] * 0.22
                + comments_per_author[user.id] * 0.14
                + shares_per_author[user.id] * 0.30
            )
            if user.id in influencer_ids:
                base *= self.rng.uniform(1.2, 1.55)
            score = round(base + self.rng.uniform(2.0, 14.0), 2)

            if can_store_counts:
                profile = profiles.get(user.id)
                if not profile:
                    continue
                profile.followers_count = followers_count[user.id]
                profile.following_count = following_count[user.id]
                profile.engagement_score = score
                engagement_updates.append(profile)

        if engagement_updates:
            Profile.objects.bulk_update(
                engagement_updates,
                ["followers_count", "following_count", "engagement_score"],
                batch_size=500,
            )

        return {
            "influencers": len(influencer_ids),
            "engagement_scored_users": len(users),
        }
