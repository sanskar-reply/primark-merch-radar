# AGENTS.md — Primark Watch.it (`primark-merch-radar`)

Operating guidelines for human engineers and AI coding agents working in this repository.

## 1. Repository Layout
* `src/` — **Active codebase** (`src/backend` FastAPI + Python 3.13/`uv`, `src/frontend` Next.js 15 + React 19 + SCSS M3 tokens, `src/Dockerfile`, `src/deploy-cloud-run.sh`).
* `docs/` — Editable Excalidraw architecture blueprints and the authoritative uncapped API cost & GCP scaling forecast (`docs/API_COST_AND_SCALING_FORECAST.md`).
* **Design System:** Follow [`src/frontend/DESIGN.md`](src/frontend/DESIGN.md) for all UI changes — official Primark brand tokens (`_m3-tokens.scss`), de-boxified M3 tonal elevation, typography (`Nunito` / `Plus Jakarta Sans` / `JetBrains Mono` / subsetted `Material Symbols Rounded`), and `< 3 clicks` evidence clarity.

## 2. Local Development & Ports
* **Default Local Ports (GitHub / Fresh Clones):** Backend `http://127.0.0.1:8000`, Frontend `http://localhost:3000` (with `/api/*` rewrite to `BACKEND_INTERNAL_URL`, or explicit `NEXT_PUBLIC_API_URL`).
* **Multi-Workspace Port Isolation (Local Agent Sessions):** When running locally alongside other workspaces, resolve deterministic non-colliding ports via the `local-port-management` skill instead of hardcoding personal ports in tracked repository files (`README.md`, `AGENTS.md`, `.env.example`).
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
