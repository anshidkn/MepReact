import uuid

from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler


def exception_handler(exc, context):
    response = drf_exception_handler(exc, context)
    if response is None:
        return None
    code = "validation_error" if response.status_code == 400 else {
        401: "unauthenticated", 403: "forbidden", 404: "not_found",
        405: "method_not_allowed", 415: "unsupported_media_type", 429: "rate_limited",
    }.get(response.status_code, "request_error")
    error = {"code": code, "message": "Check the highlighted fields." if code == "validation_error" else str(getattr(exc, "default_detail", "Request could not be completed."))}
    if code == "validation_error":
        error["fields"] = response.data if isinstance(response.data, dict) else {"nonFieldErrors": response.data}
    response.data = {"error": error, "requestId": str(uuid.uuid4())}
    response["Cache-Control"] = "no-store"
    return response
