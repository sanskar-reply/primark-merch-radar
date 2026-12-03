#!/usr/bin/env bash
# =============================================================================
# Deploy Primark Merch Radar (v2) to Google Cloud Run (europe-west2)
# Usage:
#   ./deploy-cloud-run.sh <PROJECT_ID> [email1@reply.com email2@reply.com ...]
# =============================================================================
set -euo pipefail

ACCOUNT="${GCP_ACCOUNT:-$(gcloud config get-value account 2>/dev/null)}"
REGION="europe-west2"
SERVICE="primark-merch-radar"
REPO="primark-radar"

if [[ -z "$ACCOUNT" ]]; then
  echo "ERROR: Set GCP_ACCOUNT or run 'gcloud auth login' first."
  exit 1
fi

PROJECT_ID="${1:-}"
if [[ -z "$PROJECT_ID" ]]; then
  echo "Usage: $0 <GCP_PROJECT_ID> [allowlist_email_1 ...]"
  exit 1
fi
shift || true
ALLOWLIST_EMAILS=("$ACCOUNT" "$@")

export CLOUDSDK_METRICS_ENVIRONMENT="${CLOUDSDK_METRICS_ENVIRONMENT:+$CLOUDSDK_METRICS_ENVIRONMENT }datacloud.antigravity"

BUCKET="${PROJECT_ID}-primark-radar-cache"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/${SERVICE}:latest"

echo "==> 1. Enabling required APIs in ${PROJECT_ID}..."
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  iap.googleapis.com \
  bigquery.googleapis.com \
  --project="$PROJECT_ID" --account="$ACCOUNT"

echo "==> 2. Ensuring Artifact Registry repository & GCS cache bucket exist..."
gcloud artifacts repositories describe "$REPO" --location="$REGION" --project="$PROJECT_ID" --account="$ACCOUNT" >/dev/null 2>&1 \
  || gcloud artifacts repositories create "$REPO" --repository-format=docker --location="$REGION" --project="$PROJECT_ID" --account="$ACCOUNT"

gcloud storage buckets describe "gs://${BUCKET}" --project="$PROJECT_ID" --account="$ACCOUNT" >/dev/null 2>&1 \
  || gcloud storage buckets create "gs://${BUCKET}" --location="$REGION" --uniform-bucket-level-access --project="$PROJECT_ID" --account="$ACCOUNT"

if [[ -f "backend/data/cache.db" ]]; then
  echo "==> Uploading local warm cache.db to gs://${BUCKET}/cache.db..."
  gcloud storage cp "backend/data/cache.db" "gs://${BUCKET}/cache.db" --project="$PROJECT_ID" --account="$ACCOUNT"
fi

echo "==> 3. Syncing API keys from backend/.env into Secret Manager..."
if [[ ! -f "backend/.env" ]]; then
  echo "ERROR: backend/.env not found. Create it with GEMINI_API_KEY and YOUTUBE_API_KEY first."
  exit 1
fi

set -a
# shellcheck disable=SC1091
source backend/.env
set +a

upsert_secret() {
  local name="$1"
  local val="$2"
  if [[ -z "$val" ]]; then
    echo "WARNING: Secret ${name} is empty — skipping"
    return
  fi
  gcloud secrets describe "$name" --project="$PROJECT_ID" --account="$ACCOUNT" >/dev/null 2>&1 \
    || gcloud secrets create "$name" --replication-policy="automatic" --project="$PROJECT_ID" --account="$ACCOUNT"
  printf '%s' "$val" | gcloud secrets versions add "$name" --data-file=- --project="$PROJECT_ID" --account="$ACCOUNT" >/dev/null
}

upsert_secret "primark-gemini-api-key" "${GEMINI_API_KEY:-}"
upsert_secret "primark-youtube-api-key" "${YOUTUBE_API_KEY:-}"

RUNTIME_SA="primark-watch-it-sa@${PROJECT_ID}.iam.gserviceaccount.com"
gcloud iam service-accounts describe "$RUNTIME_SA" --project="$PROJECT_ID" --account="$ACCOUNT" >/dev/null 2>&1 \
  || gcloud iam service-accounts create "primark-watch-it-sa" --display-name="Primark Watch.it Runtime SA" --project="$PROJECT_ID" --account="$ACCOUNT"

gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/secretmanager.secretAccessor" \
  --condition=None \
  --quiet \
  --account="$ACCOUNT" >/dev/null

gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/bigquery.jobUser" \
  --condition=None \
  --quiet \
  --account="$ACCOUNT" >/dev/null

gcloud storage buckets add-iam-policy-binding "gs://${BUCKET}" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/storage.objectAdmin" \
  --quiet \
  --account="$ACCOUNT" >/dev/null

# Load optional public Firebase Web App config from frontend/.env.local (not committed)
if [[ -f "frontend/.env.local" ]]; then
  set -a
  # shellcheck disable=SC1091
  source frontend/.env.local
  set +a
fi

echo "==> 4. Building unified container via Cloud Build..."
gcloud builds submit --config=cloudbuild.yaml \
  --substitutions="_IMAGE=${IMAGE},_FIREBASE_API_KEY=${NEXT_PUBLIC_FIREBASE_API_KEY:-},_FIREBASE_AUTH_DOMAIN=${NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:-},_FIREBASE_PROJECT_ID=${NEXT_PUBLIC_FIREBASE_PROJECT_ID:-},_FIREBASE_APP_ID=${NEXT_PUBLIC_FIREBASE_APP_ID:-}" \
  --project="$PROJECT_ID" --account="$ACCOUNT" .

echo "==> 5. Deploying to Cloud Run (${REGION}) with Direct IAP + Firebase Auth..."
gcloud beta run deploy "$SERVICE" \
  --image="$IMAGE" \
  --region="$REGION" \
  --project="$PROJECT_ID" \
  --account="$ACCOUNT" \
  --service-account="$RUNTIME_SA" \
  --no-allow-unauthenticated \
  --iap \
  --min-instances=0 \
  --max-instances=1 \
  --memory=1Gi \
  --cpu=1 \
  --cpu-boost \
  --timeout=300 \
  --set-env-vars="USE_GEMINI=true,GEMINI_FAST_MODEL=gemini-3.5-flash-lite,GEMINI_SMART_MODEL=gemini-3.5-flash-lite,GEMINI_SEARCH_MODEL=gemini-3.5-flash-lite,BQ_PROJECT_ID=${PROJECT_ID},FIREBASE_PROJECT_ID=${PROJECT_ID},AUTO_WARM_ON_STARTUP=true,CACHE_DB_PATH=/tmp/cache.db,CACHE_GCS_BUCKET=${BUCKET}" \
  --set-secrets="GEMINI_API_KEY=primark-gemini-api-key:latest,YOUTUBE_API_KEY=primark-youtube-api-key:latest"

echo "==> 5b. Creating/updating Cloud Run Job for scheduled background discovery (IAM-triggered, zero OIDC HTTP)..."
REFRESH_JOB="${SERVICE}-refresh-job"
gcloud run jobs deploy "$REFRESH_JOB" \
  --image="$IMAGE" \
  --region="$REGION" \
  --project="$PROJECT_ID" \
  --account="$ACCOUNT" \
  --service-account="$RUNTIME_SA" \
  --command="/app/backend/.venv/bin/python" \
  --args="-m,src.scripts.run_refresh" \
  --memory=1Gi \
  --cpu=1 \
  --task-timeout=600 \
  --set-env-vars="PYTHONPATH=/app/backend,USE_GEMINI=true,GEMINI_FAST_MODEL=gemini-3.5-flash-lite,GEMINI_SMART_MODEL=gemini-3.5-flash-lite,GEMINI_SEARCH_MODEL=gemini-3.5-flash-lite,BQ_PROJECT_ID=${PROJECT_ID},CACHE_DB_PATH=/tmp/cache.db,CACHE_GCS_BUCKET=${BUCKET}" \
  --set-secrets="GEMINI_API_KEY=primark-gemini-api-key:latest,YOUTUBE_API_KEY=primark-youtube-api-key:latest" \
  || echo "NOTE: Cloud Run Job deploy skipped."

echo "==> 6. Granting IAP access to allowlisted users..."
for email in "${ALLOWLIST_EMAILS[@]}"; do
  gcloud beta iap web add-iam-policy-binding \
    --resource-type=cloud-run \
    --service="$SERVICE" \
    --region="$REGION" \
    --project="$PROJECT_ID" \
    --account="$ACCOUNT" \
    --member="user:${email}" \
    --role="roles/iap.httpsResourceAccessor" \
    --quiet >/dev/null
  echo "   ✓ Granted IAP access to ${email}"
done

URL=$(gcloud run services describe "$SERVICE" --region="$REGION" --project="$PROJECT_ID" --account="$ACCOUNT" --format="value(status.url)")
echo ""
echo "================================================================="
echo "Deployed! Share this URL with allowlisted users:"
echo "  ${URL}"
echo "================================================================="
