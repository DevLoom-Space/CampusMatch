from __future__ import annotations

from dataclasses import dataclass


DEMO_EMAIL_PREFIX = "seed.demo"
DEMO_PASSWORD = "password123"
DEMO_SEED_BATCH = "social_refresh_v2"
LEGACY_DEMO_SEED_BATCH = "legacy_seed_users"

LEGACY_SEED_BIOS = {
    "Just here to meet genuine people.",
    "Coffee, books, and good vibes.",
    "Soft life with serious ambition.",
    "I like deep conversations and clean energy.",
    "Campus life, big dreams, calm heart.",
    "Looking for someone intentional and fun.",
    "Techie by day, chill soul always.",
    "Music, laughter, and meaningful connection.",
    "Simple person, real intentions.",
    "Exploring CampusMatch and seeing where it goes.",
}

LEGACY_SEED_MAJORS = {
    "Computer Science",
    "Software Engineering",
    "Business",
    "Economics",
    "Medicine",
    "Law",
    "Architecture",
    "Statistics",
    "Mathematics",
    "Education",
    "Nursing",
    "Finance",
    "Procurement",
    "Journalism",
    "Psychology",
}

LEGACY_SEED_YEARS = {"Year 1", "Year 2", "Year 3", "Year 4", "Masters"}


@dataclass(frozen=True)
class DemoPersona:
    slug: str
    full_name: str
    username: str
    major: str
    year_of_study: str
    bio: str
    gender: str
    looking_for_gender: str
    interests: str
    hobbies: str
    height_cm: int
    avatar_index: int
    campus_slot: int = 0
    activity_minutes_ago: int = 60
    is_verified: bool = True
    is_premium: bool = False
    extra_photos: int = 2


DEMO_PERSONAS: list[DemoPersona] = [
    DemoPersona(
        slug="anita-njeri",
        full_name="Anita Njeri",
        username="anita.njeri",
        major="Data Science",
        year_of_study="Year 3",
        bio="Sunrise walks, product design threads, and an unreasonable loyalty to iced lattes.",
        gender="female",
        looking_for_gender="male",
        interests="product design, brunch, playlists",
        hobbies="photography, matcha runs, moodboards",
        height_cm=168,
        avatar_index=32,
        activity_minutes_ago=12,
        is_premium=True,
    ),
    DemoPersona(
        slug="moses-kariuki",
        full_name="Moses Kariuki",
        username="moses.kariuki",
        major="Software Engineering",
        year_of_study="Year 4",
        bio="Ships features, plays five-a-side, and always knows where the best chai is.",
        gender="male",
        looking_for_gender="female",
        interests="startups, football, coffee",
        hobbies="pickup games, podcasts, late-night coding",
        height_cm=181,
        avatar_index=14,
        activity_minutes_ago=4,
    ),
    DemoPersona(
        slug="faith-achieng",
        full_name="Faith Achieng",
        username="faith.achieng",
        major="Economics",
        year_of_study="Year 2",
        bio="Soft-spoken, sharp-minded, and usually planning a tiny weekend escape.",
        gender="female",
        looking_for_gender="male",
        interests="economics, journaling, cinema",
        hobbies="thrift finds, poetry, museum dates",
        height_cm=165,
        avatar_index=47,
        campus_slot=1,
        activity_minutes_ago=95,
    ),
    DemoPersona(
        slug="brian-mutiso",
        full_name="Brian Mutiso",
        username="brian.mutiso",
        major="Architecture",
        year_of_study="Year 4",
        bio="Studio days, sneaker cleanups, and low-key good taste in everything.",
        gender="male",
        looking_for_gender="female",
        interests="architecture, design, basketball",
        hobbies="sketching, playlists, city walks",
        height_cm=184,
        avatar_index=18,
        activity_minutes_ago=38,
        extra_photos=3,
    ),
    DemoPersona(
        slug="zawadi-mumo",
        full_name="Zawadi Mumo",
        username="zawadi.mumo",
        major="Law",
        year_of_study="Year 3",
        bio="A little witty, a little soft, and always down for good banter after class.",
        gender="female",
        looking_for_gender="male",
        interests="debate, books, campus events",
        hobbies="spoken word, mock trial, brunch",
        height_cm=170,
        avatar_index=41,
        campus_slot=2,
        activity_minutes_ago=140,
    ),
    DemoPersona(
        slug="kelvin-omondi",
        full_name="Kelvin Omondi",
        username="kelvin.omondi",
        major="Business Analytics",
        year_of_study="Year 4",
        bio="Spreadsheet brain, calm energy, and a serious weakness for nyama choma plans.",
        gender="male",
        looking_for_gender="female",
        interests="analytics, fintech, afrobeats",
        hobbies="gym, fantasy football, food spots",
        height_cm=177,
        avatar_index=11,
        activity_minutes_ago=24,
        is_premium=True,
    ),
    DemoPersona(
        slug="mercy-wambui",
        full_name="Mercy Wambui",
        username="mercy.wambui",
        major="Nursing",
        year_of_study="Year 2",
        bio="Warm energy, clean aesthetics, and a very competitive board-game streak.",
        gender="female",
        looking_for_gender="male",
        interests="wellness, skincare, late talks",
        hobbies="pilates, romcoms, campus volunteering",
        height_cm=162,
        avatar_index=49,
        activity_minutes_ago=16,
    ),
    DemoPersona(
        slug="daniel-kiptoo",
        full_name="Daniel Kiptoo",
        username="daniel.kiptoo",
        major="Finance",
        year_of_study="Year 4",
        bio="Quiet until I know the vibe. Then I become the one planning the whole outing.",
        gender="male",
        looking_for_gender="female",
        interests="finance, road trips, football",
        hobbies="car meets, sunday brunch, documentaries",
        height_cm=186,
        avatar_index=23,
        campus_slot=1,
        activity_minutes_ago=210,
    ),
    DemoPersona(
        slug="talia-adhiambo",
        full_name="Talia Adhiambo",
        username="talia.adhiambo",
        major="Journalism",
        year_of_study="Year 3",
        bio="Collecting stories, pretty cafés, and people who know how to hold a conversation.",
        gender="female",
        looking_for_gender="male",
        interests="media, storytelling, travel",
        hobbies="vlogging, event hopping, playlists",
        height_cm=166,
        avatar_index=56,
        activity_minutes_ago=55,
        extra_photos=3,
    ),
    DemoPersona(
        slug="esther-naliaka",
        full_name="Esther Naliaka",
        username="esther.naliaka",
        major="Medicine",
        year_of_study="Year 5",
        bio="Long clinical days, soft playlists, and tiny moments that still feel romantic.",
        gender="female",
        looking_for_gender="male",
        interests="medicine, books, gospel sets",
        hobbies="baking, community work, long walks",
        height_cm=169,
        avatar_index=45,
        campus_slot=2,
        activity_minutes_ago=320,
        is_verified=True,
    ),
    DemoPersona(
        slug="alex-mwangi",
        full_name="Alex Mwangi",
        username="alex.mwangi",
        major="Computer Science",
        year_of_study="Year 3",
        bio="Frontend brain, clean fits, and somehow always the playlist curator.",
        gender="male",
        looking_for_gender="female",
        interests="tech, fashion, live music",
        hobbies="UI side projects, concerts, running",
        height_cm=180,
        avatar_index=8,
        activity_minutes_ago=7,
    ),
    DemoPersona(
        slug="brenda-atieno",
        full_name="Brenda Atieno",
        username="brenda.atieno",
        major="Procurement",
        year_of_study="Year 2",
        bio="Big on sincerity, soft glam, and finding joy in ordinary campus days.",
        gender="female",
        looking_for_gender="male",
        interests="beauty, business, soft life",
        hobbies="makeup, brunch, campus shoots",
        height_cm=164,
        avatar_index=38,
        activity_minutes_ago=80,
    ),
    DemoPersona(
        slug="ian-kibet",
        full_name="Ian Kibet",
        username="ian.kibet",
        major="Statistics",
        year_of_study="Year 4",
        bio="Data all day, chaos in the group chat, and somehow still the calm friend.",
        gender="male",
        looking_for_gender="female",
        interests="stats, F1, late-night drives",
        hobbies="badminton, playlists, trivia",
        height_cm=179,
        avatar_index=4,
        activity_minutes_ago=33,
        extra_photos=1,
    ),
    DemoPersona(
        slug="sharon-wanjiru",
        full_name="Sharon Wanjiru",
        username="sharon.wanjiru",
        major="Psychology",
        year_of_study="Masters",
        bio="Observant, warm, and probably asking the best follow-up question in the room.",
        gender="female",
        looking_for_gender="male",
        interests="psychology, books, wellness",
        hobbies="journaling, yoga, dinner plans",
        height_cm=171,
        avatar_index=51,
        campus_slot=1,
        activity_minutes_ago=185,
    ),
    DemoPersona(
        slug="victor-muriuki",
        full_name="Victor Muriuki",
        username="victor.muriuki",
        major="Law",
        year_of_study="Year 1",
        bio="New on campus, easy to laugh with, and still figuring out the best hangout spots.",
        gender="male",
        looking_for_gender="female",
        interests="law, football, campus culture",
        hobbies="spoken word, pickup games, memes",
        height_cm=183,
        avatar_index=21,
        activity_minutes_ago=62,
    ),
    DemoPersona(
        slug="aisha-noor",
        full_name="Aisha Noor",
        username="aisha.noor",
        major="Education",
        year_of_study="Year 3",
        bio="Good listener, better texter, and the friend who remembers everybody's coffee order.",
        gender="female",
        looking_for_gender="male",
        interests="education, travel, food",
        hobbies="picnics, campus events, podcast walks",
        height_cm=167,
        avatar_index=60,
        campus_slot=2,
        activity_minutes_ago=44,
        is_premium=True,
    ),
    DemoPersona(
        slug="caroline-muthoni",
        full_name="Caroline Muthoni",
        username="caroline.muthoni",
        major="Nursing",
        year_of_study="Year 1",
        bio="Gentle heart, strong opinions on tea, and always up for a wholesome plan.",
        gender="female",
        looking_for_gender="male",
        interests="health, gospel, friendships",
        hobbies="baking, church choir, movies",
        height_cm=163,
        avatar_index=62,
        activity_minutes_ago=11,
    ),
    DemoPersona(
        slug="samuel-otieno",
        full_name="Samuel Otieno",
        username="samuel.otieno",
        major="Marketing",
        year_of_study="Year 4",
        bio="Campaign ideas, smooth conversation, and enough confidence to host the plan.",
        gender="male",
        looking_for_gender="female",
        interests="marketing, music, social scenes",
        hobbies="MC gigs, networking, basketball",
        height_cm=182,
        avatar_index=15,
        activity_minutes_ago=126,
        campus_slot=1,
    ),
]


FALLBACK_FIRST_NAMES = [
    "Lilian",
    "Peter",
    "Maureen",
    "Ryan",
    "Irene",
    "Dennis",
    "Cynthia",
    "Beryl",
]

FALLBACK_LAST_NAMES = [
    "Wekesa",
    "Mutua",
    "Kamau",
    "Achieng",
    "Njuguna",
    "Maina",
    "Barasa",
    "Odhiambo",
]

POST_TEXT_ONLY_CAPTIONS = [
    "Someone tell me why campus coffee tastes better after a long lecture.",
    "If your week has been chaotic too, we should all just meet for fries and reset.",
    "A soft life update: I survived the deadline and still made it to sunset.",
    "Need a study buddy who also understands snack breaks are part of the process.",
]

POST_IMAGE_CAPTIONS = [
    "Caught a calm little moment between classes.",
    "Campus looked too good not to post today.",
    "A random snap, but the vibe was right.",
    "Proof that the plan left the group chat and actually happened.",
    "Study break, but make it photogenic.",
    "This whole week has felt golden hour coded.",
]

COMMENT_LIBRARY = [
    "This is such a good shot",
    "Okay the vibe here is clean",
    "Need this level of calm immediately",
    "You always post the best moments",
    "This deserves more love honestly",
    "Wait this is actually cute",
]

STORY_CAPTIONS = [
    "between classes ✨",
    "campus diary",
    "soft launch of today's vibe",
    "main character walk",
    "quick check-in before evening classes",
    "coffee first, everything else later",
]

MESSAGE_REQUEST_LIBRARY = [
    "Hey, your profile feels really genuine. I'd love to talk if you're open to it.",
    "Random but your vibe seems easy to get along with. Mind if I say hi properly?",
    "You seem like someone I'd actually enjoy talking to outside the feed.",
]

MESSAGE_PROMPTS = [
    "How has your week been honestly?",
    "Have you found a decent coffee spot near campus yet?",
    "Be honest, are you a library person or a last-minute miracle person?",
    "If we were planning a tiny campus escape, where are we going first?",
]


def avatar_url(seed: str, avatar_index: int) -> str:
    return f"https://i.pravatar.cc/600?img={avatar_index}&u={seed}"


def cover_url(seed: str) -> str:
    return f"https://picsum.photos/seed/{seed}/1400/620"


def gallery_photo_url(seed: str, order: int) -> str:
    return f"https://picsum.photos/seed/{seed}-gallery-{order}/900/1200"


def post_image_url(seed: str, order: int = 0) -> str:
    return f"https://picsum.photos/seed/{seed}-post-{order}/1080/1350"


def story_image_url(seed: str, order: int = 0) -> str:
    return f"https://picsum.photos/seed/{seed}-story-{order}/720/1280"


def build_demo_personas(count: int) -> list[DemoPersona]:
    if count <= len(DEMO_PERSONAS):
        return DEMO_PERSONAS[:count]

    personas = list(DEMO_PERSONAS)
    index = 0
    while len(personas) < count:
        first = FALLBACK_FIRST_NAMES[index % len(FALLBACK_FIRST_NAMES)]
        last = FALLBACK_LAST_NAMES[index % len(FALLBACK_LAST_NAMES)]
        slug = f"{first.lower()}-{last.lower()}-{index + 1}"
        personas.append(
            DemoPersona(
                slug=slug,
                full_name=f"{first} {last}",
                username=f"{first.lower()}.{last.lower()}{index + 1}",
                major=["Computer Science", "Finance", "Law", "Education"][index % 4],
                year_of_study=["Year 1", "Year 2", "Year 3", "Year 4"][index % 4],
                bio="Just enough mystery, a good sense of humor, and very intentional energy.",
                gender="female" if index % 2 else "male",
                looking_for_gender="male" if index % 2 else "female",
                interests="music, campus life, deep conversations",
                hobbies="coffee dates, playlists, spontaneous plans",
                height_cm=164 + (index % 18),
                avatar_index=7 + (index % 60),
                campus_slot=index % 3,
                activity_minutes_ago=20 + (index * 13),
                is_verified=index % 3 != 0,
                is_premium=index % 5 == 0,
                extra_photos=2,
            )
        )
        index += 1

    return personas
