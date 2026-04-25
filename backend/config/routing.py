"""WebSocket URL routing for Channels."""

from django.urls import path
from config.consumers import NotificationConsumer

websocket_urlpatterns = [
    path("ws/notifications/", NotificationConsumer.as_asgi()),
]
