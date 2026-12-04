from django.http import HttpResponse, JsonResponse
from django.template.loader import get_template
from django.urls import path, re_path
from django.views.decorators.cache import never_cache

from accounts import views as account_views
from accounts import admin_api
from submissions import views as submission_views
from content import public_api
from content import admin_api as content_admin_api
from content import site_admin_api, collection_admin_api
from content import openapi
from media_library import views as media_views
from services import admin_api as services_admin_api
from projects import admin_api as projects_admin_api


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
    path("api/v1/openapi.json", openapi.schema),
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
    path("api/v1/admin/media/<uuid:media_id>/usage", media_views.media_usage),
    path("api/v1/admin/media/<uuid:media_id>/restore", media_views.media_restore),
    path("api/v1/admin/media/<uuid:media_id>", media_views.media_detail),
    path("api/v1/admin/audit-events", admin_api.audit_events),
    path("api/v1/admin/site/preview", site_admin_api.preview),
    path("api/v1/admin/site/publish", site_admin_api.publish_site),
    path("api/v1/admin/site/revisions", site_admin_api.revisions),
    path("api/v1/admin/site/restore/<uuid:revision_id>", site_admin_api.restore),
    path("api/v1/admin/site", site_admin_api.detail),
    re_path(r"^api/v1/admin/(?P<kind>hero-slides|partners|industries|testimonials)/order$", collection_admin_api.order),
    re_path(r"^api/v1/admin/(?P<kind>hero-slides|partners|industries|testimonials)/preview$", collection_admin_api.preview),
    re_path(r"^api/v1/admin/(?P<kind>hero-slides|partners|industries|testimonials)/publish$", collection_admin_api.publish_collection),
    re_path(r"^api/v1/admin/(?P<kind>hero-slides|partners|industries|testimonials)/revisions$", collection_admin_api.revisions),
    re_path(r"^api/v1/admin/(?P<kind>hero-slides|partners|industries|testimonials)/restore/(?P<revision_id>[0-9a-f-]{36})$", collection_admin_api.restore),
    re_path(r"^api/v1/admin/(?P<kind>hero-slides|partners|industries|testimonials)/(?P<item_id>[0-9a-f-]{36})$", collection_admin_api.detail),
    re_path(r"^api/v1/admin/(?P<kind>hero-slides|partners|industries|testimonials)$", collection_admin_api.collection),
    path("api/v1/admin/pages/<str:key>/sections/<str:section_key>", content_admin_api.section_detail),
    path("api/v1/admin/pages/<str:key>/sections", content_admin_api.sections),
    path("api/v1/admin/pages/<str:key>/section-order", content_admin_api.section_order),
    path("api/v1/admin/pages/<str:key>/preview", content_admin_api.preview),
    path("api/v1/admin/pages/<str:key>/publish", content_admin_api.publish_page),
    path("api/v1/admin/pages/<str:key>/revisions", content_admin_api.revisions),
    path("api/v1/admin/pages/<str:key>/restore/<uuid:revision_id>", content_admin_api.restore),
    path("api/v1/admin/pages/<str:key>", content_admin_api.page_detail),
    path("api/v1/admin/services", services_admin_api.collection),
    path("api/v1/admin/services/order", services_admin_api.order),
    path("api/v1/admin/services/publish-order", services_admin_api.publish_list_order),
    path("api/v1/admin/services/<slug:slug>/preview", services_admin_api.preview),
    path("api/v1/admin/services/<slug:slug>/publish", services_admin_api.publish_service),
    path("api/v1/admin/services/<slug:slug>/revisions", services_admin_api.revisions),
    path("api/v1/admin/services/<slug:slug>/restore/<uuid:revision_id>", services_admin_api.restore),
    path("api/v1/admin/services/<slug:slug>", services_admin_api.detail),
    path("api/v1/admin/projects", projects_admin_api.collection),
    path("api/v1/admin/projects/order", projects_admin_api.order),
    path("api/v1/admin/projects/publish-order", projects_admin_api.publish_list_order),
    path("api/v1/admin/projects/<slug:slug>/preview", projects_admin_api.preview),
    path("api/v1/admin/projects/<slug:slug>/publish", projects_admin_api.publish_project),
    path("api/v1/admin/projects/<slug:slug>/revisions", projects_admin_api.revisions),
    path("api/v1/admin/projects/<slug:slug>/restore/<uuid:revision_id>", projects_admin_api.restore),
    path("api/v1/admin/projects/<slug:slug>", projects_admin_api.detail),
    path("api/v1/admin/submissions/contact", admin_api.submission_list, {"kind": "contact"}),
    path("api/v1/admin/submissions/contact/verify", submission_views.verify_contact),
    path("api/v1/admin/submissions/careers", admin_api.submission_list, {"kind": "careers"}),
    path("api/v1/admin/submissions/careers/<uuid:record_id>/download", admin_api.career_download),
    path("api/v1/admin/submissions/<str:kind>/<uuid:record_id>", admin_api.submission_detail),
    path("api/v1/public/contact", submission_views.contact),
    path("api/v1/public/careers", submission_views.careers),
    path("api/v1/public/version", public_api.version),
    path("api/v1/public/site", public_api.site),
    path("api/v1/public/pages/<str:key>", public_api.page),
    path("api/v1/public/services", public_api.services),
    path("api/v1/public/services/<slug:slug>", public_api.service),
    path("api/v1/public/projects", public_api.projects),
    path("api/v1/public/projects/<slug:slug>", public_api.project),
    path("api/v1/public/<str:kind>", public_api.collection),
    path("media/<uuid:media_id>", media_views.public_media),
    path("media/bundled/<uuid:media_id>", media_views.bundled_media),
    path("manage/", admin_shell),
    re_path(r"^manage/(?!api/|static/)[^?]*$", admin_shell),
]
