import uuid
from django.db import models
from django.conf import settings


class Profile(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile"
    )

    # Basic identity
    full_name = models.CharField(max_length=80, blank=True)
    bio = models.TextField(blank=True)

    GENDER_CHOICES = [
        ("male", "Male"),
        ("female", "Female"),
        ("other", "Other"),
    ]
    gender = models.CharField(max_length=10, choices=GENDER_CHOICES, blank=True)
    date_of_birth = models.DateField(null=True, blank=True)

    # Preferences
    looking_for_gender = models.CharField(
        max_length=10, choices=GENDER_CHOICES, blank=True
    )

    # Optional academic fields (nice for campus)
    major = models.CharField(max_length=80, blank=True)
    year_of_study = models.CharField(max_length=20, blank=True)

    # Dating profile details collected during onboarding
    interests = models.CharField(max_length=255, blank=True)
    hobbies = models.CharField(max_length=255, blank=True)
    height_cm = models.PositiveSmallIntegerField(null=True, blank=True)

    # Visual identity
    avatar_image_url = models.URLField(blank=True)
    cover_image_url = models.URLField(blank=True)

    # Activity
    last_active_at = models.DateTimeField(null=True, blank=True)
    chat_is_online = models.BooleanField(default=False)
    chat_presence_heartbeat_at = models.DateTimeField(null=True, blank=True)

    # Social virality scoring
    followers_count = models.PositiveIntegerField(default=0)
    following_count = models.PositiveIntegerField(default=0)
    engagement_score = models.FloatField(default=0.0)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # Explicit completeness flag for onboarding flow
    is_complete = models.BooleanField(default=False, db_index=True)

    def __str__(self):
        return self.full_name or self.user.email or str(self.id)


class ProfileNudge(models.Model):
    """Scheduled nudge to prompt users to finish their profile."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    profile = models.ForeignKey(
        Profile, on_delete=models.CASCADE, related_name="nudges"
    )
    send_at = models.DateTimeField()
    is_sent = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"ProfileNudge({self.profile_id} -> {self.send_at.isoformat()})"


class Photo(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    profile = models.ForeignKey(
        Profile, on_delete=models.CASCADE, related_name="photos"
    )

    image_url = models.URLField()
    is_primary = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Photo({self.profile_id})"
