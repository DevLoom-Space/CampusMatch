from datetime import timedelta
import os
import sys
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")
sys.path.append(str(BASE_DIR / "apps"))

# Quick-start development settings - unsuitable for production
# See https://docs.djangoproject.com/en/6.0/howto/deployment/checklist/

# # SECURITY WARNING: keep the secret key used in production secret!
SECRET_KEY = os.getenv(
    "SECRET_KEY", "django-insecure-gmkn2i+z8j@jb!7m6^1wf9m#ia+*@if!07m&@80o#ho3qxp2p7"
)

# SECURITY WARNING: don't run with debug turned on in production!
DEBUG = os.getenv("DEBUG", "false").lower() in ("1", "true", "yes")

ALLOWED_HOSTS = [
    host.strip()
    for host in os.getenv(
        "ALLOWED_HOSTS", "127.0.0.1,localhost,10.0.2.2,192.168.100.20"
    ).split(",")
    if host.strip()
]
# Railway healthchecks are sent with this Host header.
if "healthcheck.railway.app" not in ALLOWED_HOSTS:
    ALLOWED_HOSTS.append("healthcheck.railway.app")
# Email settings
# Provider defaults are selected by EMAIL_PROVIDER, but every value remains
# overridable via environment variables so swapping providers stays simple.
# Keep EMAIL_BACKEND on SMTP for real inbox delivery; console.EmailBackend is
# only for temporary local debugging.
EMAIL_PROVIDER = os.getenv("EMAIL_PROVIDER", "gmail").strip().lower()

if EMAIL_PROVIDER == "sendgrid":
    _EMAIL_DEFAULT_HOST = "smtp.sendgrid.net"
    _EMAIL_DEFAULT_PORT = "587"
    _EMAIL_DEFAULT_TLS = "true"
    _EMAIL_DEFAULT_USER = "apikey"
else:
    # Default to Gmail SMTP.
    _EMAIL_DEFAULT_HOST = "smtp.gmail.com"
    _EMAIL_DEFAULT_PORT = "587"
    _EMAIL_DEFAULT_TLS = "true"
    _EMAIL_DEFAULT_USER = ""

EMAIL_BACKEND = os.getenv(
    "EMAIL_BACKEND", "django.core.mail.backends.smtp.EmailBackend"
)
EMAIL_HOST = os.getenv("EMAIL_HOST", _EMAIL_DEFAULT_HOST)
EMAIL_PORT = int(os.getenv("EMAIL_PORT", _EMAIL_DEFAULT_PORT))
EMAIL_USE_TLS = os.getenv("EMAIL_USE_TLS", _EMAIL_DEFAULT_TLS).lower() in (
    "1",
    "true",
    "yes",
)
EMAIL_USE_SSL = os.getenv("EMAIL_USE_SSL", "false").lower() in ("1", "true", "yes")
EMAIL_HOST_USER = os.getenv("EMAIL_HOST_USER", _EMAIL_DEFAULT_USER)
EMAIL_HOST_PASSWORD = os.getenv("EMAIL_HOST_PASSWORD", "")
EMAIL_TIMEOUT = int(os.getenv("EMAIL_TIMEOUT", "20"))
DEFAULT_FROM_EMAIL = os.getenv("DEFAULT_FROM_EMAIL", "noreply@campusmatch.com")
CAMPUSMATCH_APP_URL = os.getenv("CAMPUSMATCH_APP_URL", "campusmatch://")

GOOGLE_OAUTH_CLIENT_IDS = [
    client_id.strip()
    for client_id in os.getenv("GOOGLE_OAUTH_CLIENT_IDS", "").split(",")
    if client_id.strip()
]

# Application definition

INSTALLED_APPS = [
    "daphne",
    "channels",
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "corsheaders",
    "rest_framework_simplejwt.token_blacklist",
    "accounts",
    "campuses",
    "profiles",
    "discovery",
    "matches",
    "chat",
    "payments",
    "weekly",
    "referrals",
    "moderation",
    "analytics",
    "posts",
    "stories",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "profiles.middleware.UpdateLastActiveMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"


# Database
# https://docs.djangoproject.com/en/6.0/ref/settings/#databases

USE_POSTGRES = os.getenv("USE_POSTGRES", "false").lower() in ("1", "true", "yes")

if USE_POSTGRES:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.getenv("POSTGRES_DB", "campusmatch"),
            "USER": os.getenv("POSTGRES_USER", "postgres"),
            "PASSWORD": os.getenv("POSTGRES_PASSWORD", "postgres"),
            "HOST": os.getenv("POSTGRES_HOST", "127.0.0.1"),
            "PORT": os.getenv("POSTGRES_PORT", "5432"),
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }


# Cache (Redis in prod, local memory fallback in dev)
REDIS_URL = os.getenv("REDIS_URL", "")
USE_REDIS_CACHE = os.getenv("USE_REDIS_CACHE", "false").lower() in (
    "1",
    "true",
    "yes",
)

if USE_REDIS_CACHE and REDIS_URL:
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.redis.RedisCache",
            "LOCATION": REDIS_URL,
            "TIMEOUT": 300,
        }
    }
else:
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": "campusmatch-local-cache",
            "TIMEOUT": 300,
        }
    }

# Channels layer (Redis in prod, in-memory fallback in dev)
if USE_REDIS_CACHE and REDIS_URL:
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels_redis.core.RedisChannelLayer",
            "CONFIG": {
                "hosts": [REDIS_URL],
            },
        }
    }
else:
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels.layers.InMemoryChannelLayer",
        }
    }


# Password validation
# https://docs.djangoproject.com/en/6.0/ref/settings/#auth-password-validators

AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.CommonPasswordValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.NumericPasswordValidator",
    },
]


# Internationalization
# https://docs.djangoproject.com/en/6.0/topics/i18n/

LANGUAGE_CODE = "en-us"

TIME_ZONE = "UTC"

USE_I18N = True

USE_TZ = True


# Static files (CSS, JavaScript, Images)
# https://docs.djangoproject.com/en/6.0/howto/static-files/

STATIC_URL = "static/"
MEDIA_URL = "/media/"
MEDIA_ROOT = Path(os.getenv("MEDIA_ROOT", str(BASE_DIR / "media")))


AUTH_USER_MODEL = "accounts.User"


_cors_allow_all_requested = os.getenv("CORS_ALLOW_ALL_ORIGINS", "true").lower() in (
    "1",
    "true",
    "yes",
)

CORS_ALLOW_ALL_ORIGINS = DEBUG and _cors_allow_all_requested
CORS_ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
]


REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
        "rest_framework.authentication.SessionAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
        "moderation.permissions.NotBanned",  # custom permission to check if user is banned
    ),
    "DEFAULT_THROTTLE_RATES": {
        "verify_email_request_user": os.getenv(
            "THROTTLE_VERIFY_EMAIL_REQUEST_USER", "8/hour"
        ),
        "verify_email_request_ip": os.getenv(
            "THROTTLE_VERIFY_EMAIL_REQUEST_IP", "20/hour"
        ),
        "verify_email_confirm_user": os.getenv(
            "THROTTLE_VERIFY_EMAIL_CONFIRM_USER", "30/hour"
        ),
        "verify_email_confirm_ip": os.getenv(
            "THROTTLE_VERIFY_EMAIL_CONFIRM_IP", "80/hour"
        ),
        "password_reset_request_email": os.getenv(
            "THROTTLE_PASSWORD_RESET_REQUEST_EMAIL", "120/hour"
        ),
        "password_reset_request_ip": os.getenv(
            "THROTTLE_PASSWORD_RESET_REQUEST_IP", "240/hour"
        ),
        "password_reset_verify_email": os.getenv(
            "THROTTLE_PASSWORD_RESET_VERIFY_EMAIL", "20/hour"
        ),
        "password_reset_verify_ip": os.getenv(
            "THROTTLE_PASSWORD_RESET_VERIFY_IP", "60/hour"
        ),
        "password_reset_confirm_email": os.getenv(
            "THROTTLE_PASSWORD_RESET_CONFIRM_EMAIL", "12/hour"
        ),
        "password_reset_confirm_ip": os.getenv(
            "THROTTLE_PASSWORD_RESET_CONFIRM_IP", "40/hour"
        ),
    },
}




SIMPLE_JWT = {
    # Keep access short-lived and automatically refresh it on the client.
    "ACCESS_TOKEN_LIFETIME": timedelta(
        minutes=int(os.getenv("JWT_ACCESS_MINUTES", "30"))
    ),
    # Long refresh lifetime keeps users signed in like modern social apps.
    "REFRESH_TOKEN_LIFETIME": timedelta(days=int(os.getenv("JWT_REFRESH_DAYS", "365"))),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
}


INTASEND_PUBLISHABLE_KEY = os.getenv("INTASEND_PUBLISHABLE_KEY")
INTASEND_SECRET_KEY = os.getenv("INTASEND_SECRET_KEY")
INTASEND_TEST = os.getenv("INTASEND_TEST", "true").lower() in (
    "1",
    "true",
    "yes",
)
INTASEND_CALLBACK_URL = os.getenv("INTASEND_CALLBACK_URL")


# Logging (email/debug)
LOG_LEVEL = os.getenv("LOG_LEVEL", "DEBUG" if DEBUG else "INFO").upper()

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "standard": {
            "format": "%(asctime)s %(levelname)s [%(name)s] %(message)s",
        }
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "stream": "ext://sys.stdout",
            "formatter": "standard",
        }
    },
    "loggers": {
        "django.channels.server": {
            "handlers": ["console"],
            "level": "INFO",
            "propagate": False,
        },
        "django.core.mail": {
            "handlers": ["console"],
            "level": "DEBUG" if DEBUG else "INFO",
            "propagate": False,
        },
        "accounts": {
            "handlers": ["console"],
            "level": LOG_LEVEL,
            "propagate": False,
        },
        "services.email_service": {
            "handlers": ["console"],
            "level": LOG_LEVEL,
            "propagate": False,
        },
        "services.notification_service": {
            "handlers": ["console"],
            "level": LOG_LEVEL,
            "propagate": False,
        },
    },
}
