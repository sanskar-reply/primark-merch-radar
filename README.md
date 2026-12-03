# Primark Watch.it · Merch & Licensing Trend Radar

Data-driven cultural intelligence and 2-week fast-fashion buying radar built for **Primark Buying & Licensing** on **Google Cloud**, **BigQuery Public Google Trends**, **Firebase Authentication**, and **Google Gemini**.

Primark's internal supply chain can take a buying signal from concept to shop-floor merch in **two weeks**. Watch.it automates cultural discovery across Primark's core markets (`GB`, `ES`, `IE`, `FR`, `DE`, `US`, `IT`, `PL`), scores every trend with **100% real demand data** (zero synthetic bars), highlights **proactive cross-market commercial spillover plays**, and generates **Gemini garment mockups & supplier Tech Packs** ready for fast-track production.

---

## Key Capabilities

- **Official BigQuery Public Google Trends (52-Week Search Demand):** Queries `bigquery-public-data.google_trends` (`international_top_rising_terms`, `international_top_terms`, and US `top_rising_terms` / `top_terms`) using `INFORMATION_SCHEMA.PARTITIONS` compile-time partition pruning (~50× scan reduction, cached 12h in SQLite + GCS). Includes a pluggable `GoogleTrendsAlphaProvider` adapter ready for `trends.googleapis.com` allowlisting.
- **Dual-Signal Honest Scoring (Zero Synthetic Data):** Combines 52-week Google Search Interest (60%) and 13-week YouTube video velocity (40%) into transparent `BUY`, `WATCH`, or `REMOVE` verdicts with explicit `data_completeness` (`dual` | `google_trends` | `youtube` | `insufficient`).
- **4 Unified Primark Merch Verticals:** Covers **Music**, **Sport × Culture**, **Film & Gaming**, and **Aesthetics** across all 8 markets, with demographic (`All Ages`, `Gen Z`, `Millennials`, `Kids & Family`) and timeframe (`7d` / `30d` / `90d`) discovery controls.
- **Proactive Cross-Market Spillover Engine:** Pre-filters non-merch sports fixtures and surfaces high-opportunity plays (e.g., surging in Spain or Italy -> untapped UK flagship headroom) weighted transparently by **Store Footprint (50%) + GDP/Capita (30%) + Population (20%)** with tailored Gemini rollout briefs.
- **Tunable Historical Trend Log (`7d` | `14d` | `30d` | `90d`):** Persists daily discovery snapshots to SQLite + GCS so buyers can audit what trended over the past week or quarter.
- **Buyer Watchlist & 2-Week Production Pipeline:** Save trends to `Shortlisted & Watching` or mark them `Approved for 2-Week Drop`, synced to backend SQLite + GCS.
- **Dynamic Trend Detail Cockpit:** Full-width bento workspace with **`Overview Cockpit` | `Demand Deep-Dive` | `2-Week Merch Studio`** modes, interactive Market Rollout Priority pills, `4W | 13W | 6M | 1Y` dual-axis demand chart, ranked Regional Hotspots, Brand Safety Advisories, and Gemini studio flat-lay mockups + supplier Tech Packs.
- **Always-Ready Architecture:** Auto-warms on startup if cache is missing/stale (>6h) and supports an IAM-triggered **Cloud Run Job** (`primark-merch-radar-refresh-job`) for scheduled refreshes with zero user-facing latency.

---

## Architecture & Editable Diagrams

Editable Excalidraw blueprints live in [`docs/`](docs/) (open directly at [excalidraw.com](https://excalidraw.com)):

| Diagram | Purpose | File |
| :--- | :--- | :--- |
| **High-Level Architecture** | Firebase Auth, Cloud Run, Cloud Run Job, BigQuery Public Datasets, YouTube/Press feeds, Gemini AI Plane, GCS persistence, GitHub Actions CI | [`docs/high-level-architecture.excalidraw`](docs/high-level-architecture.excalidraw) |
| **Information & Data Flow** | Step-by-step pipeline from BigQuery partition pruning & parallel Gemini Oracle through Dual-Signal Scoring, Cross-Market Spillover, and GCS caching | [`docs/information-flow.excalidraw`](docs/information-flow.excalidraw) |
| **Buyer User Flow** | End-to-end Primark buyer journey from Google SSO login through KPI Command Bar, Market Compare, Dynamic Trend Detail Cockpit, and 2-Week Merch Studio | [`docs/user-flow.excalidraw`](docs/user-flow.excalidraw) |

---

## Repository Structure

```text
primark-merch-radar/
├── .github/workflows/
│   └── ci.yml                       # Automated pytest, ruff, basedpyright, tsc & Next.js build
├── docs/
│   ├── API_COST_AND_SCALING_FORECAST.md # Uncapped API consumption & cost scaling forecast
│   ├── high-level-architecture.excalidraw
│   ├── information-flow.excalidraw
│   └── user-flow.excalidraw
├── src/
│   ├── backend/                     # FastAPI + Python 3.13 (uv) + BigQuery + Firebase Admin + Gemini
│   │   ├── src/
│   │   │   ├── api/                 # trends, compare, research, submit routes
│   │   │   ├── collectors/          # BigQuery Google Trends, YouTube 13w, Apple Music, Press RSS
│   │   │   ├── engine/              # dual-signal scorer, classifier, keyword oracle, market compare, design studio
│   │   │   ├── scripts/             # run_refresh.py (Cloud Run Job entrypoint)
│   │   │   ├── auth.py              # Firebase ID token verification & domain guard
│   │   │   └── cache.py             # SQLite + GCS sync (trends, history log, buyer watchlist, BQ snapshot)
│   │   └── tests/                   # 25 unit & FastAPI TestClient tests
│   ├── frontend/                    # Next.js 15 + React 19 + SCSS Modules (Light & Dark WCAG AA themes)
│   │   ├── apphosting.yaml          # Firebase App Hosting config (optional split hosting)
│   │   └── DESIGN.md                # Primark brand tokens & UI guidelines
│   ├── Dockerfile                   # Unified non-root Cloud Run container (Next.js + FastAPI)
│   ├── cloudbuild.yaml              # Cloud Build config passing NEXT_PUBLIC_FIREBASE_* build args
│   └── deploy-cloud-run.sh          # One-command deploy: APIs, GCS cache, Secrets, Cloud Run & Refresh Job
├── AGENTS.md                        # Engineering & agent operating guidelines
└── README.md
```

---

## Data Transparency: Real Live vs. AI Synthesis

| Component | Source Type | Implementation |
| :--- | :--- | :--- |
| **52-Week Search Demand & Regional Hotspots** | **100% Real Live** | BigQuery Public Dataset `bigquery-public-data.google_trends` (partition-pruned, 12h cache, sub-regions ranked by chart position & `% gain`). |
| **13-Week Video Velocity** | **100% Real Live** | YouTube Data API v3 weekly upload counts across 13 weeks (auto-populated with 24h cache & quota guard). |
| **Breaking Signals & Editorial Press** | **100% Real Live** | Google Trends RSS, Apple Music Top 50 RSS, YouTube Trending, and Editorial Press RSS (`press_rss.py`). |
| **Momentum (`±X%`), Peak Timing & `BUY`/`WATCH`/`REMOVE`** | **100% Deterministic Math** | Blended 60% Google Trends + 40% YouTube scoring in `scorer.py`. Never fabricates synthetic bars or placeholder slopes. |
| **Cross-Market Spillover Multipliers** | **Real Trends + Transparent Weights** | Combines live BigQuery Google Trends scores with explicit Primark Store Footprint (50%), GDP/Capita (30%), and Population (20%) weights. |
| **Discovery Oracle, Summaries, Safety Advisories & Tech Packs** | **100% Live Gemini AI** | `gemini-3.5-flash-lite` (with Google Search grounding for Web Scan Preview) and `gemini-3.1-flash-lite-image` for flat-lay garment mockups. |

---

## Local Development

### Prerequisites
- Python `3.13` with [`uv`](https://docs.astral.sh/uv/)
- Node.js `20+` (or `22`) and `npm`
- Google Cloud ADC (`gcloud auth application-default login`) with `roles/bigquery.jobUser` on your GCP project

### 1. Backend API

```bash
cd src/backend
cp .env.example .env
# Fill in GEMINI_API_KEY, YOUTUBE_API_KEY, and BQ_PROJECT_ID=<your-gcp-project>
uv sync --dev
uv run python -m uvicorn src.main:app --reload
```

This starts FastAPI on `http://127.0.0.1:8000` by default (pass `--port <PORT>` and update `ALLOWED_ORIGINS` in `.env` if you prefer custom ports).

### 2. Frontend App

```bash
cd src/frontend
npm install
# Optional: create .env.local with NEXT_PUBLIC_FIREBASE_* values for real Google SSO
# Without .env.local, Watch.it runs in Local Preview auth mode automatically.
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Next.js automatically proxies `/api/*` to the backend via `BACKEND_INTERNAL_URL` (default `http://127.0.0.1:8000`), or you can point the frontend directly at any backend URL with `NEXT_PUBLIC_API_URL`.

> **Tip (Lower CPU / Production-Like Local Testing):** To run locally without Next.js dev/HMR overhead, build once and serve the production bundle:
> ```bash
> cd src/frontend && npm run build && npm run start
> ```

---

## Testing & Quality Checks

The same checks run automatically via [`.github/workflows/ci.yml`](.github/workflows/ci.yml):

```bash
# Backend tests (25 tests — zero network/GCP calls required)
cd src/backend
TESTING=1 AUTO_WARM_ON_STARTUP=false uv run python -m pytest -v

# Backend lint & static types
uv run python -m ruff check --select E,F,I --ignore E501 src tests
uv run python -m basedpyright src/auth.py src/cache.py src/collectors src/api src/models \
  src/engine/scorer.py src/engine/enricher.py src/engine/discovery.py src/engine/classifier.py \
  src/engine/keyword_oracle.py src/engine/market_compare.py src/engine/trajectory_backfiller.py

# Frontend types & production build
cd ../frontend
npx tsc --noEmit && NEXT_PUBLIC_API_URL=/api npm run build
```

---

## Deployment (Google Cloud Run + Cloud Run Job + Firebase Auth)

1. Ensure `src/backend/.env` has `GEMINI_API_KEY` and `YOUTUBE_API_KEY`.
2. Ensure `src/frontend/.env.local` has your Firebase Web App config (`NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`).
3. Authorize your Cloud Run domain in Firebase Authentication -> Settings -> Authorized domains.
4. Deploy the service and scheduled refresh job:

```bash
cd src
GCP_ACCOUNT=<your-gcp-account> ./deploy-cloud-run.sh <GCP_PROJECT_ID> [extra_iap_user@domain.com ...]
```

### Authentication Modes
- **Direct IAP + Firebase Auth (default in `deploy-cloud-run.sh`):** Cloud Run enforces Google Cloud IAP (`--no-allow-unauthenticated --iap`) at the edge, plus Firebase Google SSO inside the app. Only identities granted `roles/iap.httpsResourceAccessor` can reach the login page.
- **Firebase Auth Front-Door Only (optional, when sharing externally):** If your GCP org permits public ingress (`--allow-unauthenticated`), disable `--iap` and set `FIREBASE_AUTH_REQUIRED=true` (with `ALLOWED_EMAIL_DOMAINS` as needed) so every visitor lands directly on the branded Watch.it Sign-In screen while `/api/*` requires a verified Firebase ID token.

See [`docs/API_COST_AND_SCALING_FORECAST.md`](docs/API_COST_AND_SCALING_FORECAST.md) for the uncapped API consumption forecast (5-buyer 2-week pilot through enterprise scale), social source evaluation, and GCP production upgrade path.
