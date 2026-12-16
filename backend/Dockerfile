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
# Targeted Debian security layer (authorized 2026-12-16 for isolated local
# remediation): the pinned upstream base predates the trixie-security fixes for
# DSA-6661-1 (shadow, CVE-2026-135901), DSA-6657-1 (libzstd, CVE-2026-124851),
# DSA-6682-1 (openssl, 13 CVEs) and DSA-6693-1 (glibc, 8 CVEs). Install exactly
# the eight fixed binaries from the signed immutable Debian snapshot archive; no
# broad upgrade. The build fails if any installed version differs from the
# recorded fixed version.
RUN mv /etc/apt/sources.list.d/debian.sources /tmp/debian.sources \
    && printf 'deb [check-valid-until=no] http://snapshot.debian.org/archive/debian-security/20261215T120000Z trixie-security main\n' > /etc/apt/sources.list.d/snapshot-security.list \
    && apt-get update -qq \
    && apt-get install -y --no-install-recommends --only-upgrade \
        libc6 libc-bin libssl3t64 openssl openssl-provider-legacy passwd login.defs libzstd1 \
    && rm -f /etc/apt/sources.list.d/snapshot-security.list \
    && mv /tmp/debian.sources /etc/apt/sources.list.d/debian.sources \
    && rm -rf /var/lib/apt/lists/* \
    && test "$(dpkg-query -W -f '${Version}' libc6)" = "2.41-12+deb13u6" \
    && test "$(dpkg-query -W -f '${Version}' libc-bin)" = "2.41-12+deb13u6" \
    && test "$(dpkg-query -W -f '${Version}' libssl3t64)" = "3.5.10-1~deb13u1" \
    && test "$(dpkg-query -W -f '${Version}' openssl)" = "3.5.10-1~deb13u1" \
    && test "$(dpkg-query -W -f '${Version}' openssl-provider-legacy)" = "3.5.10-1~deb13u1" \
    && test "$(dpkg-query -W -f '${Version}' passwd)" = "1:4.17.4-2+deb13u1" \
    && test "$(dpkg-query -W -f '${Version}' login.defs)" = "1:4.17.4-2+deb13u1" \
    && test "$(dpkg-query -W -f '${Version}' libzstd1)" = "1.5.7+dfsg-1+deb13u1"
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
