#!/usr/bin/env python
"""Test Django email backend directly (moved to scripts to avoid test discovery)."""

import os
import sys
import django

# Setup Django
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

try:
    django.setup()
except Exception as e:
    print(f"Failed to setup Django: {e}")
    print("Trying alternative approach...")

from django.core.mail import EmailMultiAlternatives
from django.conf import settings

print(f"Testing Django Email Backend")
print(f"=" * 50)
print(f"EMAIL_BACKEND: {settings.EMAIL_BACKEND}")
print(f"EMAIL_HOST: {settings.EMAIL_HOST}")
print(f"EMAIL_PORT: {settings.EMAIL_PORT}")
print(f"EMAIL_HOST_USER: {settings.EMAIL_HOST_USER}")
print(f"EMAIL_USE_TLS: {settings.EMAIL_USE_TLS}")
print(f"DEFAULT_FROM_EMAIL: {settings.DEFAULT_FROM_EMAIL}")
print(f"=" * 50)

try:
    print(f"\nSending test email via Django backend...")

    message = EmailMultiAlternatives(
        subject="CampusMatch Django Test",
        body="This is a test email from Django.",
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[settings.EMAIL_HOST_USER],
    )

    html_body = "<html><body><h1>Django Test</h1><p>This is a test email from CampusMatch Django backend.</p></body></html>"
    message.attach_alternative(html_body, "text/html")

    result = message.send(fail_silently=False)
    print(f"✓ Email sent successfully (sent to {result} recipients)")
    print(f"  Check your inbox ({settings.EMAIL_HOST_USER}) for the test email.")

except Exception as e:
    print(f"✗ Error: {e}")
    import traceback

    traceback.print_exc()
