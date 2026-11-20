from django.http import HttpResponse, JsonResponse
from django.template.loader import get_template
from django.urls import path, re_path
from django.views.decorators.cache import never_cache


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
    path("manage/", admin_shell),
    re_path(r"^manage/(?!api/|static/)[^?]*$", admin_shell),
]
