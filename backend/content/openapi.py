"""Small generated OpenAPI surface for the compatible CMS v1.0.2 routes."""

import re

from django.http import JsonResponse
from django.views.decorators.http import require_GET

from content.schema import REGISTRY


def operation(method, tag, *, match=False, body=False, collection=False):
    responses = {"200": {"description": "Versioned response envelope"},
                 "400": {"description": "validation_error"}, "401": {"description": "unauthenticated"},
                 "403": {"description": "forbidden"}, "404": {"description": "not_found"},
                 "409": {"description": "conflict"}}
    item = {"tags": [tag], "operationId": method + tag.title().replace("-", ""),
            "responses": responses}
    if match:
        item["parameters"] = [{"name": "If-Match", "in": "header", "required": True,
                               "schema": {"type": "string"}, "description": "Strong draft aggregate or item ETag"}]
    if body:
        item["requestBody"] = {"required": True, "content": {"application/json": {"schema": {"type": "object"}}}}
    if collection:
        item["description"] = "Collection response is ordered by order then stable ID."
    return item


def build_schema():
    paths = {}

    def add(path, methods, tag, *, match_methods=(), body_methods=(), collection=False):
        paths[path] = {}
        for method in methods:
            item = operation(method, tag, match=method in match_methods,
                             body=method in body_methods, collection=collection)
            item["operationId"] = method + "_" + path.removeprefix("/api/v1/").replace("/", "_").replace("-", "_").replace("{", "").replace("}", "")
            item.setdefault("parameters", []).extend(
                {"name": name, "in": "path", "required": True,
                 "schema": {"type": "integer"} if name == "userId" else
                           {"type": "string", **({"format": "uuid"} if name in ("id", "revisionId") else {})}}
                for name in re.findall(r"\{([^}]+)\}", path))
            if path.startswith("/api/v1/admin/"):
                item["security"] = [{"staffSession": []}]
            paths[path][method] = item

    base = "/api/v1"
    add(base + "/admin/site", ("get", "patch"), "site", match_methods=("patch",), body_methods=("patch",))
    add(base + "/admin/pages/{key}", ("get", "patch"), "pages", match_methods=("patch",), body_methods=("patch",))
    add(base + "/admin/pages/{key}/sections", ("get",), "sections", collection=True)
    add(base + "/admin/pages/{key}/sections/{sectionKey}", ("get", "patch"), "sections", match_methods=("patch",), body_methods=("patch",))
    add(base + "/admin/pages/{key}/section-order", ("patch",), "pages", match_methods=("patch",), body_methods=("patch",))
    for stem, tag in (("site", "site"), ("pages/{key}", "pages"), ("services/{slug}", "services"), ("projects/{slug}", "projects"),
                      *((kind, kind) for kind in ("hero-slides", "partners", "industries", "testimonials"))):
        prefix = base + "/admin/" + stem
        add(prefix + "/preview", ("get",), tag)
        add(prefix + "/publish", ("post",), tag, match_methods=("post",))
        add(prefix + "/revisions", ("get",), tag, collection=True)
        add(prefix + "/restore/{revisionId}", ("post",), tag, match_methods=("post",))
    for kind in ("services", "projects", "hero-slides", "partners", "industries", "testimonials"):
        prefix = base + "/admin/" + kind
        add(prefix, ("get", "post"), kind, match_methods=("post",),
            body_methods=("post",), collection=True)
        param = "slug" if kind in ("services", "projects") else "id"
        add(prefix + "/{" + param + "}", ("get", "patch", "delete"), kind,
            match_methods=("patch", "delete"), body_methods=("patch",))
        add(prefix + "/order", ("patch",), kind, match_methods=("patch",), body_methods=("patch",))
        if kind in ("services", "projects"):
            add(prefix + "/publish-order", ("post",), kind, match_methods=("post",))
    for stem in ("site", "pages/{key}", "services", "services/{slug}", "projects", "projects/{slug}",
                 "hero-slides", "partners", "industries", "testimonials"):
        add(base + "/public/" + stem, ("get",), "public", collection=stem in ("services", "projects", "hero-slides", "partners", "industries", "testimonials"))
    add(base + "/public/version", ("get",), "public")
    for stem, methods in (("session", ("get",)), ("login", ("post",)), ("logout", ("post",)),
                          ("me", ("get",)), ("overview", ("get",)), ("roles", ("get",)),
                          ("staff", ("get", "post")), ("staff/{userId}", ("get", "patch")),
                          ("staff/{userId}/roles", ("put",)), ("staff/{userId}/invite", ("post",)),
                          ("media", ("get", "post")), ("media/{id}", ("get", "patch", "delete")),
                          ("media/{id}/usage", ("get",)), ("media/{id}/restore", ("post",)),
                          ("audit-events", ("get",)), ("submissions/contact", ("get",)),
                          ("submissions/careers", ("get",)), ("submissions/{kind}/{id}", ("get", "patch")),
                          ("submissions/careers/{id}/download", ("post",))):
        add(base + "/admin/" + stem, methods, "admin")
    add(base + "/public/contact", ("post",), "submissions")
    add(base + "/public/careers", ("post",), "submissions")
    for stem in ("media/{id}", "media/{id}/restore"):
        path = base + "/admin/" + stem
        for method in ("patch", "delete", "post"):
            if method in paths[path]:
                paths[path][method]["parameters"].insert(0, {"name": "If-Match", "in": "header", "required": True,
                                                          "schema": {"type": "string"}})
    return {"openapi": "3.1.0", "info": {"title": "MEP CMS API", "version": "1.0.2"},
            "servers": [{"url": "/"}], "x-wireApiVersion": "1.0.0",
            "x-pageSections": {key: list(sections) for key, sections in REGISTRY.items()},
            "x-sectionRegistry": {page: {key: {"type": spec[0], "contentKeys": spec[1].split(),
                                                 "mediaSlots": spec[2].split(), "recordRefKeys": spec[3].split()}
                                         for key, spec in sections.items()} for page, sections in REGISTRY.items()},
            "components": {"securitySchemes": {"staffSession": {"type": "apiKey", "in": "cookie", "name": "sessionid"}},
                           "schemas": {"Media": {"type": "object", "required": ["id", "url", "alt", "width", "height", "focalPoint"],
                                                  "properties": {"id": {"type": "string", "format": "uuid"}, "url": {"type": "string", "format": "uri"},
                                                                 "alt": {"type": "string"}, "width": {"type": ["integer", "null"]},
                                                                 "height": {"type": ["integer", "null"]}, "focalPoint": {"type": ["object", "null"]}}},
                                       "Section": {"type": "object", "required": ["key", "type", "order", "enabled", "content", "media", "recordRefs"],
                                                   "properties": {"key": {"type": "string"}, "type": {"type": "string"},
                                                                  "order": {"type": "integer", "minimum": 0}, "enabled": {"type": "boolean"},
                                                                  "content": {"type": "object"}, "media": {"type": "object"},
                                                                  "recordRefs": {"type": "object"}}}}},
            "paths": paths}


@require_GET
def schema(request):
    return JsonResponse(build_schema())
