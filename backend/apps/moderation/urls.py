from django.urls import path
from .views import ReportPostView, ReportUserView

urlpatterns = [
    path("report/<uuid:user_id>/", ReportUserView.as_view(), name="report_user"),
    path("report-post/<uuid:post_id>/", ReportPostView.as_view(), name="report_post"),
]
