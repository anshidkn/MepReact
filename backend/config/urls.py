from django.http import HttpResponse, JsonResponse
from django.template.loader import get_template
from django.urls import path, re_path
from django.views.decorators.cache import never_cache

from accounts import views as account_views
from accounts import admin_api
from submissions import views as submission_views
from content import public_api
from media_library import views as media_views


def healthz(request):
    return JsonResponse({"status": "ok"})


@never_cache
def admin_shell(request):
    try:
        html = get_template("admin_spa.html").render()
    except Exception:
        return HttpResponse("Admin bundle is not installed.", status=503, content_type="text/plain")
    return HttpResponse(html, content_type="text/html")


urlpatterns = [
    path("healthz", healthz),
    path("api/v1/admin/session", account_views.session),
    path("api/v1/admin/login", account_views.login_view),
    path("api/v1/admin/logout", account_views.logout_view),
    path("api/v1/admin/me", account_views.me),
    path("api/v1/admin/overview", admin_api.overview),
    path("api/v1/admin/roles", admin_api.roles),
    path("api/v1/admin/staff", admin_api.staff_collection),
    path("api/v1/admin/staff/<int:user_id>", admin_api.staff_detail),
    path("api/v1/admin/staff/<int:user_id>/roles", admin_api.staff_roles),
    path("api/v1/admin/staff/<int:user_id>/invite", admin_api.staff_invite),
    path("api/v1/admin/media", media_views.media_collection),
    path("api/v1/admin/media/<uuid:media_id>", media_views.media_detail),
    path("api/v1/admin/audit-events", admin_api.audit_events),
    path("api/v1/admin/submissions/contact", admin_api.submission_list, {"kind": "contact"}),
    path("api/v1/admin/submissions/careers", admin_api.submission_list, {"kind": "careers"}),
    path("api/v1/admin/submissions/careers/<uuid:record_id>/download", admin_api.career_download),
    path("api/v1/admin/submissions/<str:kind>/<uuid:record_id>", admin_api.submission_detail),
    path("api/v1/public/contact", submission_views.contact),
    path("api/v1/public/careers", submission_views.careers),
    path("api/v1/public/site", public_api.site),
    path("api/v1/public/pages/<str:key>", public_api.page),
    path("api/v1/public/services", public_api.services),
    path("api/v1/public/services/<slug:slug>", public_api.service),
    path("api/v1/public/projects", public_api.projects),
    path("api/v1/public/projects/<slug:slug>", public_api.project),
    path("api/v1/public/<str:kind>", public_api.collection),
    path("media/<uuid:media_id>", media_views.public_media),
    path("manage/", admin_shell),
    re_path(r"^manage/(?!api/|static/)[^?]*$", admin_shell),
]
