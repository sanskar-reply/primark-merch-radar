# =============================================================================
# Primark Watch.it — Slim Unified Cloud Run Container
# Runs Next.js 15 standalone server on $PORT (8080) proxying /api/* -> FastAPI on 127.0.0.1:8000
# =============================================================================

# Stage 1: Build Next.js standalone frontend
FROM node:20-bookworm-slim AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ARG NEXT_PUBLIC_FIREBASE_API_KEY=""
ARG NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=""
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID=""
ARG NEXT_PUBLIC_FIREBASE_APP_ID=""
ENV NEXT_PUBLIC_API_URL=/api
ENV NEXT_PUBLIC_FIREBASE_API_KEY=$NEXT_PUBLIC_FIREBASE_API_KEY
ENV NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=$NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
ENV NEXT_PUBLIC_FIREBASE_PROJECT_ID=$NEXT_PUBLIC_FIREBASE_PROJECT_ID
ENV NEXT_PUBLIC_FIREBASE_APP_ID=$NEXT_PUBLIC_FIREBASE_APP_ID
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx next build

# Stage 2: Build minimal Python backend virtualenv with uv
FROM python:3.13-slim-bookworm AS backend-builder
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
WORKDIR /app/backend
COPY backend/pyproject.toml backend/uv.lock backend/README.md ./
RUN uv sync --frozen --no-dev \
    && find /app/backend/.venv -type d -name "__pycache__" -exec rm -rf {} + \
    && find /app/backend/.venv -type d -name "tests" -exec rm -rf {} +

# Stage 3: Minimal Production Runtime (Python 3.13 + Node 20 binary only)
FROM python:3.13-slim-bookworm AS runtime
WORKDIR /app

# Only curl + ca-certificates for health check & TLS; copy Node 20 binary directly (no npm/npx/gnupg)
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=frontend-builder /usr/local/bin/node /usr/local/bin/node

# Copy backend production code + prebuilt virtualenv only
COPY --from=backend-builder /app/backend/.venv /app/backend/.venv
COPY backend/src /app/backend/src

# Copy Next.js standalone production bundle only (excludes dev node_modules, TS source & build cache)
COPY --from=frontend-builder /app/frontend/.next/standalone /app/frontend
COPY --from=frontend-builder /app/frontend/.next/static /app/frontend/.next/static
COPY --from=frontend-builder /app/frontend/public /app/frontend/public

# Entrypoint script & non-root user hardening
COPY docker-entrypoint.sh /app/docker-entrypoint.sh
RUN chmod +x /app/docker-entrypoint.sh \
    && adduser --system --uid 1001 --group appuser \
    && chown -R appuser:appuser /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=8080
ENV BACKEND_INTERNAL_URL=http://127.0.0.1:8000
ENV CACHE_DB_PATH=/tmp/cache.db
ENV PYTHONUNBUFFERED=1

USER appuser
EXPOSE 8080
ENTRYPOINT ["/app/docker-entrypoint.sh"]
