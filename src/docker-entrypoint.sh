#!/usr/bin/env bash
set -euo pipefail

# Start FastAPI backend on localhost:8000 (private inside container)
cd /app/backend
/app/backend/.venv/bin/uvicorn src.main:app --host 127.0.0.1 --port 8000 &
BACKEND_PID=$!

cleanup() {
  kill -TERM "$BACKEND_PID" 2>/dev/null || true
}
trap cleanup SIGTERM SIGINT

# Wait up to 30s for FastAPI health endpoint
for i in $(seq 1 30); do
  if curl -sf http://127.0.0.1:8000/api/health >/dev/null 2>&1; then
    echo "FastAPI backend ready on 127.0.0.1:8000"
    break
  fi
  sleep 1
done

# Start Next.js standalone server directly with node (no npx overhead)
cd /app/frontend
export HOSTNAME=0.0.0.0
export PORT="${PORT:-8080}"
exec node /app/frontend/server.js
