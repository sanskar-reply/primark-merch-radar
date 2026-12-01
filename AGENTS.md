# AGENTS.md — Primark Watch.it (`primark-merch-radar`)

Operating guidelines for human engineers and AI coding agents working in this repository.

## 1. Repository Layout
* `src/` — **Active codebase** (`src/backend` FastAPI + Python 3.13/`uv`, `src/frontend` Next.js 15 + React 19 + SCSS M3 tokens, `src/Dockerfile`, `src/deploy-cloud-run.sh`).
* `archive/` — Legacy prototypes (`archive/trial1`, `archive/primark-trends-demo`). Do not modify unless explicitly requested.

## 2. Local Development & Ports
* **Frontend:** `http://localhost:5211` (`NEXT_PUBLIC_API_URL=http://localhost:8211/api`)
* **Backend:** `http://localhost:8211` (`ALLOWED_ORIGINS=http://localhost:5211`)
* Always verify changes with `npm run build` in `src/frontend` (`NEXT_PUBLIC_API_URL=/api`) before deploying.

## 3. AI Models & Environment Variables (`src/backend/.env`)
* **Gemini-only mode (`USE_GEMINI=true`):**
  * Text/JSON & Search Grounding: `GEMINI_FAST_MODEL=gemini-3.5-flash-lite`, `GEMINI_SMART_MODEL=gemini-3.5-flash-lite`, `GEMINI_SEARCH_MODEL=gemini-3.5-flash-lite`
  * Studio Garment Image Gen: `GEMINI_IMAGE_MODEL=gemini-3.1-flash-lite-image`
* **Live Data Collectors:** `YOUTUBE_API_KEY` (required for 13-week trajectories); `APIFY_API_TOKEN` (optional).
* **Never commit `.env`, `*.db`, or secrets.** All production keys live in GCP Secret Manager.

## 4. Security & Privacy Rules
* Never use `dangerouslySetInnerHTML` for LLM-generated SVG/HTML; render SVGs via sandboxed `<img src="data:image/svg+xml,...">`.
* Sanitize and delimit all untrusted user inputs (`<user_input>`) before passing to LLM prompts.
* Run containers as non-root (`appuser`, UID 1001) with least-privilege GCP Service Accounts (`primark-watch-it-sa`).
* Keep corporate/personal emails out of tracked files.

## 5. Cloud Run Deployment (`gen-ai-sandbox`, `europe-west2`)
* Service: `primark-merch-radar` | Region: `europe-west2` | Auth: Direct IAP (`--no-allow-unauthenticated --iap`)
* Build context: `src/` (`gcloud builds submit src --tag=...`)
* Phase 2 promotion path: BigQuery + GEAP + Model Armor + Firebase Hosting/Auth + Cloud Armor WAF.
