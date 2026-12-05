FROM node:22-alpine AS admin-build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json frontend/vite.config.js ./
COPY frontend/admin.html frontend/postcss.config.js frontend/tailwind.config.js ./
COPY frontend/src ./src
RUN npm ci && npm run build:admin

FROM python:3.13-slim AS python-build
WORKDIR /build
COPY backend/requirements.lock ./requirements.lock
RUN python -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir -r requirements.lock

FROM python:3.13-slim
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
CMD ["gunicorn", "config.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "2", "--access-logfile", "-"]
