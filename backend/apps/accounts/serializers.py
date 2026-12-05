import secrets
import string
import os
import json
import logging
import jwt
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.db.models.functions import Lower, Trim
from django.db.utils import NotSupportedError
from django.utils import timezone
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.tokens import RefreshToken

from campuses.models import Campus
from profiles.models import Profile
from profiles.media import get_primary_photo_url
from referrals.models import ReferralCode, Referral
from services import send_notification
from .models import FeedbackSubmission, Notification, PasswordResetCode, UserBlock
from .privacy import can_view_last_seen
from .usernames import validate_username_value

User = get_user_model()
logger = logging.getLogger(__name__)

CAMPUS_EMAIL_CONFLICT_ERROR = (
    "This campus email is already associated with another account."
)


def generate_ref_code(length=10):
    alphabet = string.ascii_uppercase + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(length))


def _normalize_email_value(value: str | None) -> str:
    return (value or "").strip().lower()


def _campus_email_is_taken(email_address: str, *, exclude_user_id=None) -> bool:
    queryset = User.objects.filter(campus_email__iexact=email_address)
    if exclude_user_id:
        queryset = queryset.exclude(id=exclude_user_id)
    return queryset.exists()


def _signup_email_conflict_rows(queryset, *, limit=10) -> list[dict[str, str]]:
    return [
        {"id": str(row["id"]), "email": row["email"]}
        for row in queryset.values("id", "email")[:limit]
    ]


def _signup_normalized_email_queryset(email_address: str):
    return (
        User.objects.exclude(email__isnull=True)
        .annotate(_signup_normalized_email=Lower(Trim("email")))
        .filter(_signup_normalized_email=email_address)
    )


class RegisterSerializer(serializers.ModelSerializer):
    email = serializers.EmailField(
        required=False,
        allow_blank=True,
        allow_null=True,
        max_length=254,
        validators=[],
    )
    password = serializers.CharField(write_only=True, min_length=8)
    username = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=24,
    )
    gender = serializers.ChoiceField(
        choices=Profile.GENDER_CHOICES,
        required=False,
        allow_blank=True,
    )
    referral_code = serializers.CharField(
        required=False, allow_blank=True, write_only=True
    )

    class Meta:
        model = User
        fields = (
            "id",
            "email",
            "phone",
            "username",
            "password",
            "gender",
            "referral_code",
        )

    def validate(self, attrs):
        email = attrs.get("email")
        phone = attrs.get("phone")

        if not email and not phone:
            raise serializers.ValidationError("Provide either email or phone.")

        return attrs

    def validate_email(self, value):
        normalized = _normalize_email_value(value)
        logger.debug(
            "Signup email validation input raw_email=%r normalized_email=%r",
            value,
            normalized,
        )

        if not normalized:
            return None

        logger.debug(
            "Signup email existence query: User.objects.filter(email__iexact=%r).exists()",
            normalized,
        )
        existing_users = User.objects.filter(email__iexact=normalized)
        if existing_users.exists():
            existing_count = existing_users.count()
            existing_rows = _signup_email_conflict_rows(existing_users)
            if existing_count > 1:
                logger.warning(
                    "Signup email duplicate candidates found via email__iexact. "
                    "No data was changed. normalized_email=%r match_count=%s sample_matches=%s",
                    normalized,
                    existing_count,
                    existing_rows,
                )
            else:
                logger.debug(
                    "Signup email already exists via email__iexact. "
                    "normalized_email=%r sample_matches=%s",
                    normalized,
                    existing_rows,
                )
            raise serializers.ValidationError("This email already exists.")

        logger.debug(
            "Signup dirty-email query: User.objects.annotate("
            "_signup_normalized_email=Lower(Trim('email'))"
            ").filter(_signup_normalized_email=%r).exists()",
            normalized,
        )
        dirty_users = _signup_normalized_email_queryset(normalized).exclude(
            email__iexact=normalized
        )
        if dirty_users.exists():
            dirty_count = dirty_users.count()
            dirty_rows = _signup_email_conflict_rows(dirty_users)
            logger.warning(
                "Signup email matched stored dirty email only after trim/lower. "
                "Blocking signup and leaving data unchanged. "
                "normalized_email=%r match_count=%s sample_matches=%s",
                normalized,
                dirty_count,
                dirty_rows,
            )
            raise serializers.ValidationError("This email already exists.")

        return normalized

    def validate_username(self, value):
        if not value.strip():
            return ""

        normalized = validate_username_value(value)
        if User.objects.filter(username__iexact=normalized).exists():
            raise serializers.ValidationError("That username is already taken.")
        return normalized

    def create(self, validated_data):
        password = validated_data.pop("password")
        gender = (validated_data.pop("gender", "") or "").strip().lower()
        ref_code = validated_data.pop("referral_code", "").strip().upper()

        try:
            user = User.objects.create_user(password=password, **validated_data)
        except IntegrityError as exc:
            normalized_email = _normalize_email_value(validated_data.get("email"))
            if normalized_email:
                logger.warning(
                    "Signup user creation hit database IntegrityError after validation. "
                    "Re-checking email conflicts. normalized_email=%r",
                    normalized_email,
                    exc_info=True,
                )
                if (
                    User.objects.filter(email__iexact=normalized_email).exists()
                    or _signup_normalized_email_queryset(normalized_email).exists()
                ):
                    raise serializers.ValidationError(
                        {"email": ["This email already exists."]}
                    ) from exc
            raise

        # Auto-create profile
        profile = Profile.objects.create(user=user)
        if gender:
            profile.gender = gender
            profile.save(update_fields=["gender"])

        # Create referral code for this user
        code = generate_ref_code()
        while ReferralCode.objects.filter(code=code).exists():
            code = generate_ref_code()
        ReferralCode.objects.create(user=user, code=code)

        # If a referral code was provided, link it
        if ref_code:
            referrer_code = (
                ReferralCode.objects.filter(code=ref_code)
                .select_related("user")
                .first()
            )
            if referrer_code and referrer_code.user_id != user.id:
                ref_obj, created = Referral.objects.get_or_create(
                    referrer=referrer_code.user, referred_user=user
                )

                # Reward after 3 successful referrals (only when newly created)
                if created:
                    ref_count = Referral.objects.filter(
                        referrer=referrer_code.user
                    ).count()
                    if ref_count >= 3:
                        referrer = referrer_code.user
                        referrer.who_liked_unlock_until = timezone.now() + timedelta(
                            hours=24
                        )
                        referrer.save(update_fields=["who_liked_unlock_until"])

        verification_payload = None
        if user.email:
            user.is_email_verified = False
            user.save(update_fields=["is_email_verified"])
            verification_payload = _send_school_email_verification_code(
                user=user,
                school_email=user.email,
                enforce_cooldown=True,
            )

        self.context["verification_payload"] = verification_payload

        return user


class LoginSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        email = (attrs.get(self.username_field) or "").strip().lower()
        password = attrs.get("password") or ""

        if not email:
            raise serializers.ValidationError({"email": ["Enter your email."]})

        if not password:
            raise serializers.ValidationError({"password": ["Enter your password."]})

        user = User.objects.filter(email__iexact=email).first()
        if not user:
            raise serializers.ValidationError(
                {"email": ["No account found with this email."]}
            )

        if not user.check_password(password):
            raise serializers.ValidationError({"password": ["Incorrect password."]})

        if not user.is_active:
            raise serializers.ValidationError({"detail": ["This account is disabled."]})

        refresh = self.get_token(user)
        return {
            "refresh": str(refresh),
            "access": str(refresh.access_token),
        }


class GoogleAuthSerializer(serializers.Serializer):
    id_token = serializers.CharField(write_only=True)
    referral_code = serializers.CharField(required=False, allow_blank=True, write_only=True)

    def validate(self, attrs):
        id_token = attrs.get("id_token", "").strip()
        if not id_token:
            raise serializers.ValidationError({"detail": ["Missing Google token."]})

        allowed_client_ids = getattr(settings, "GOOGLE_OAUTH_CLIENT_IDS", [])
        if not allowed_client_ids:
            raise serializers.ValidationError(
                {"detail": ["Google sign-up is not configured on this backend yet."]}
            )

        try:
            jwks_client = jwt.PyJWKClient(
                "https://www.googleapis.com/oauth2/v3/certs",
                timeout=10,
                cache_keys=True,
            )
            signing_key = jwks_client.get_signing_key_from_jwt(id_token)
            payload = None
            for issuer in ("https://accounts.google.com", "accounts.google.com"):
                for audience in allowed_client_ids:
                    try:
                        payload = jwt.decode(
                            id_token,
                            signing_key.key,
                            algorithms=["RS256"],
                            audience=audience,
                            issuer=issuer,
                        )
                        break
                    except jwt.InvalidAudienceError:
                        continue
                    except jwt.InvalidIssuerError:
                        continue
                if payload:
                    break
        except Exception as exc:  # pragma: no cover - network/key failure path
            raise serializers.ValidationError(
                {"detail": ["Could not verify the Google account."]}
            ) from exc

        if not payload:
            raise serializers.ValidationError(
                {"detail": ["This Google account is not authorized for this app."]}
            )

        email_verified = str(payload.get("email_verified") or "").lower() == "true"
        if not email_verified:
            raise serializers.ValidationError(
                {"detail": ["Google email verification is required."]}
            )

        email = str(payload.get("email") or "").strip().lower()
        if not email:
            raise serializers.ValidationError(
                {"detail": ["Google account did not return an email address."]}
            )

        subject = str(payload.get("sub") or "").strip()
        if not subject:
            raise serializers.ValidationError(
                {"detail": ["Google account did not return a subject identifier."]}
            )

        created = False
        ref_code = (attrs.get("referral_code") or "").strip().upper()

        try:
            with transaction.atomic():
                user = (
                    User.objects.select_for_update()
                    .filter(google_subject=subject)
                    .first()
                )

                if not user:
                    user = (
                        User.objects.select_for_update()
                        .filter(email__iexact=email)
                        .first()
                    )

                if user:
                    if user.google_subject and user.google_subject != subject:
                        raise serializers.ValidationError(
                            {"detail": ["This Google account is linked to another user."]}
                        )
                    if not user.google_subject:
                        user.google_subject = subject
                        user.save(update_fields=["google_subject"])
                else:
                    try:
                        user = User.objects.create_user(
                            email=email,
                            password=secrets.token_urlsafe(32),
                        )
                        created = True
                    except IntegrityError:
                        user = (
                            User.objects.select_for_update()
                            .filter(email__iexact=email)
                            .first()
                        )
                        if not user:
                            raise
                        if user.google_subject and user.google_subject != subject:
                            raise serializers.ValidationError(
                                {"detail": ["This Google account is linked to another user."]}
                            )

                    if user.google_subject != subject:
                        user.google_subject = subject
                        user.save(update_fields=["google_subject"])

                if not user.is_email_verified:
                    user.is_email_verified = True
                    user.save(update_fields=["is_email_verified"])

                Profile.objects.get_or_create(user=user)

                if created and ref_code:
                    referrer_code = (
                        ReferralCode.objects.filter(code=ref_code)
                        .select_related("user")
                        .first()
                    )
                    if referrer_code and referrer_code.user_id != user.id:
                        Referral.objects.get_or_create(
                            referrer=referrer_code.user,
                            referred_user=user,
                        )
        except serializers.ValidationError:
            raise
        except IntegrityError as exc:
            raise serializers.ValidationError(
                {"detail": ["Could not link the Google account safely."]}
            ) from exc

        refresh = RefreshToken.for_user(user)
        return {
            "refresh": str(refresh),
            "access": str(refresh.access_token),
            "created": created,
        }


def _resolve_campus_by_domain(domain: str):
    normalized_domain = domain.strip().lower()

    try:
        exact_match = Campus.objects.filter(
            domains__contains=[normalized_domain],
            is_active=True,
        ).first()
        if exact_match:
            return exact_match
    except NotSupportedError:
        pass

    for campus in Campus.objects.filter(is_active=True):
        for allowed_domain in campus.domains or []:
            normalized_allowed_domain = str(allowed_domain).strip().lower()
            if (
                normalized_domain == normalized_allowed_domain
                or normalized_domain.endswith(f".{normalized_allowed_domain}")
            ):
                return campus

    return None


def _resolve_email_delivery_mode(code: str | None = None):
    email_backend = settings.EMAIL_BACKEND
    delivery_mode = "email"
    debug_code = None

    if "smtp.EmailBackend" in email_backend and (
        not settings.EMAIL_HOST_USER or not settings.EMAIL_HOST_PASSWORD
    ):
        raise serializers.ValidationError(
            {
                "detail": (
                    "Email delivery is not configured. Set EMAIL_HOST_USER and "
                    "EMAIL_HOST_PASSWORD on the backend."
                )
            }
        )

    if "console.EmailBackend" in email_backend:
        delivery_mode = "console"
        if settings.DEBUG and code:
            debug_code = code

    return delivery_mode, debug_code


def _send_school_email_verification_code(
    *,
    user: User,
    school_email: str,
    enforce_cooldown: bool = True,
) -> dict:
    from .models import EmailVerificationCode

    try:
        cooldown_seconds = max(
            1, int(os.getenv("VERIFY_EMAIL_RESEND_COOLDOWN_SECONDS", "30"))
        )
    except (TypeError, ValueError):
        cooldown_seconds = 30

    if enforce_cooldown:
        latest_code = (
            EmailVerificationCode.objects.filter(user=user)
            .order_by("-created_at")
            .first()
        )
        if latest_code:
            elapsed = (timezone.now() - latest_code.created_at).total_seconds()
            if elapsed < cooldown_seconds:
                retry_after = max(1, cooldown_seconds - int(elapsed))
                raise serializers.ValidationError(
                    {
                        "detail": (
                            f"Please wait {retry_after} seconds before requesting a new code."
                        ),
                        "retry_after_seconds": retry_after,
                    }
                )

    EmailVerificationCode.objects.filter(
        user=user,
        school_email=school_email,
        is_used=False,
    ).update(is_used=True)

    code = f"{secrets.randbelow(1000000):06d}"
    expires_at = timezone.now() + timedelta(minutes=10)

    EmailVerificationCode.objects.create(
        user=user,
        school_email=school_email,
        code=code,
        expires_at=expires_at,
    )

    delivery_mode, debug_code = _resolve_email_delivery_mode(code)

    send_notification(
        recipient=user,
        notification_type="account_verification",
        context={
            "code": code,
            "recipient_email": school_email,
            "expiry_minutes": 10,
        },
        delivery_key=f"account_verification:{user.id}:{code}",
    )

    return {
        "school_email": school_email,
        "expires_in_seconds": 600,
        "resend_after_seconds": cooldown_seconds,
        "delivery_mode": delivery_mode,
        "debug_code": debug_code,
    }


class VerifySchoolEmailSerializer(serializers.Serializer):
    school_email = serializers.EmailField()

    def validate_school_email(self, value):
        school_email = _normalize_email_value(value)
        domain = school_email.split("@")[1].lower()

        campus = _resolve_campus_by_domain(domain)
        if not campus:
            raise serializers.ValidationError(
                "Campus domain not recognized. Use your valid school email."
            )

        request_user = self.context["request"].user
        if _campus_email_is_taken(school_email, exclude_user_id=request_user.id):
            raise serializers.ValidationError(CAMPUS_EMAIL_CONFLICT_ERROR)

        self.context["campus"] = campus
        return school_email

    def save(self, **kwargs):
        user = self.context["request"].user
        school_email = _normalize_email_value(self.validated_data["school_email"])
        return _send_school_email_verification_code(
            user=user,
            school_email=school_email,
            enforce_cooldown=True,
        )


class ConfirmSchoolEmailCodeSerializer(serializers.Serializer):
    school_email = serializers.EmailField()
    code = serializers.CharField(min_length=6, max_length=6)

    def validate(self, attrs):
        from .models import EmailVerificationCode

        school_email = _normalize_email_value(attrs["school_email"])
        code = attrs["code"].strip()
        user = self.context["request"].user

        domain = school_email.split("@")[-1].lower()
        campus = _resolve_campus_by_domain(domain)

        verification = (
            EmailVerificationCode.objects.filter(
                user=user,
                school_email=school_email,
                is_used=False,
            )
            .order_by("-created_at")
            .first()
        )

        if not verification:
            raise serializers.ValidationError(
                {"code": "No active verification code found."}
            )

        if timezone.now() > verification.expires_at:
            verification.is_used = True
            verification.save(update_fields=["is_used"])
            raise serializers.ValidationError(
                {"code": "Verification code has expired."}
            )

        if verification.code != code:
            verification.attempts += 1
            if verification.attempts >= 5:
                verification.is_used = True
            verification.save(update_fields=["attempts", "is_used"])
            raise serializers.ValidationError({"code": "Invalid verification code."})

        self.context["campus"] = campus
        self.context["verification"] = verification
        self.context["school_email"] = school_email
        return attrs

    def save(self, **kwargs):
        school_email = _normalize_email_value(self.context["school_email"])
        campus = self.context["campus"]
        verification = self.context["verification"]

        try:
            with transaction.atomic():
                user = User.objects.select_for_update().get(
                    pk=self.context["request"].user.pk
                )
                verification = (
                    verification.__class__.objects.select_for_update()
                    .filter(pk=verification.pk)
                    .first()
                )

                if verification is None:
                    raise serializers.ValidationError(
                        {"code": "No active verification code found."}
                    )

                if _campus_email_is_taken(school_email, exclude_user_id=user.pk):
                    raise serializers.ValidationError(
                        {"school_email": [CAMPUS_EMAIL_CONFLICT_ERROR]}
                    )

                verification.is_used = True
                verification.save(update_fields=["is_used"])

                user.campus_email = school_email
                update_fields = ["campus_email"]

                if user.email and user.email.strip().lower() == school_email:
                    user.is_email_verified = True
                    update_fields.append("is_email_verified")

                if campus:
                    user.campus = campus
                    user.is_campus_user = True
                    user.is_verified = True
                    user.verification_type = "email"
                    user.verification_status = "approved"
                    update_fields.extend(
                        [
                            "campus",
                            "is_campus_user",
                            "is_verified",
                            "verification_type",
                            "verification_status",
                        ]
                    )

                try:
                    user.save(update_fields=list(dict.fromkeys(update_fields)))
                except IntegrityError as exc:
                    raise serializers.ValidationError(
                        {"school_email": [CAMPUS_EMAIL_CONFLICT_ERROR]}
                    ) from exc

                return user
        except serializers.ValidationError:
            raise
        except IntegrityError as exc:
            raise serializers.ValidationError(
                {"school_email": [CAMPUS_EMAIL_CONFLICT_ERROR]}
            ) from exc


class RequestPasswordResetSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def validate_email(self, value):
        return value.strip().lower()

    def save(self, **kwargs):
        email = self.validated_data["email"]
        cooldown_seconds = 30
        expires_in_seconds = 600

        delivery_mode, _ = _resolve_email_delivery_mode()
        generic_payload = {
            "email": email,
            "expires_in_seconds": expires_in_seconds,
            "resend_after_seconds": cooldown_seconds,
            "delivery_mode": delivery_mode,
            "debug_code": None,
        }

        user = User.objects.filter(email__iexact=email, is_active=True).first()
        if not user:
            return generic_payload

        latest_code = (
            PasswordResetCode.objects.filter(user=user, email=email)
            .order_by("-created_at")
            .first()
        )
        if latest_code:
            elapsed = (timezone.now() - latest_code.created_at).total_seconds()
            if elapsed < cooldown_seconds:
                retry_after = max(1, cooldown_seconds - int(elapsed))
                raise serializers.ValidationError(
                    {
                        "detail": (
                            f"Please wait {retry_after} seconds before requesting a new code."
                        ),
                        "retry_after_seconds": retry_after,
                    }
                )

        PasswordResetCode.objects.filter(
            user=user,
            email=email,
            is_used=False,
        ).update(is_used=True)

        code = f"{secrets.randbelow(1000000):06d}"
        expires_at = timezone.now() + timedelta(minutes=10)
        delivery_mode, debug_code = _resolve_email_delivery_mode(code)

        PasswordResetCode.objects.create(
            user=user,
            email=email,
            code=code,
            expires_at=expires_at,
        )

        send_notification(
            recipient=user,
            notification_type="password_reset",
            context={
                "code": code,
                "recipient_email": email,
                "expiry_minutes": 10,
            },
            delivery_key=f"password_reset:{user.id}:{code}",
        )

        return {
            "email": email,
            "expires_in_seconds": expires_in_seconds,
            "resend_after_seconds": cooldown_seconds,
            "delivery_mode": delivery_mode,
            "debug_code": debug_code,
        }


class VerifyPasswordResetCodeSerializer(serializers.Serializer):
    email = serializers.EmailField()
    code = serializers.CharField(min_length=6, max_length=6)

    def validate_email(self, value):
        return value.strip().lower()

    def validate_code(self, value):
        return value.strip()

    def validate(self, attrs):
        email = attrs["email"]
        code = attrs["code"]

        reset_code = (
            PasswordResetCode.objects.filter(
                email=email,
                is_used=False,
            )
            .select_related("user")
            .order_by("-created_at")
            .first()
        )

        if not reset_code:
            raise serializers.ValidationError(
                {"code": "No active password reset code found."}
            )

        if timezone.now() > reset_code.expires_at:
            reset_code.is_used = True
            reset_code.save(update_fields=["is_used"])
            raise serializers.ValidationError(
                {"code": "Password reset code has expired."}
            )

        if reset_code.code != code:
            reset_code.attempts += 1
            if reset_code.attempts >= 5:
                reset_code.is_used = True
            reset_code.save(update_fields=["attempts", "is_used"])
            raise serializers.ValidationError({"code": "Invalid password reset code."})

        self.context["reset_code"] = reset_code
        return attrs

    def save(self, **kwargs):
        reset_code = self.context["reset_code"]
        reset_token = secrets.token_urlsafe(32)

        reset_code.reset_token = reset_token
        reset_code.verified_at = timezone.now()
        reset_code.save(update_fields=["reset_token", "verified_at"])

        return {
            "email": reset_code.email,
            "reset_token": reset_token,
        }


class ConfirmPasswordResetSerializer(serializers.Serializer):
    email = serializers.EmailField()
    reset_token = serializers.CharField()
    password = serializers.CharField(write_only=True, min_length=8)
    confirm_password = serializers.CharField(write_only=True, min_length=8)

    def validate_email(self, value):
        return value.strip().lower()

    def validate(self, attrs):
        email = attrs["email"]
        reset_token = attrs["reset_token"].strip()
        password = attrs["password"]
        confirm_password = attrs["confirm_password"]

        if password != confirm_password:
            raise serializers.ValidationError(
                {"confirm_password": "Passwords do not match."}
            )

        reset_code = (
            PasswordResetCode.objects.filter(
                email=email,
                reset_token=reset_token,
                is_used=False,
            )
            .select_related("user")
            .order_by("-verified_at", "-created_at")
            .first()
        )

        if not reset_code or not reset_code.verified_at:
            raise serializers.ValidationError(
                {
                    "reset_token": (
                        "This password reset session is invalid. Request a new code."
                    )
                }
            )

        if timezone.now() > reset_code.expires_at:
            reset_code.is_used = True
            reset_code.save(update_fields=["is_used"])
            raise serializers.ValidationError(
                {
                    "reset_token": (
                        "This password reset session has expired. Request a new code."
                    )
                }
            )

        try:
            validate_password(password, user=reset_code.user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": list(exc.messages)})

        self.context["reset_code"] = reset_code
        return attrs

    def save(self, **kwargs):
        reset_code = self.context["reset_code"]
        user = reset_code.user

        user.set_password(self.validated_data["password"])
        user.save(update_fields=["password"])

        PasswordResetCode.objects.filter(user=user, is_used=False).update(is_used=True)
        return user


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=8)
    confirm_password = serializers.CharField(write_only=True, min_length=8)

    def validate(self, attrs):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not user:
            raise serializers.ValidationError("Authentication required.")

        current_password = attrs["current_password"]
        new_password = attrs["new_password"]
        confirm_password = attrs["confirm_password"]

        if not user.check_password(current_password):
            raise serializers.ValidationError(
                {"current_password": "Current password is incorrect."}
            )

        if new_password != confirm_password:
            raise serializers.ValidationError(
                {"confirm_password": "Passwords do not match."}
            )

        try:
            validate_password(new_password, user=user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"new_password": list(exc.messages)})

        return attrs

    def save(self, **kwargs):
        request = self.context.get("request")
        user = request.user
        user.set_password(self.validated_data["new_password"])
        user.save(update_fields=["password"])
        return user


class BlockedUserSerializer(serializers.ModelSerializer):
    user_id = serializers.UUIDField(source="blocked_user_id", read_only=True)
    username = serializers.CharField(source="blocked_user.username", read_only=True)
    full_name = serializers.SerializerMethodField()
    avatar_image_url = serializers.SerializerMethodField()

    class Meta:
        model = UserBlock
        fields = (
            "id",
            "user_id",
            "username",
            "full_name",
            "avatar_image_url",
            "created_at",
        )

    def get_full_name(self, obj):
        profile = getattr(obj.blocked_user, "profile", None)
        return getattr(profile, "full_name", "") or obj.blocked_user.username

    def get_avatar_image_url(self, obj):
        profile = getattr(obj.blocked_user, "profile", None)
        return getattr(profile, "avatar_image_url", "") or ""


class BlockUserSerializer(serializers.Serializer):
    username = serializers.CharField(write_only=True, max_length=32)

    def validate_username(self, value):
        normalized_username = validate_username_value(value)
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not user:
            raise serializers.ValidationError("Authentication required.")

        try:
            blocked_user = User.objects.select_related("profile").get(
                username__iexact=normalized_username
            )
        except User.DoesNotExist as exc:
            raise serializers.ValidationError(
                "We could not find that username."
            ) from exc

        if blocked_user.id == user.id:
            raise serializers.ValidationError("You cannot block your own account.")

        if UserBlock.objects.filter(blocker=user, blocked_user=blocked_user).exists():
            raise serializers.ValidationError("That user is already blocked.")

        self.context["blocked_user"] = blocked_user
        return normalized_username

    def save(self, **kwargs):
        request = self.context["request"]
        blocked_user = self.context["blocked_user"]
        return UserBlock.objects.create(
            blocker=request.user,
            blocked_user=blocked_user,
        )


class FeedbackSubmissionSerializer(serializers.Serializer):
    category = serializers.ChoiceField(choices=FeedbackSubmission.CATEGORY_CHOICES)
    message = serializers.CharField(max_length=2000, trim_whitespace=True)
    source = serializers.CharField(
        max_length=64,
        required=False,
        allow_blank=True,
        default="settings_help_feedback",
    )

    def validate_message(self, value):
        message = (value or "").strip()
        if len(message) < 8:
            raise serializers.ValidationError(
                "Please add a little more detail so we can help properly."
            )
        return message

    def save(self, **kwargs):
        request = self.context["request"]
        return FeedbackSubmission.objects.create(
            user=request.user,
            category=self.validated_data["category"],
            message=self.validated_data["message"],
            source=self.validated_data.get("source", "settings_help_feedback"),
        )


class NotificationSerializer(serializers.ModelSerializer):
    actor_id = serializers.SerializerMethodField()
    actor_name = serializers.SerializerMethodField()
    actor_avatar = serializers.SerializerMethodField()
    metadata = serializers.SerializerMethodField()
    status_id = serializers.SerializerMethodField()
    status_owner_id = serializers.SerializerMethodField()
    liker_user_id = serializers.SerializerMethodField()
    notification_payload = serializers.SerializerMethodField()
    actor_campus = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = (
            "id",
            "notification_type",
            "delivery_channels",
            "is_sent_email",
            "is_sent_push",
            "is_read",
            "created_at",
            "actor_id",
            "actor_name",
            "actor_avatar",
            "metadata",
            "status_id",
            "status_owner_id",
            "liker_user_id",
            "actor_campus",
            "notification_payload",
        )

    def _can_view_profile_likes(self):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return False

        now = timezone.now()
        premium_ok = bool(
            user.is_premium
            and user.subscription_ends_at
            and user.subscription_ends_at > now
        )
        unlock_ok = bool(
            user.who_liked_unlock_until and user.who_liked_unlock_until > now
        )
        return premium_ok or unlock_ok

    def _can_view_profile_visits(self):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return False

        now = timezone.now()
        return bool(
            user.is_premium
            and user.subscription_ends_at
            and user.subscription_ends_at > now
        )

    def _is_profile_like_notification(self, obj):
        return obj.notification_type in ("profile_like", "liked_you")

    def _is_profile_visit_notification(self, obj):
        return obj.notification_type == "profile_visit"

    def _get_actor_profile(self, obj):
        if not obj.actor_id:
            return None
        return Profile.objects.filter(user_id=obj.actor_id).first()

    def _get_actor_first_name(self, obj):
        profile = self._get_actor_profile(obj)
        if not profile or not profile.full_name:
            return None
        return profile.full_name.strip().split()[0] or None

    def get_actor_id(self, obj):
        if (
            self._is_profile_visit_notification(obj)
            and not self._can_view_profile_visits()
        ):
            return None
        return str(obj.actor_id) if obj.actor_id else None

    def get_actor_name(self, obj):
        if (
            self._is_profile_like_notification(obj)
            and not self._can_view_profile_likes()
        ):
            return None
        profile = self._get_actor_profile(obj)
        if not profile:
            return None

        if self._is_profile_visit_notification(obj):
            return self._get_actor_first_name(obj) or profile.full_name

        return profile.full_name

    def get_actor_avatar(self, obj):
        if (
            self._is_profile_like_notification(obj)
            and not self._can_view_profile_likes()
        ):
            return None
        if (
            self._is_profile_visit_notification(obj)
            and not self._can_view_profile_visits()
        ):
            return None
        profile = self._get_actor_profile(obj)
        if not profile:
            return None
        return get_primary_photo_url(profile)

    def get_actor_campus(self, obj):
        if not obj.actor_id:
            return None
        profile = (
            Profile.objects.filter(user_id=obj.actor_id)
            .select_related("user__campus")
            .first()
        )
        if not profile or not getattr(profile.user, "campus", None):
            return None

        if (
            self._is_profile_like_notification(obj)
            and not self._can_view_profile_likes()
        ):
            return profile.user.campus.short_code
        return profile.user.campus.short_code

    def _get_metadata(self, obj):
        metadata = obj.metadata or {}
        return metadata if isinstance(metadata, dict) else {}

    def get_metadata(self, obj):
        return self._get_metadata(obj)

    def get_status_id(self, obj):
        if obj.notification_type != "story_liked":
            return None
        metadata = self._get_metadata(obj)
        return metadata.get("story_id")

    def get_status_owner_id(self, obj):
        if obj.notification_type != "story_liked":
            return None
        metadata = self._get_metadata(obj)
        return metadata.get("status_owner_id") or str(obj.recipient_id)

    def get_liker_user_id(self, obj):
        if obj.notification_type != "story_liked":
            return None
        metadata = self._get_metadata(obj)
        return metadata.get("liker_user_id") or (
            str(obj.actor_id) if obj.actor_id else None
        )

    def get_notification_payload(self, obj):
        metadata = self._get_metadata(obj)

        if self._is_profile_like_notification(obj):
            can_view = self._can_view_profile_likes()
            return {
                "type": "profile_like",
                "targetUserId": str(obj.recipient_id),
                "likerUserId": (
                    str(obj.actor_id) if (can_view and obj.actor_id) else None
                ),
                "likerCampus": self.get_actor_campus(obj),
                "likerAvatar": self.get_actor_avatar(obj) if can_view else None,
                "isPremiumViewable": can_view,
                "aggregatedLikeCount": None,
            }

        if self._is_profile_visit_notification(obj):
            can_view = self._can_view_profile_visits()
            viewer_first_name = self._get_actor_first_name(obj)
            viewer_campus = self.get_actor_campus(obj)
            return {
                "type": "profile_visit",
                "viewerUserId": (
                    str(obj.actor_id) if (can_view and obj.actor_id) else None
                ),
                "viewerFirstName": viewer_first_name,
                "viewerCampus": viewer_campus,
                "teaserLine": metadata.get("teaser_line") or "viewed your profile",
                "isPremiumViewable": can_view,
                "gatedAction": None if can_view else "upgrade_profile_viewers",
            }

        if obj.notification_type == "story_liked":
            return {
                "type": "status_like",
                "statusId": metadata.get("story_id"),
                "statusOwnerId": metadata.get("status_owner_id")
                or str(obj.recipient_id),
                "likerUserId": metadata.get("liker_user_id")
                or (str(obj.actor_id) if obj.actor_id else None),
                "storyIndex": metadata.get("story_index"),
            }

        if obj.notification_type == "post_like":
            return {
                "type": "post_like",
                "postId": metadata.get("post_id"),
            }

        if obj.notification_type == "post_comment":
            return {
                "type": "post_comment",
                "postId": metadata.get("post_id"),
                "commentId": metadata.get("comment_id"),
                "preview": metadata.get("preview"),
            }

        if obj.notification_type == "comment_like":
            return {
                "type": "comment_like",
                "postId": metadata.get("post_id"),
                "commentId": metadata.get("comment_id"),
                "preview": metadata.get("preview"),
            }

        if obj.notification_type == "new_match":
            return {
                "type": "new_match",
                "matchId": metadata.get("match_id"),
            }

        if obj.notification_type == "message":
            return {
                "type": "message",
                "matchId": metadata.get("match_id"),
                "messageId": metadata.get("message_id"),
                "preview": metadata.get("preview"),
            }

        if obj.notification_type == "message_reaction":
            return {
                "type": "message_reaction",
                "matchId": metadata.get("match_id"),
                "messageId": metadata.get("message_id"),
                "emoji": metadata.get("emoji"),
                "preview": metadata.get("preview"),
            }

        if obj.notification_type == "message_request":
            return {
                "type": "message_request",
                "requestId": metadata.get("request_id"),
                "preview": metadata.get("preview"),
            }

        if obj.notification_type == "missed_call":
            return {
                "type": "missed_call",
                "matchId": metadata.get("match_id"),
                "callId": metadata.get("call_id"),
                "callType": metadata.get("call_type"),
            }

        return {
            "type": obj.notification_type,
        }


class MeSerializer(serializers.ModelSerializer):
    campus = serializers.CharField(source="campus.short_code", read_only=True)
    subscription_plan = serializers.SerializerMethodField()
    display_handle = serializers.CharField(
        source="username", read_only=True, allow_null=True
    )

    class Meta:
        model = User
        fields = (
            "id",
            "email",
            "campus_email",
            "is_email_verified",
            "phone",
            "username",
            "display_handle",
            "campus",
            "is_verified",
            "is_campus_user",
            "is_premium",
            "subscription_ends_at",
            "boost_ends_at",
            "notifications_enabled",
            "who_liked_unlock_until",
            "is_incognito",
            "last_seen_visibility",
            "subscription_plan",
        )

    def get_subscription_plan(self, obj):
        from payments.models import PaymentTransaction

        if not obj.is_premium:
            return {
                "plan_name": "Free",
                "plan_code": "free",
                "status": "active",
                "ends_at": None,
                "duration_days": None,
            }
        now = timezone.now()
        is_active = bool(obj.subscription_ends_at and obj.subscription_ends_at > now)
        txn = (
            PaymentTransaction.objects.filter(
                user=obj,
                status=PaymentTransaction.STATUS_SUCCESS,
            )
            .select_related("plan")
            .order_by("-verified_at")
            .first()
        )
        plan_name = txn.plan.name if txn and txn.plan else "Premium"
        plan_code = txn.plan.code if txn and txn.plan else "premium"
        return {
            "plan_name": plan_name,
            "plan_code": plan_code,
            "status": "active" if is_active else "expired",
            "ends_at": (
                obj.subscription_ends_at.isoformat()
                if obj.subscription_ends_at
                else None
            ),
            "duration_days": txn.plan.duration_days if txn and txn.plan else None,
        }


class ToggleIncognitoSerializer(serializers.Serializer):
    is_incognito = serializers.BooleanField()


class PrivacySettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("last_seen_visibility",)


class PublicPresenceSerializer(serializers.Serializer):
    is_online = serializers.BooleanField()
    last_seen_at = serializers.DateTimeField(allow_null=True)
    last_seen_status = serializers.CharField(allow_null=True)
    last_seen_visible = serializers.BooleanField()

    @classmethod
    def build_payload(
        cls,
        *,
        viewer,
        target_user,
        is_online: bool,
        last_seen_at,
        fallback_status: str | None = None,
        matched_user_ids: set[str] | None = None,
    ) -> dict:
        last_seen_visible = can_view_last_seen(
            viewer,
            target_user,
            matched_user_ids=matched_user_ids,
        )

        if is_online:
            return {
                "is_online": True,
                "last_seen_at": None,
                "last_seen_status": "Online",
                "last_seen_visible": last_seen_visible,
            }

        if not last_seen_visible:
            return {
                "is_online": False,
                "last_seen_at": None,
                "last_seen_status": None,
                "last_seen_visible": False,
            }

        return {
            "is_online": False,
            "last_seen_at": last_seen_at,
            "last_seen_status": fallback_status,
            "last_seen_visible": True,
        }
