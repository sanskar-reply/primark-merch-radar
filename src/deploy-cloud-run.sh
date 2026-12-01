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

PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --account="$ACCOUNT" --format="value(projectNumber)")
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/secretmanager.secretAccessor" \
  --account="$ACCOUNT" >/dev/null

gcloud storage buckets add-iam-policy-binding "gs://${BUCKET}" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/storage.objectAdmin" \
  --account="$ACCOUNT" >/dev/null

echo "==> 4. Building unified container via Cloud Build..."
gcloud builds submit --tag "$IMAGE" --project="$PROJECT_ID" --account="$ACCOUNT" .

echo "==> 5. Deploying to Cloud Run (${REGION}) with Direct IAP..."
gcloud beta run deploy "$SERVICE" \
  --image="$IMAGE" \
  --region="$REGION" \
  --project="$PROJECT_ID" \
  --account="$ACCOUNT" \
  --no-allow-unauthenticated \
  --iap \
  --min-instances=0 \
  --max-instances=1 \
  --memory=1Gi \
  --cpu=1 \
  --cpu-boost \
  --timeout=300 \
  --set-env-vars="USE_GEMINI=true,GEMINI_FAST_MODEL=gemini-3.5-flash-lite,GEMINI_SMART_MODEL=gemini-3.5-flash-lite,GEMINI_SEARCH_MODEL=gemini-3.5-flash-lite,CACHE_DB_PATH=/tmp/cache.db,CACHE_GCS_BUCKET=${BUCKET}" \
  --set-secrets="GEMINI_API_KEY=primark-gemini-api-key:latest,YOUTUBE_API_KEY=primark-youtube-api-key:latest"

echo "==> 6. Granting IAP access to allowlisted users..."
for email in "${ALLOWLIST_EMAILS[@]}"; do
  gcloud beta iap web add-iam-policy-binding \
    --resource-type=cloud-run \
    --service="$SERVICE" \
    --region="$REGION" \
    --project="$PROJECT_ID" \
    --account="$ACCOUNT" \
    --member="user:${email}" \
    --role="roles/iap.httpsResourceAccessor" >/dev/null
  echo "   ✓ Granted IAP access to ${email}"
done

URL=$(gcloud run services describe "$SERVICE" --region="$REGION" --project="$PROJECT_ID" --account="$ACCOUNT" --format="value(status.url)")
echo ""
echo "================================================================="
echo "Deployed! Share this URL with allowlisted users:"
echo "  ${URL}"
echo "================================================================="
