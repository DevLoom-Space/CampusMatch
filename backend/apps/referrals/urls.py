from django.urls import path
from .views import MyReferralView, ApplyReferralCodeView

urlpatterns = [
    path("me/", MyReferralView.as_view(), name="my_referrals"),
    path("apply/", ApplyReferralCodeView.as_view(), name="apply_referral"),
]