#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

: "${VITE_PUBLIC_SITE_URL:?Set the HTTPS origin of the public static site}"
python -m pip install -r backend/requirements.lock
python backend/manage.py generate_asset_catalog --check --fixture docs/content/fixtures/baseline-content.v1.json
npm --prefix frontend ci --include=dev
npm --prefix frontend run build:admin
mkdir -p backend/templates backend/static/admin/assets
cp frontend/dist-admin/admin.html backend/templates/admin_spa.html
cp -R frontend/dist-admin/assets/. backend/static/admin/assets/
python backend/manage.py collectstatic --noinput
