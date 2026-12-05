import logging
import uuid
from django.db import models
from django.contrib.auth.models import (
    AbstractBaseUser,
    PermissionsMixin,
    BaseUserManager,
)
from django.utils import timezone
from django.conf import settings

from .usernames import generate_unique_username, validate_username_value

logger = logging.getLogger(__name__)


def normalize_email_value(email):
    return (email or "").strip().lower() or None


class UserManager(BaseUserManager):
    def create_user(self, email=None, phone=None, password=None, **extra_fields):
        if email:
            raw_email = email
            normalized_email = normalize_email_value(email)
            email = self.normalize_email(normalized_email) if normalized_email else None
            if raw_email != email:
                logger.debug(
                    "Normalizing user email before create_user raw_email=%r normalized_email=%r",
                    raw_email,
                    email,
                )

        if not email and not phone:
            raise ValueError("User must have either email or phone.")

        requested_username = extra_fields.pop("username", None)
        if requested_username:
            normalized_username = validate_username_value(requested_username)
            if self.model.objects.filter(username__iexact=normalized_username).exists():
                raise ValueError("That username is already taken.")
        else:
            normalized_username = generate_unique_username(
                self.model,
                email=email,
                phone=phone,
            )

        user = self.model(
            email=email,
            phone=phone,
            username=normalized_username,
            **extra_fields,
        )
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email=None, phone=None, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)

        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")

        return self.create_user(
            email=email, phone=phone, password=password, **extra_fields
        )


class User(AbstractBaseUser, PermissionsMixin):
    LAST_SEEN_EVERYONE = "everyone"
    LAST_SEEN_MATCHES = "matches"
    LAST_SEEN_NOBODY = "nobody"

    LAST_SEEN_VISIBILITY_CHOICES = [
        (LAST_SEEN_EVERYONE, "Everyone"),
        (LAST_SEEN_MATCHES, "Matches only"),
        (LAST_SEEN_NOBODY, "Nobody"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    email = models.EmailField(unique=True, null=True, blank=True)
    google_subject = models.CharField(
        max_length=255,
        unique=True,
        null=True,
        blank=True,
        editable=False,
    )
    phone = models.CharField(max_length=20, unique=True, null=True, blank=True)
    username = models.CharField(max_length=24, unique=True)

    campus = models.ForeignKey(
        "campuses.Campus",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="students",
    )
    campus_email = models.EmailField(unique=True, null=True, blank=True)

    created_at = models.DateTimeField(default=timezone.now)

    # Seed safety markers. These let us refresh demo datasets without risking
    # manually created accounts.
    is_demo_seed = models.BooleanField(default=False, db_index=True)
    demo_seed_batch = models.CharField(max_length=64, blank=True, default="")

    # Monetization gates
    is_premium = models.BooleanField(default=False)
    subscription_ends_at = models.DateTimeField(null=True, blank=True)

    # Boosts
    boost_ends_at = models.DateTimeField(null=True, blank=True)

    # Temporary unlock for seeing who liked you after referral rewards.
    who_liked_unlock_until = models.DateTimeField(null=True, blank=True)

    # Incognito mode hides you from discovery and matches, but you can still chat with existing matches. Useful for users who want to take a break without deleting their account.
    is_incognito = models.BooleanField(default=False)

    # Push Notifications
    expo_push_token = models.CharField(max_length=255, null=True, blank=True)
    notifications_enabled = models.BooleanField(default=True)
    last_seen_visibility = models.CharField(
        max_length=16,
        choices=LAST_SEEN_VISIBILITY_CHOICES,
        default=LAST_SEEN_EVERYONE,
    )

    # Verification
    is_email_verified = models.BooleanField(default=False)
    is_verified = models.BooleanField(default=False)
    is_campus_user = models.BooleanField(default=False)
    verification_type = models.CharField(
        max_length=20,
        choices=[("email", "Email"), ("manual", "Manual")],
        null=True,
        blank=True,
    )
    verification_status = models.CharField(
        max_length=20,
        choices=[
            ("pending", "Pending"),
            ("approved", "Approved"),
            ("rejected", "Rejected"),
        ],
        default="pending",
    )

    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)

    objects = UserManager()

    # Login identifier: email (we’ll allow phone login later via custom auth)
    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = []

    def __str__(self):
        return self.username or self.email or self.phone or str(self.id)

    def save(self, *args, **kwargs):
        if self.email:
            raw_email = self.email
            self.email = normalize_email_value(self.email)
            if raw_email != self.email:
                logger.debug(
                    "Normalizing user email before save user_id=%s raw_email=%r normalized_email=%r",
                    self.pk,
                    raw_email,
                    self.email,
                )
        if self.campus_email:
            self.campus_email = self.campus_email.strip().lower() or None
        super().save(*args, **kwargs)


class ExpoPushDevice(models.Model):
    """An Expo push token registered by one authenticated app installation."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="expo_push_devices",
    )
    token = models.CharField(max_length=255, unique=True)
    device_id = models.CharField(max_length=128, blank=True, default="")
    platform = models.CharField(max_length=16, blank=True, default="android")
    is_active = models.BooleanField(default=True)
    last_seen_at = models.DateTimeField(auto_now=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["user", "is_active"], name="expo_device_user_active_idx"),
        ]

    def __str__(self):
        return f"ExpoPushDevice({self.user_id}, {self.platform})"


class EmailVerificationCode(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="email_verification_codes",
    )
    school_email = models.EmailField()
    code = models.CharField(max_length=6)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    is_used = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Verify({self.user_id}, {self.school_email})"


class PasswordResetCode(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="password_reset_codes",
    )
    email = models.EmailField()
    code = models.CharField(max_length=6)
    reset_token = models.CharField(max_length=96, null=True, blank=True)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    verified_at = models.DateTimeField(null=True, blank=True)
    is_used = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"PasswordReset({self.user_id}, {self.email})"


class Notification(models.Model):
    CHANNEL_IN_APP = "in_app"
    CHANNEL_PUSH = "push"
    CHANNEL_EMAIL = "email"

    DELIVERY_CHANNELS = [
        CHANNEL_IN_APP,
        CHANNEL_PUSH,
        CHANNEL_EMAIL,
    ]

    NOTIFICATION_TYPES = [
        ("new_match", "New Match"),
        ("message", "Message"),
        ("message_reaction", "Message Reaction"),
        ("message_request", "Message Request"),
        ("missed_call", "Missed Call"),
        ("profile_like", "Profile Like"),
        ("liked_you", "Liked You"),
        ("post_like", "Post Like"),
        ("post_comment", "Post Comment"),
        ("comment_like", "Comment Like"),
        ("profile_visit", "Profile Visit"),
        ("profile_nudge", "Profile Nudge"),
        ("story_liked", "Story Liked"),
        ("started_following", "Started Following"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sent_notifications",
    )
    notification_type = models.CharField(max_length=20, choices=NOTIFICATION_TYPES)
    delivery_channels = models.JSONField(default=list, blank=True)
    is_sent_email = models.BooleanField(default=False)
    is_sent_push = models.BooleanField(default=False)
    delivery_key = models.CharField(max_length=120, blank=True, default="")
    email_attempts = models.PositiveSmallIntegerField(default=0)
    push_attempts = models.PositiveSmallIntegerField(default=0)
    last_email_error = models.CharField(max_length=255, blank=True, default="")
    last_push_error = models.CharField(max_length=255, blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["recipient", "-created_at"],
                name="notif_recipient_created_idx",
            ),
            models.Index(
                fields=["recipient", "is_read", "-created_at"],
                name="notif_recip_read_created_idx",
            ),
            models.Index(
                fields=["recipient", "delivery_key"],
                name="notif_recip_delivery_idx",
            ),
        ]

    def __str__(self):
        return f"Notification({self.recipient_id}, {self.notification_type})"


class UserBlock(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    blocker = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="blocked_users",
    )
    blocked_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="blocked_by_users",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["blocker", "blocked_user"],
                name="unique_user_block_pair",
            )
        ]

    def __str__(self):
        return f"UserBlock({self.blocker_id} -> {self.blocked_user_id})"


class FeedbackSubmission(models.Model):
    CATEGORY_BUG = "bug"
    CATEGORY_FEATURE = "feature_request"
    CATEGORY_UI = "ui_issue"
    CATEGORY_OTHER = "other"

    CATEGORY_CHOICES = [
        (CATEGORY_BUG, "Bug"),
        (CATEGORY_FEATURE, "Feature request"),
        (CATEGORY_UI, "UI issue"),
        (CATEGORY_OTHER, "Other"),
    ]

    STATUS_NEW = "new"
    STATUS_REVIEWING = "reviewing"
    STATUS_CLOSED = "closed"

    STATUS_CHOICES = [
        (STATUS_NEW, "New"),
        (STATUS_REVIEWING, "Reviewing"),
        (STATUS_CLOSED, "Closed"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="feedback_submissions",
    )
    category = models.CharField(max_length=24, choices=CATEGORY_CHOICES)
    message = models.TextField()
    source = models.CharField(
        max_length=64, blank=True, default="settings_help_feedback"
    )
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default=STATUS_NEW)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"FeedbackSubmission({self.user_id}, {self.category})"
