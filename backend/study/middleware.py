import hmac

from django.conf import settings
from django.http import JsonResponse

OPEN_PATHS = ("/api/health",)


class AccessCodeMiddleware:
    """When ACCESS_CODE is set, every API call must send it in X-Access-Code."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        code = settings.ACCESS_CODE
        if (
            code
            and request.path.startswith("/api/")
            and request.method != "OPTIONS"
            and not request.path.startswith(OPEN_PATHS)
        ):
            given = request.headers.get("X-Access-Code", "")
            if not hmac.compare_digest(given.encode(), code.encode()):
                return JsonResponse({"detail": "Enter the access code to continue."}, status=401)
        return self.get_response(request)
