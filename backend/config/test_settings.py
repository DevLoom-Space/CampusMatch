from .settings import *

# Use SQLite for tests to avoid requiring Postgres permissions in CI/dev runs
USE_POSTGRES = False
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "test_db.sqlite3",
    }
}

# Keep the test suite deterministic and independent of any production security
# environment variables that may be present in CI. The Django test client runs
# over plain HTTP, so HTTPS redirects / secure cookies would otherwise break or
# mask tests. Media serving stays enabled so tests that fetch uploaded files via
# the test client continue to work.
SECURE_SSL_REDIRECT = False
SECURE_HSTS_SECONDS = 0
SESSION_COOKIE_SECURE = False
CSRF_COOKIE_SECURE = False
SERVE_MEDIA_VIA_DJANGO = True