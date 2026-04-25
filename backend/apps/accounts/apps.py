from django.apps import AppConfig


class AccountsConfig(AppConfig):
    name = "accounts"

    def ready(self):
        """Register signal handlers when app is ready."""
        import accounts.signals  # noqa: F401
