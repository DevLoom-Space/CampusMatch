from __future__ import annotations

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.template.loader import render_to_string
from django.utils.html import strip_tags

APP_NAME = "CampusMatch"


def _resolve_display_name(user) -> str:
    raw_name = (
        getattr(user, "display_name", None)
        or getattr(user, "first_name", None)
        or getattr(user, "username", None)
        or getattr(user, "email", None)
        or ""
    )

    # Normalize whitespace and title-case multi-word names before templating.
    normalized_name = " ".join(str(raw_name).strip().split()).title()
    return normalized_name or "there"


def send_templated_email(
    *,
    subject: str,
    to_email: str,
    html_template: str,
    text_template: str | None = None,
    context: dict | None = None,
    fail_silently: bool = False,
):
    safe_to_email = (to_email or "").strip()
    if not safe_to_email:
        return None

    template_context = {
        "app_name": APP_NAME,
        "from_email": getattr(
            settings, "DEFAULT_FROM_EMAIL", "noreply@campusmatch.com"
        ),
        "action_url": getattr(settings, "CAMPUSMATCH_APP_URL", "campusmatch://"),
        **(context or {}),
    }

    html_body = render_to_string(html_template, template_context)
    if text_template:
        text_body = render_to_string(text_template, template_context)
    else:
        text_body = strip_tags(html_body)

    message = EmailMultiAlternatives(
        subject=subject,
        body=text_body,
        from_email=getattr(settings, "DEFAULT_FROM_EMAIL", None),
        to=[safe_to_email],
    )
    message.attach_alternative(html_body, "text/html")
    message.send(fail_silently=fail_silently)

    return {
        "recipient_email": safe_to_email,
        "subject": subject,
    }


def send_verification_email(
    user,
    code,
    recipient_email: str | None = None,
    expiry_minutes: int = 10,
):
    email_address = (recipient_email or getattr(user, "email", None) or "").strip()
    if not email_address:
        return None

    display_name = _resolve_display_name(user)
    return send_templated_email(
        subject="Your CampusMatch verification code",
        to_email=email_address,
        html_template="emails/verification.html",
        text_template="emails/verification.txt",
        context={
            "display_name": display_name,
            "code": code,
            "expiry_minutes": expiry_minutes,
            "preview_text": "Confirm your account with your one-time code.",
            "email_title": "Verify your email",
            "email_subtitle": f"Hey {display_name}, use this code to finish confirming your CampusMatch account.",
            "action_url": getattr(settings, "CAMPUSMATCH_APP_URL", "campusmatch://"),
        },
        fail_silently=False,
    )


def send_password_reset_email(
    user,
    code,
    recipient_email: str | None = None,
    expiry_minutes: int = 10,
):
    email_address = (recipient_email or getattr(user, "email", None) or "").strip()
    if not email_address:
        return None

    display_name = _resolve_display_name(user)
    return send_templated_email(
        subject="Reset your CampusMatch password",
        to_email=email_address,
        html_template="emails/password_reset.html",
        text_template="emails/password_reset.txt",
        context={
            "display_name": display_name,
            "code": code,
            "expiry_minutes": expiry_minutes,
            "preview_text": "Use this one-time code to reset your password.",
            "email_title": "Reset your password",
            "email_subtitle": f"Hey {display_name}, we received a request to reset your CampusMatch password. Never share this code with anyone.",
            "action_url": getattr(settings, "CAMPUSMATCH_APP_URL", "campusmatch://"),
        },
        fail_silently=False,
    )


def send_welcome_email(user, recipient_email: str | None = None):
    email_address = (recipient_email or getattr(user, "email", None) or "").strip()
    if not email_address:
        return None

    display_name = _resolve_display_name(user)
    return send_templated_email(
        subject="Welcome to CampusMatch",
        to_email=email_address,
        html_template="emails/welcome.html",
        text_template="emails/welcome.txt",
        context={
            "display_name": display_name,
            "preview_text": "Welcome to CampusMatch. Your campus social life starts here.",
            "email_title": "Welcome aboard",
            "email_subtitle": f"Hey {display_name}, your profile is live. Start chatting and discovering your campus circle.",
            "action_url": getattr(settings, "CAMPUSMATCH_APP_URL", "campusmatch://"),
        },
        fail_silently=False,
    )


def send_notification_email(
    user,
    *,
    subject: str,
    heading: str,
    message: str,
    recipient_email: str | None = None,
):
    email_address = (recipient_email or getattr(user, "email", None) or "").strip()
    if not email_address:
        return None

    display_name = _resolve_display_name(user)
    return send_templated_email(
        subject=subject,
        to_email=email_address,
        html_template="emails/notification.html",
        text_template="emails/notification.txt",
        context={
            "display_name": display_name,
            "preview_text": message,
            "email_title": heading,
            "email_subtitle": f"Hey {display_name}, {message}",
            "notification_message": message,
            "action_url": getattr(settings, "CAMPUSMATCH_APP_URL", "campusmatch://"),
        },
        fail_silently=False,
    )
