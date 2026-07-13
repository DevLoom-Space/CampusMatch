"""JWT authentication middleware for Django Channels WebSocket connections.

The access token is expected either in the Authorization header for native
clients or in the websocket subprotocol list for browser-compatible clients.
"""

from channels.db import database_sync_to_async
from channels.middleware import BaseMiddleware
from django.contrib.auth import get_user_model
from django.contrib.auth.models import AnonymousUser
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import AccessToken

WEBSOCKET_AUTH_SUBPROTOCOL = "campusmatch.jwt"
WEBSOCKET_AUTH_SUBPROTOCOL_PREFIX = f"{WEBSOCKET_AUTH_SUBPROTOCOL}."


def _get_scope_headers(scope):
    return {
        str(key).lower(): value.decode("utf-8")
        for key, value in scope.get("headers", [])
    }


def _extract_token_from_scope(scope):
    headers = _get_scope_headers(scope)
    authorization = headers.get("authorization", "")
    if authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
        if token:
            return token, None

    for subprotocol in scope.get("subprotocols", []) or []:
        if str(subprotocol).startswith(WEBSOCKET_AUTH_SUBPROTOCOL_PREFIX):
            token = str(subprotocol)[len(WEBSOCKET_AUTH_SUBPROTOCOL_PREFIX) :].strip()
            if token:
                return token, WEBSOCKET_AUTH_SUBPROTOCOL

    return None, None


@database_sync_to_async
def _get_user(token_key: str):
    """Validate the JWT token and return the corresponding user, or AnonymousUser."""
    User = get_user_model()
    try:
        token = AccessToken(token_key)
        user_id = token["user_id"]
        return User.objects.get(id=user_id, is_active=True)
    except (TokenError, User.DoesNotExist, KeyError):
        return AnonymousUser()


class JWTAuthMiddleware(BaseMiddleware):
    """Attach an authenticated user to the scope via JWT query param."""

    async def __call__(self, scope, receive, send):
        token, selected_subprotocol = _extract_token_from_scope(scope)

        if token:
            scope["user"] = await _get_user(token)
        else:
            scope["user"] = AnonymousUser()

        scope["selected_subprotocol"] = selected_subprotocol

        return await super().__call__(scope, receive, send)


def JWTAuthMiddlewareStack(inner):
    """Helper that wraps an ASGI app with JWTAuthMiddleware."""
    return JWTAuthMiddleware(inner)
