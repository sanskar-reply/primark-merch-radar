# Primark Merch Radar (`v2`) — Cloud Run Hosting & Monthly Cost Model

This document records the Cloud Run hosting architecture, API unit economics, and monthly operating cost estimates for **Primark Merch Radar (`v2`)** across internal PoC testing, a Primark Sourcing Department rollout (30–50 buyers), and full production scale-up on Google Cloud (`europe-west2`, London).

---

## 1. Per-Action API Unit Economics (`gemini-3.5-flash-lite` + Live Feeds)

Pricing basis (official Google Cloud / Gemini API paid tier rates):
* **`gemini-3.5-flash-lite`:** `$0.30` per 1M input tokens | `$2.50` per 1M output tokens
* **Google Search Grounding:** First **5,000 requests/month free**, then `$14.00` per 1,000 grounded requests
* **YouTube Data API v3:** `$0.00` (quota-based: **10,000 free quota units/day** per GCP project; free quota increases available)
* **Google Trends RSS, Apple Music Top 50 RSS, Music Press RSS (NME, Billboard, BBC, Consequence, Dazed):** `$0.00`

| User Action | AI / API Calls Triggered | Est. Cost per Action | Caching & Quota Notes |
| :--- | :--- | :--- | :--- |
| **Full Refresh** *(All 4 markets: UK, ES, FR, PL — ~40 trends)* | ~15 Gemini calls (~40k input / 15k output tokens) + 2 Search Grounding + RSS + YouTube trending | **~$0.05** | Shared across all users via SQLite/GCS cache |
| **Generate Design Concepts + 2 AI Tech Packs** *(Gen Z + Millennial)* | 4 Gemini calls (~6k input / 6k output tokens) | **~$0.017** | Cached 24h per trend — repeated buyer views cost **$0** |
| **Live Market Preview** *(Web Search Oracle)* | 2 Gemini Search-Grounded calls (~4k input / 3k output tokens) | **~$0.009** | Uses 2 grounded requests (free up to 5,000/month) |
| **+ Add Trend** *(Validate + Safety + Summary + 13w YouTube)* | 3 Gemini calls + 4 YouTube `search.list` calls (400 quota units) | **~$0.004** | YouTube is `$0` (free daily quota covers ~25 unique trends/day) |
| **Backfill** *(13-week YouTube trajectory history)* | 400 YouTube quota units per trend (cached 24h) | **$0.00** | Free quota covers ~25 new trends/day; free quota bump available |

> **Caching multiplier:** Because trend snapshots, 13-week YouTube trajectories, and AI Design/Tech Packs are cached centrally for 24 hours, **50 Primark buyers inspecting the same trending artist only pay for 1 generation (~$0.017 total)**.

---

## 2. Total Monthly Cost Estimates

Cloud Run compute basis (`europe-west2` London, Tier 2 request-based billing):
* Active CPU: `$0.0000336 / vCPU-sec` | Active Memory: `$0.0000035 / GiB-sec` | Requests: `$0.40 / 1M`
* Monthly pooled free tier: `180,000 vCPU-sec`, `360,000 GiB-sec`, `2M requests`

| Cost Line Item | **A. Internal Reply PoC** *(3–5 users, `gen ai sandbox`, scale-to-zero)* | **B. Primark Sourcing Dept** *(30–50 buyers, always-warm `min-instances=1`)* | **C. Full Production Scale-Up** *(100+ buyers, Firestore + Cloud Run Jobs)* |
| :--- | :--- | :--- | :--- |
| **Cloud Run Compute** *(europe-west2, 1 vCPU / 1 GiB)* | **$0 – $2** *(scale-to-zero, mostly free tier)* | **$25 – $35** *(zero cold starts)* | **$45 – $70** *(multi-instance + Cloud Run Jobs)* |
| **Gemini 3.5 Flash-Lite Tokens** | **$1 – $2** *(~20 refreshes, ~50 designs/mo)* | **$20 – $28** *(~60 refreshes, ~1,000 designs, ~400 previews/mo)* | **$45 – $70** *(heavy daily usage across EU markets)* |
| **Google Search Grounding** | **$0** *(well under 5,000/mo free tier)* | **$0** *(~1,000 reqs/mo — inside 5,000 free tier)* | **$0 – $28** *(free up to 5k; `$14` per extra 1k)* |
| **YouTube Data API v3** | **$0** *(free tier)* | **$0** *(free quota; request free bump if >25 new trends/day)* | **$0** *(free quota bump)* |
| **GCS + Secret Manager + Artifact Registry** | **~$0.20** | **~$0.50** | **$10 – $20** *(includes Firestore + Cloud Scheduler)* |
| **Optional: Apify (Instagram/TikTok)** *(skipped today)* | *$0 (skipped)* | *$0 (skipped)* | *+$49 – $199/mo if enabled later* |
| **Estimated Monthly Total** | **~$2 – $5 / month** *(~£2 – £4/mo)* | **~$45 – $65 / month** *(~£36 – £52/mo — ~£1/buyer)* | **~$100 – $190 / month** *(~£80 – £150/mo, excl. Apify)* |

### Key Operational Limit to Watch
* **YouTube Data API v3 Daily Quota:** Free of dollar cost, but defaults to `10,000 units/day` (~25 newly backfilled trends/day at 400 units each). With 24h shared caching this covers a daily top-25 refresh for 50 buyers; for 100+ new trends/day, submit a free YouTube quota increase request in GCP Console.

---

## 3. Production Scale-Up Path on GCP

| PoC Layer (Now) | Production GCP Upgrade | Why |
| :--- | :--- | :--- |
| SQLite + GCS Sync (`cache.db`) | **Cloud Firestore (Native)** or **Cloud SQL (PostgreSQL)** | Safe concurrent writes across auto-scaled Cloud Run instances + native TTL / SQL analytics |
| In-memory `_refresh_jobs` / `BackgroundTasks` | **Cloud Run Jobs** + **Cloud Scheduler** + **Cloud Tasks** | Automated daily/hourly market refreshes & backfill without tying up web request containers |
| Single Unified Container | **2 Cloud Run Services** (Web + API) + **Cloud Armor / External HTTPS LB + IAP** | Independent scaling, WAF/rate-limiting, and custom domain (`radar.primark.com`) |
| API Keys in Secret Manager | **Vertex AI (Gemini via Workload Identity)** | Zero API keys to rotate, enterprise VPC-SC, quota governance, and unified GCP billing |
