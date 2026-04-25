"""
ASGI config for config project — HTTP + WebSocket via Django Channels.
"""

import os

from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

# Initialize Django before importing any app modules
django_asgi_app = get_asgi_application()

from channels.routing import ProtocolTypeRouter, URLRouter  # noqa: E402
from channels.security.websocket import AllowedHostsOriginValidator  # noqa: E402
from chat.routing import websocket_urlpatterns as chat_urlpatterns  # noqa: E402
from config.routing import (
    websocket_urlpatterns as notification_urlpatterns,
)  # noqa: E402
from chat.middleware import JWTAuthMiddlewareStack  # noqa: E402

# Combine all WebSocket URL patterns
combined_urlpatterns = chat_urlpatterns + notification_urlpatterns

application = ProtocolTypeRouter(
    {
        "http": django_asgi_app,
        "websocket": AllowedHostsOriginValidator(
            JWTAuthMiddlewareStack(URLRouter(combined_urlpatterns))
        ),
    }
)
