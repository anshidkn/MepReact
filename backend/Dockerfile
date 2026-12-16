# Base digest pins recorded 2026-12-15 (Asia/Calcutta) for reproducible supply-chain review.
# node:22-alpine sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498
FROM node:22-alpine@sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498 AS admin-build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json frontend/vite.config.js ./
COPY frontend/admin.html frontend/postcss.config.js frontend/tailwind.config.js ./
COPY frontend/src ./src
RUN npm ci && npm run build:admin

# python:3.13-slim sha256:168d3a5d10f2152f8e8d77b6843ac82c22a846cfefeef7afdf9aa630404e82a7
FROM python:3.13-slim@sha256:168d3a5d10f2152f8e8d77b6843ac82c22a846cfefeef7afdf9aa630404e82a7 AS python-build
WORKDIR /build
COPY backend/requirements.lock ./requirements.lock
RUN python -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir -r requirements.lock

# python:3.13-slim sha256:168d3a5d10f2152f8e8d77b6843ac82c22a846cfefeef7afdf9aa630404e82a7
FROM python:3.13-slim@sha256:168d3a5d10f2152f8e8d77b6843ac82c22a846cfefeef7afdf9aa630404e82a7
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH=/opt/venv/bin:$PATH
WORKDIR /app/backend
COPY --from=python-build /opt/venv /opt/venv
COPY backend/ ./
COPY docs/content/fixtures/baseline-content.v1.json docs/content/fixtures/assets.sha256.v1.json docs/content/fixtures/manifest.v1.json ./fixtures/
COPY docs/architecture/examples/contact-form.section.json docs/architecture/examples/career-form.section.json ./fixtures/
COPY --from=admin-build /app/frontend/dist-admin/admin.html ./templates/admin_spa.html
COPY --from=admin-build /app/frontend/dist-admin/assets/ ./static/admin/assets/
RUN addgroup --system mep && adduser --system --ingroup mep mep \
    && mkdir -p staticfiles /app/dev-media \
    && MEP_ENVIRONMENT=test python manage.py collectstatic --noinput \
    && chown -R mep:mep /app/backend /app/dev-media
USER mep
EXPOSE 8000
CMD ["gunicorn", "config.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "1", "--threads", "4", "--env", "MEP_WSGI_WORKERS=1", "--no-control-socket", "--access-logfile", "-"]
