from django.utils import timezone


class UpdateLastActiveMiddleware:
    """
    Updates request.user.profile.last_active_at for authenticated users.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, "user", None)

        if user and user.is_authenticated:
            profile = getattr(user, "profile", None)
            if profile:
                profile.last_active_at = timezone.now()
                profile.save(update_fields=["last_active_at"])

        response = self.get_response(request)
        return response