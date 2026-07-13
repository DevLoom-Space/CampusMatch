from .settings import *

# Use SQLite for tests to avoid requiring Postgres permissions in CI/dev runs
USE_POSTGRES = False
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "test_db.sqlite3",
    }
}
