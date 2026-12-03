# =============================================================================
# Primark Merch Radar (v2) — Unified Cloud Run Container
# Runs Next.js 15 on $PORT (8080) proxying /api/* -> FastAPI on 127.0.0.1:8000
# =============================================================================

# Stage 1: Build Next.js frontend
FROM node:20-slim AS frontend-builder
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
RUN npm run build

# Stage 2: Build Python backend virtualenv with uv
FROM python:3.13-slim AS backend-builder
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
WORKDIR /app/backend
COPY backend/pyproject.toml backend/uv.lock backend/README.md ./
RUN uv sync --frozen --no-dev

# Stage 3: Unified Production Runtime (Python 3.13 + Node 20)
FROM python:3.13-slim AS runtime
WORKDIR /app

# Install Node.js 20 runtime + curl for health check
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates gnupg \
    && mkdir -p /etc/apt/keyrings \
    && curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg \
    && echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_20.x nodistro main" > /etc/apt/sources.list.d/nodesource.list \
    && apt-get update && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

# Copy backend code + prebuilt virtualenv
COPY --from=backend-builder /app/backend/.venv /app/backend/.venv
COPY backend/src /app/backend/src
COPY backend/scripts /app/backend/scripts

# Copy built frontend
COPY --from=frontend-builder /app/frontend /app/frontend

# Entrypoint script & non-root user hardening
COPY docker-entrypoint.sh /app/docker-entrypoint.sh
RUN chmod +x /app/docker-entrypoint.sh \
    && adduser --system --uid 1001 --group appuser \
    && chown -R appuser:appuser /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=8080
ENV BACKEND_INTERNAL_URL=http://127.0.0.1:8000
ENV CACHE_DB_PATH=/tmp/cache.db
ENV PYTHONUNBUFFERED=1

USER appuser
EXPOSE 8080
ENTRYPOINT ["/app/docker-entrypoint.sh"]
