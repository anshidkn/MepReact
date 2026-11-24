import uuid

from django.http import JsonResponse


VERSION = "1.0.0"


def success(data, status=200, **meta):
    response = JsonResponse({"data": data, "meta": {"apiVersion": VERSION, **meta}}, status=status)
    response["Cache-Control"] = "no-store"
    return response


def failure(code, status, message, fields=None, retry_after=None):
    error = {"code": code, "message": message}
    if code == "validation_error":
        error["fields"] = fields or {}
    response = JsonResponse({"error": error, "requestId": str(uuid.uuid4())}, status=status)
    response["Cache-Control"] = "no-store"
    if retry_after is not None:
        response["Retry-After"] = str(retry_after)
    return response


def csrf_failure(request, reason=""):
    return failure("forbidden", 403, "CSRF verification failed.")
