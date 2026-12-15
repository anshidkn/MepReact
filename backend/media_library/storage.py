"""Public image validation and signed Cloudinary uploads.

The adapter stores only public IDs and HTTPS delivery URLs in the database.
Originals stay in the source library or the approved storage provider.
"""

import base64
import hashlib
import io
import json
import re
import secrets
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote, urlparse

from django.conf import settings
from PIL import Image, UnidentifiedImageError


MAX_IMAGE_BYTES = 10 * 1024 * 1024
RASTER_FORMATS = {"PNG": ("image/png", ".png"), "JPEG": ("image/jpeg", ".jpg"), "WEBP": ("image/webp", ".webp")}


class MediaDeliveryError(Exception):
    pass


@dataclass(frozen=True)
class InspectedImage:
    mime: str
    width: int
    height: int
    size: int
    sha256: str
    suffix: str

def _validate_image_dimensions(width, height):
    if (
        width < 1
        or height < 1
        or width > 8000
        or height > 8000
        or width * height > 50_000_000
    ):
        raise MediaDeliveryError(
            "Image dimensions are unsupported."
        )

def inspect_image(raw, claimed_mime=None, allow_svg=False):
    if not raw or len(raw) > MAX_IMAGE_BYTES:
        raise MediaDeliveryError("Image must contain at most 10 MiB of data.")
    if allow_svg and raw.lstrip().startswith((b"<svg", b"<?xml")):
        if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
            raise MediaDeliveryError("SVG declarations are not permitted.")
        try:
            root = ET.fromstring(raw)
            if root.tag != "{http://www.w3.org/2000/svg}svg":
                raise ValueError
            width = int(float(re.match(r"\d+(?:\.\d+)?", root.attrib["width"]).group()))
            height = int(float(re.match(r"\d+(?:\.\d+)?", root.attrib["height"]).group()))
        except (ET.ParseError, KeyError, ValueError, AttributeError):
            raise MediaDeliveryError("Invalid SVG image.")
        for element in root.iter():
            if element.tag.rsplit("}", 1)[-1] in {"script", "foreignObject"}:
                raise MediaDeliveryError("Active SVG content is not permitted.")
            for name, value in element.attrib.items():
                if name.rsplit("}", 1)[-1] not in {"href", "src"}:
                    continue
                reference = str(value).strip()
                if reference.startswith("#"):
                    continue
                match = re.fullmatch(r"data:(image/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)", reference)
                if match:
                    try:
                        inspect_image(base64.b64decode(match.group(2), validate=True), match.group(1))
                    except (ValueError, MediaDeliveryError):
                        raise MediaDeliveryError("Invalid embedded SVG image.")
                    continue
                raise MediaDeliveryError("External SVG references are not permitted.")
        mime, suffix = "image/svg+xml", ".svg"
    else:
        try:
            with Image.open(io.BytesIO(raw)) as image:
                fmt, width, height = image.format, image.width, image.height

                if fmt not in RASTER_FORMATS:
                    raise MediaDeliveryError("Unsupported image format.")

                _validate_image_dimensions(width, height)

                image.verify()

            with Image.open(io.BytesIO(raw)) as image:
                image.load()
        except (
            UnidentifiedImageError,
            OSError,
            ValueError,
            SyntaxError,
            EOFError,
            Image.DecompressionBombError,
        ):
            raise MediaDeliveryError("Invalid image data.")
        mime, suffix = RASTER_FORMATS[fmt]
    _validate_image_dimensions(width, height)
    if claimed_mime and claimed_mime != mime:
        raise MediaDeliveryError("Image MIME type does not match its bytes.")
    return InspectedImage(mime, width, height, len(raw), hashlib.sha256(raw).hexdigest(), suffix)


def bundled_source(media):
    if not media.source_path or not media.source_path.startswith("src/assets/"):
        raise MediaDeliveryError("Bundled source path is invalid.")
    root = Path(settings.BUNDLED_ASSET_ROOT).resolve()
    target = (root / media.source_path.removeprefix("src/assets/")).resolve()
    if root not in target.parents or not target.is_file():
        raise MediaDeliveryError("Bundled original is unavailable.")
    return target


def bundled_delivery_allowed():
    return settings.ENVIRONMENT in ("local", "test") or (
        settings.ENVIRONMENT == "staging" and settings.PUBLIC_MEDIA_DRIVER == "bundled"
    )


@lru_cache(maxsize=1)
def baseline_mimes():
    from content.asset_catalog import CATALOG_PATH
    return {row["path"]: row["mime"] for row in json.loads(CATALOG_PATH.read_text(encoding="utf-8"))["assets"]}


def cloudinary_url(media):
    value = media.external_url
    cloud_name = settings.CLOUDINARY_CLOUD_NAME
    parsed = urlparse(value)
    suffix = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/svg+xml": ".svg"}.get(media.mime)
    if (media.provider != "cloudinary" or not media.provider_key or not cloud_name or
            parsed.scheme != "https" or parsed.netloc != "res.cloudinary.com" or
            not re.match(rf"^/{re.escape(cloud_name)}/image/upload/v\d+/", parsed.path) or not suffix or
            not parsed.path.endswith("/" + media.provider_key + suffix) or parsed.query or parsed.fragment):
        raise MediaDeliveryError("Cloudinary delivery URL is incomplete.")
    return value


def delivery_url(media):
    if media.state != "ready":
        raise MediaDeliveryError("Media is not ready.")
    if media.provider == "cloudinary":
        return cloudinary_url(media)
    if media.provider == "external_url" and media.external_url.startswith("https://"):
        return media.external_url
    if media.provider == "bundled" and bundled_delivery_allowed():
        bundled_source(media)
        return f"/media/bundled/{media.id}"
    if media.provider == "local" and settings.ENVIRONMENT in ("local", "test") and settings.PUBLIC_MEDIA_DRIVER == "local":
        root = Path(settings.PUBLIC_MEDIA_ROOT).resolve()
        target = (root / media.provider_key).resolve()
        if target.parent == root and target.is_file():
            return f"/media/{media.id}"
    raise MediaDeliveryError("Public media delivery is incomplete.")


class CloudinaryAdapter:
    def __init__(self):
        self.cloud = settings.CLOUDINARY_CLOUD_NAME
        self.key = settings.CLOUDINARY_API_KEY
        self.secret = settings.CLOUDINARY_API_SECRET
        if not all((self.cloud, self.key, self.secret)) or not re.fullmatch(r"[A-Za-z0-9_-]+", self.cloud):
            raise MediaDeliveryError("Cloudinary server credentials are unavailable.")

    def _post(self, raw, filename, public_id):
        boundary = "mep" + secrets.token_hex(16)
        parts = []
        for name, value in (("public_id", public_id), ("overwrite", "false")):
            parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n".encode())
        safe_filename = re.sub(r'[\r\n"\\]', "_", Path(filename).name)
        parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{safe_filename}\"\r\nContent-Type: application/octet-stream\r\n\r\n".encode() + raw + b"\r\n")
        parts.append(f"--{boundary}--\r\n".encode())
        auth = base64.b64encode(f"{self.key}:{self.secret}".encode()).decode()
        request = urllib.request.Request(
            f"https://api.cloudinary.com/v1_1/{quote(self.cloud)}/image/upload",
            data=b"".join(parts), method="POST",
            headers={"Authorization": "Basic " + auth, "Content-Type": f"multipart/form-data; boundary={boundary}"},
        )
        try:
            with urllib.request.urlopen(request, timeout=45) as response:
                return json.loads(response.read(64 * 1024))
        except (urllib.error.URLError, ValueError, OSError) as exc:
            raise MediaDeliveryError("Cloudinary upload failed.") from exc

    def upload(self, raw, filename, public_id, inspected):
        if not re.fullmatch(r"[A-Za-z0-9_/-]+", public_id) or ".." in public_id:
            raise MediaDeliveryError("Invalid Cloudinary public ID.")
        result = self._post(raw, filename, public_id)
        if not isinstance(result, dict):
            raise MediaDeliveryError("Cloudinary returned an invalid response.")
        version = result.get("version")
        signature = result.get("signature", "")
        signed_value = f"public_id={public_id}&version={version}{self.secret}".encode()
        expected_signatures = (hashlib.sha1(signed_value).hexdigest(), hashlib.sha256(signed_value).hexdigest())
        if (result.get("public_id") != public_id or not isinstance(version, int) or isinstance(version, bool) or
                not isinstance(signature, str) or
                not any(secrets.compare_digest(signature, expected) for expected in expected_signatures) or
                result.get("resource_type") != "image" or result.get("type") != "upload" or
                result.get("bytes") != inspected.size or result.get("width") != inspected.width or
                result.get("height") != inspected.height or result.get("format") != inspected.suffix.lstrip(".") or
                result.get("etag") != hashlib.md5(raw, usedforsecurity=False).hexdigest()):
            raise MediaDeliveryError("Cloudinary response did not match the uploaded original.")
        value = result.get("secure_url", "")
        if not isinstance(value, str):
            raise MediaDeliveryError("Cloudinary returned an invalid delivery URL.")
        parsed = urlparse(value)
        if (parsed.scheme != "https" or parsed.netloc != "res.cloudinary.com" or
                not parsed.path.startswith(f"/{self.cloud}/image/upload/v{version}/") or
                not parsed.path.endswith("/" + public_id + inspected.suffix) or parsed.query or parsed.fragment):
            raise MediaDeliveryError("Cloudinary returned an invalid delivery URL.")
        return {"public_id": public_id, "secure_url": value}
