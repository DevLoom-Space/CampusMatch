from django.urls import path
from .views import (
    PurchaseBoostView,
    InitiateSubscriptionPaymentView,
    DarajaStkCallbackView,
)

urlpatterns = [
    path("boost/purchase/", PurchaseBoostView.as_view(), name="purchase_boost"),
    path(
        "mpesa/stk/initiate/",
        InitiateSubscriptionPaymentView.as_view(),
        name="initiate_subscription",
    ),
    path(
        "mpesa/stk/callback/",
        DarajaStkCallbackView.as_view(),
        name="mpesa_stk_callback",
    ),
]
