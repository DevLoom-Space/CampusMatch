#!/usr/bin/env python
"""Test corrected email configuration (moved to scripts to avoid test discovery)."""

import os
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from dotenv import load_dotenv

load_dotenv()

EMAIL_HOST = os.getenv("EMAIL_HOST", "smtp.gmail.com")
EMAIL_PORT = int(os.getenv("EMAIL_PORT", 587))
EMAIL_HOST_USER = os.getenv("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.getenv("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = os.getenv("EMAIL_USE_TLS", "true").lower() == "true"
DEFAULT_FROM_EMAIL = os.getenv("DEFAULT_FROM_EMAIL", "noreply@campusmatch.app")

print(f"Testing CORRECTED Email Configuration")
print(f"=" * 60)
print(f"Host: {EMAIL_HOST}")
print(f"Port: {EMAIL_PORT}")
print(f"User: {EMAIL_HOST_USER}")
print(f"Use TLS: {EMAIL_USE_TLS}")
print(f"From Email: {DEFAULT_FROM_EMAIL}")
print(f"=" * 60)

try:
    print(f"\n✓ Connecting to {EMAIL_HOST}:{EMAIL_PORT}...")
    server = smtplib.SMTP(EMAIL_HOST, EMAIL_PORT, timeout=10)

    if EMAIL_USE_TLS:
        print(f"✓ Upgrading to TLS...")
        server.starttls()

    print(f"✓ Authenticating as {EMAIL_HOST_USER}...")
    server.login(EMAIL_HOST_USER, EMAIL_HOST_PASSWORD)

    print(f"\n✓ Sending corrected test email...")
    msg = MIMEMultipart("alternative")
    msg["Subject"] = "CampusMatch Verification Test (CORRECTED)"
    msg["From"] = DEFAULT_FROM_EMAIL  # Now using authenticated Gmail address
    msg["To"] = EMAIL_HOST_USER

    text = "This is a corrected test email from CampusMatch backend.\nVerfication Code: 123456"
    html = """
    <html>
        <body style="font-family: Arial, sans-serif; color: #241733;">
            <h1>CampusMatch Corrected Email Test</h1>
            <p>This is a corrected test email from CampusMatch backend.</p>
            <div style="margin: 20px 0; padding: 15px; background: #eef1ff; border-radius: 10px; text-align: center;">
                <h2 style="font-size: 32px; letter-spacing: 6px; color: #6C47FF;">123456</h2>
            </div>
            <p>This code expires in 10 minutes.</p>
            <p>If you didn't request this, ignore it.</p>
        </body>
    </html>
    """

    part1 = MIMEText(text, "plain")
    part2 = MIMEText(html, "html")

    msg.attach(part1)
    msg.attach(part2)

    result = server.sendmail(DEFAULT_FROM_EMAIL, EMAIL_HOST_USER, msg.as_string())
    print(f"✓ Email sent successfully!")

    server.quit()

    print(f"\n✓ SUCCESS! Email configuration is now correct.")
    print(f"\nWhat was fixed:")
    print(f"  - Changed FROM: 'CampusMatch <no-reply@campusmatch.app>'")
    print(f"  - To: '{DEFAULT_FROM_EMAIL}'")
    print(f"  - This prevents Gmail from filtering emails as suspicious/spam")
    print(f"\n✓ Check your inbox ({EMAIL_HOST_USER}) for the test email")
    print(f"  This email should now deliver successfully!")

except smtplib.SMTPAuthenticationError as e:
    print(f"\n✗ Authentication failed: {e}")
except smtplib.SMTPException as e:
    print(f"\n✗ SMTP error: {e}")
except Exception as e:
    print(f"\n✗ Error: {e}")
    import traceback

    traceback.print_exc()
