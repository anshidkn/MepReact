"""Checked dimensions for the immutable local baseline assets."""

import hashlib
import io
import json
import re
from pathlib import Path

from PIL import Image


CATALOG_PATH = Path(__file__).resolve().parent.parent / "fixtures" / "asset-metadata.v1.json"


def generate_catalog(frontend_dir, assets):
    rows = []
    for asset in assets:
        path = frontend_dir / asset["path"]
        raw = path.read_bytes()
        digest = hashlib.sha256(raw).hexdigest()
        if digest != asset["sha256"] and path.suffix == ".svg":
            digest = hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest()
        if digest != asset["sha256"]:
            raise ValueError(f"Asset digest changed: {asset['path']}")
        if path.suffix == ".svg":
            first = raw[:1024].decode("utf-8")
            width = int(re.search(r'\bwidth="(\d+)"', first).group(1))
            height = int(re.search(r'\bheight="(\d+)"', first).group(1))
            mime = "image/svg+xml"
        else:
            with Image.open(io.BytesIO(raw)) as image:
                width, height = image.size
                mime = {"PNG": "image/png", "JPEG": "image/jpeg", "WEBP": "image/webp"}[image.format]
        rows.append({"path": asset["path"], "sha256": asset["sha256"], "width": width, "height": height, "mime": mime})
    return {"schemaVersion": "baseline-v1", "assets": rows}


def load_catalog(assets):
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    expected = {(asset["path"], asset["sha256"]) for asset in assets}
    actual = {(asset["path"], asset["sha256"]) for asset in catalog["assets"]}
    if expected != actual or len(catalog["assets"]) != len(assets):
        raise ValueError("Asset dimension catalog does not match the frozen manifest")
    if any(not isinstance(row["width"], int) or not isinstance(row["height"], int) or row["width"] <= 0 or row["height"] <= 0 for row in catalog["assets"]):
        raise ValueError("Asset dimension catalog has invalid dimensions")
    if any(row.get("mime") not in ("image/png", "image/jpeg", "image/webp", "image/svg+xml") for row in catalog["assets"]):
        raise ValueError("Asset MIME catalog is invalid")
    return {row["path"]: row for row in catalog["assets"]}
