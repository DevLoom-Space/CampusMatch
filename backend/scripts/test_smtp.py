#!/usr/bin/env python
"""Test SMTP connection and email delivery (moved to scripts to avoid test discovery)."""

import os
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

# Load environment variables
from dotenv import load_dotenv

load_dotenv()

EMAIL_HOST = os.getenv("EMAIL_HOST", "smtp.gmail.com")
EMAIL_PORT = int(os.getenv("EMAIL_PORT", 587))
EMAIL_HOST_USER = os.getenv("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.getenv("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = os.getenv("EMAIL_USE_TLS", "true").lower() == "true"
DEFAULT_FROM_EMAIL = os.getenv("DEFAULT_FROM_EMAIL", "noreply@campusmatch.app")

print(f"Testing SMTP Configuration")
print(f"=" * 50)
print(f"Host: {EMAIL_HOST}")
print(f"Port: {EMAIL_PORT}")
print(f"User: {EMAIL_HOST_USER}")
print(f"Use TLS: {EMAIL_USE_TLS}")
print(f"From Email: {DEFAULT_FROM_EMAIL}")
print(f"=" * 50)

try:
    print(f"\n1. Connecting to {EMAIL_HOST}:{EMAIL_PORT}...")
    server = smtplib.SMTP(EMAIL_HOST, EMAIL_PORT, timeout=10)
    print("   ✓ Connection established")

    if EMAIL_USE_TLS:
        print(f"\n2. Upgrading to TLS...")
        server.starttls()
        print("   ✓ TLS upgrade successful")

    print(f"\n3. Authenticating as {EMAIL_HOST_USER}...")
    server.login(EMAIL_HOST_USER, EMAIL_HOST_PASSWORD)
    print("   ✓ Authentication successful")

    print(f"\n4. Sending test email...")
    msg = MIMEMultipart("alternative")
    msg["Subject"] = "CampusMatch Test Email"
    msg["From"] = DEFAULT_FROM_EMAIL
    msg["To"] = EMAIL_HOST_USER

    text = "This is a test email from CampusMatch backend."
    html = "<html><body><h1>CampusMatch Test Email</h1><p>This is a test email from CampusMatch backend.</p></body></html>"

    part1 = MIMEText(text, "plain")
    part2 = MIMEText(html, "html")

    msg.attach(part1)
    msg.attach(part2)

    server.sendmail(DEFAULT_FROM_EMAIL, EMAIL_HOST_USER, msg.as_string())
    print("   ✓ Test email sent successfully!")

    server.quit()
    print("\n5. Connection closed")
    print(f"\n✓ All checks passed! Email is configured correctly.")
    print(f"  Check your inbox ({EMAIL_HOST_USER}) for the test email.")

except smtplib.SMTPAuthenticationError as e:
    print(f"\n✗ Authentication failed: {e}")
    print(f"  Check EMAIL_HOST_USER and EMAIL_HOST_PASSWORD in .env")
except smtplib.SMTPException as e:
    print(f"\n✗ SMTP error: {e}")
except Exception as e:
    print(f"\n✗ Error: {e}")
