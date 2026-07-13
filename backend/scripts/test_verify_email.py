#!/usr/bin/env python
"""Test verification email sending - moved to scripts to avoid test discovery."""

import os
import sys
import django
from pathlib import Path

# Setup Django
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# Check if Django can be set up
try:
    django.setup()
    print("✓ Django setup successful")
except Exception as e:
    print(f"⚠ Django setup failed: {e}")
    print("  Attempting to import directly...")

# Try to import and run email sending
try:
    from django.template.loader import render_to_string
    from django.conf import settings

    # Test template rendering first
    print("\n1. Testing template rendering...")
    context = {
        "app_name": "CampusMatch",
        "from_email": settings.DEFAULT_FROM_EMAIL,
        "display_name": "Test User",
        "code": "123456",
        "expiry_minutes": 10,
        "preview_text": "Confirm your account with your one-time code.",
        "email_title": "Verify your email",
        "email_subtitle": "Use this code to finish confirming your CampusMatch account.",
    }

    html_body = render_to_string("emails/verification.html", context)
    print(f"   ✓ HTML template rendered ({len(html_body)} bytes)")

    # Check if code is in the rendered HTML
    if "123456" in html_body:
        print("   ✓ Verification code is present in rendered HTML")
    else:
        print("   ✗ ERROR: Verification code NOT found in rendered HTML!")
        print(f"   First 500 chars: {html_body[:500]}")

    # Check if display name is in the HTML
    if "Test User" in html_body:
        print("   ✓ Display name is present in rendered HTML")
    else:
        print("   ✗ ERROR: Display name NOT found in rendered HTML!")

    # Now try the full email sending
    print("\n2. Testing email sending...")
    from services.email_service import send_verification_email
    from django.contrib.auth import get_user_model

    User = get_user_model()

    # Create or get test user using the project's manager (avoids model-specific fields)
    test_email = "test_verification_email_function@example.com"
    test_user = User.objects.filter(email=test_email).first()
    created = False
    if not test_user:
        # Use the custom manager to create a valid user record
        test_user = User.objects.create_user(
            email=test_email,
            password="testpass123",
            username="test_verification_user",
        )
        created = True
        print(f"   Created test user: {test_user.email}")
    else:
        print(f"   Using existing test user: {test_user.email}")

    # Send verification email
    result = send_verification_email(
        test_user,
        code="654321",
        recipient_email="test_verification_email_function@example.com",
        expiry_minutes=10,
    )

    if result:
        print(f"   ✓ Email sent successfully")
        print(f"   Recipient: {result.get('recipient_email')}")
        print(f"   Subject: {result.get('subject')}")
    else:
        print(f"   ✗ Email sending returned None")

    print("\n3. Check your inbox for the test email")
    print("   Subject: 'Your CampusMatch verification code'")
    print(f"   To: test_verification_email_function@example.com")

except Exception as e:
    print(f"✗ Error: {e}")
    import traceback

    traceback.print_exc()
