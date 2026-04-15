from rest_framework.throttling import SimpleRateThrottle, UserRateThrottle


class BaseIPRateThrottle(SimpleRateThrottle):
    """Rate-limit by client IP, including authenticated users."""

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        if not ident:
            return None
        return self.cache_format % {"scope": self.scope, "ident": ident}


class BaseEmailRateThrottle(SimpleRateThrottle):
    """Rate-limit by normalized email for unauthenticated auth flows."""

    def get_cache_key(self, request, view):
        email = str(request.data.get("email", "")).strip().lower()
        if not email:
            return None
        return self.cache_format % {"scope": self.scope, "ident": email}


class VerifyEmailRequestUserThrottle(UserRateThrottle):
    scope = "verify_email_request_user"


class VerifyEmailRequestIPThrottle(BaseIPRateThrottle):
    scope = "verify_email_request_ip"


class VerifyEmailConfirmUserThrottle(UserRateThrottle):
    scope = "verify_email_confirm_user"


class VerifyEmailConfirmIPThrottle(BaseIPRateThrottle):
    scope = "verify_email_confirm_ip"


class PasswordResetRequestEmailThrottle(BaseEmailRateThrottle):
    scope = "password_reset_request_email"


class PasswordResetRequestIPThrottle(BaseIPRateThrottle):
    scope = "password_reset_request_ip"


class PasswordResetVerifyEmailThrottle(BaseEmailRateThrottle):
    scope = "password_reset_verify_email"


class PasswordResetVerifyIPThrottle(BaseIPRateThrottle):
    scope = "password_reset_verify_ip"


class PasswordResetConfirmEmailThrottle(BaseEmailRateThrottle):
    scope = "password_reset_confirm_email"


class PasswordResetConfirmIPThrottle(BaseIPRateThrottle):
    scope = "password_reset_confirm_ip"
