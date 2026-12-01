# Primark Watch.it · Trend Radar

AI-powered cultural, music, sport-fashion, and entertainment trend discovery & buying radar built for **Primark Buying & Licensing** on **Google Cloud** and **Google Gemini**.

---

## Repository Structure

```
primark-merch-radar/
├── src/                        # Active flagship app (Primark Watch.it)
│   ├── backend/                # FastAPI + Python 3.13 (uv) + Gemini 3.5 Flash Lite + YouTube Data API v3
│   ├── frontend/               # Next.js 15 + React 19 + Material Design 3 (Primark official palette)
│   │   └── DESIGN.md           # Primark brand tokens & M3 UI guidelines
│   ├── Dockerfile              # Unified non-root Cloud Run container (Next.js + FastAPI)
│   ├── deploy-cloud-run.sh     # Repeatable Cloud Run + Secret Manager + IAP deploy script
│   └── COST_AND_HOSTING.md     # Monthly GCP & Gemini API unit economics
├── archive/                    # Historical early prototypes (trial1, primark-trends-demo)
├── AGENTS.md                   # Engineering & AI agent operating guide
└── README.md
```

---

## E2E Data & Graphs Breakdown: Real Live vs. AI vs. Fallback/Mock

Transparency guide for demos and stakeholders:

| Component / Visual | Data Type | What Actually Happens Under the Hood |
| :--- | :--- | :--- |
| **3-Month Social Volume Bar Chart** (`LIVE 13W HISTORY`) | **100% Real Live** | Weekly video upload counts fetched live from **YouTube Data API v3** (`4 × 4-week` windows = 13 weeks, cached 24h). Empty Instagram/TikTok series are hidden when Apify is unconfigured — zero synthetic bars. |
| **4-Week Momentum (`±X%`), Current/Peak Score, BUY / WATCH / REMOVE** | **100% Real Math** | Deterministic scoring over real 13-week YouTube volume (last 4 weeks vs. prior 4 weeks + peak headroom). |
| **Discovery Signal Feeds** | **100% Real Live** | Live HTTP fetches from **Google Trends RSS** (`trends.google.com/trending/rss`), **Apple Music Top 50 RSS**, **Music & Culture Press RSS** (NME, Billboard, BBC Arts, Consequence, Dazed), and **YouTube Trending Music**. |
| **Hero Card Artist Photography** | **100% Real Live** | Live lookups via **Wikipedia REST API** + **iTunes Search API** (`600×600` artwork). |
| **Preview (Web Search Oracle)** | **100% Live + AI** | **`gemini-3.5-flash-lite`** with live **Google Search Grounding** scanning real web press, tours, and releases without mutating the main board. |
| **Filtering, Cultural Waves, Buyer Summaries, Brand Safety** | **100% Live AI** | **`gemini-3.5-flash-lite`** synthesising real ingested signals into merch-relevant trends, grounded buyer briefs, related queries, and family-friendly safety flags. |
| **Studio Garment Mockups & AI Tech Packs** | **100% Live AI** | **`gemini-3.1-flash-lite-image`** generates photorealistic flat-lay garment photography for Gen Z & Millennial ranges + **`gemini-3.5-flash-lite`** generates tailored GSM/materials/colorways/FOB/RRP Tech Packs (cached 24h). |
| **Pre-Backfill `Signal strength` Bar (`SNAPSHOT`)** | **Synthetic Bootstrap** | Before 13-week YouTube backfill runs on a trend, its `40–60/100` bar reflects live feed/market breadth and initial `BUY`/`WATCH` uses Gemini's momentum hint. Clicking **Backfill** or **Load 13-Week YouTube History** replaces it with real 13-week data. |
| **Fallback SVGs / Fallback Tech Pack** | **Emergency Fallback Only** | Static templates render only if Gemini fails — clearly badged `TEMPLATE` in the UI and sandboxed via `<img src="data:image/svg+xml,...">` (zero XSS risk). |
| **"Approve for Procurement" Button** | **Local PoC UI** | Triggers an M3 confirmation snackbar; does not write to an external Primark ERP/PLM system yet. |

---

## Hosting & Security Architecture

### Current Live Demo Deployment (Google Cloud Run)
* **Platform:** Google Cloud Run (`europe-west2`, London) in `gen-ai-sandbox` — **not** Vercel.
* **Single Unified Container:** Next.js 15 (`:8080`) proxies `/api/*` internally to FastAPI (`127.0.0.1:8000`) under non-root `appuser` (UID 1001).
* **Access Control:** Cloud Run Direct **Identity-Aware Proxy (IAP)** (`--no-allow-unauthenticated --iap`) restricted to allowlisted Google identities.
* **Secrets & Least Privilege:** `GEMINI_API_KEY` and `YOUTUBE_API_KEY` stored in **GCP Secret Manager**, accessed via a dedicated least-privilege runtime service account (`primark-watch-it-sa`).
* **State Persistence:** SQLite `cache.db` synced automatically to a private **Cloud Storage** bucket on startup and writes.

### Phase 2 Production Target Architecture (SoW Alignment)
Designed for zero-throwaway promotion to:
* **Gemini Enterprise Agent Platform (GEAP)** + **Google Cloud Model Armor** (prompt injection & DLP guardrails)
* **BigQuery** (historical signal & evidence repository)
* **Cloud Run Functions** + **Cloud Scheduler** (automated daily/hourly ingestion)
* **Firebase Hosting & Firebase Authentication** + **Cloud Load Balancing & Cloud Armor (WAF)**

---

## Local Development

```bash
# 1. Backend (port 8211)
cd src/backend
cp .env.example .env   # add GEMINI_API_KEY & YOUTUBE_API_KEY
uv sync
uv run uvicorn src.main:app --host 127.0.0.1 --port 8211

# 2. Frontend (port 5211)
cd src/frontend
npm install
NEXT_PUBLIC_API_URL=http://localhost:8211/api npx next dev -p 5211
```

See [src/COST_AND_HOSTING.md](src/COST_AND_HOSTING.md) for monthly GCP & Gemini API unit economics.
