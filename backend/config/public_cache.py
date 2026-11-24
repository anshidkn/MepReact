"""Keep every public API response out of browser and intermediary caches."""


class PublicNoStoreMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if request.path_info.startswith("/api/v1/public/"):
            response["Cache-Control"] = "no-store"
        return response
