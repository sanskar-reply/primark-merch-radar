# Primark Watch.it — API Consumption & Cost Scaling Forecast

This document provides an **uncapped, paid-tier consumption and cost forecast** for every active and optional API in **Primark Watch.it**, starting from a **5-buyer, 2-week pilot** and scaling to a **25-buyer Buying Department** and a **100-buyer Enterprise rollout across 16 markets**.

> **Conservative Budgeting Basis:** All dollar figures below assume **zero free-tier allowances** (every token, grounded query, BigQuery byte, and image billed at standard paid rates) so corporate GCP / billing budgets never face surprise jumps once free thresholds are crossed.

---

## 1. Pilot Workload Assumptions (5 Buyers · 2 Weeks)

Assumes **5 Primark buyers** actively using Watch.it across **14 calendar days (10 working days)** covering 8 markets (`GB`, `ES`, `IE`, `FR`, `DE`, `US`, `IT`, `PL`):

| Activity | Frequency & Caching Rule | 2-Week Volume (Uncapped) |
| :--- | :--- | :--- |
| **Full Market Refresh (8 markets, ~60 trends)** | 2×/day scheduled/manual (shared 12h–24h cache across all buyers) | **28 refreshes** |
| **Live Web Scan Preview (Search Grounding)** | ~2 previews/buyer/day × 5 buyers × 10 workdays | **100 previews** |
| **Custom `+ Add Trend` Submissions** | ~2 custom queries/buyer/day × 5 buyers × 10 workdays | **100 submissions** |
| **AI Design Concepts + Garment Mockups + Tech Packs** | ~4 requests/buyer/day = 200 clicks; ~40% buyer overlap cached 24h | **120 unique generations** (240 studio images, 240 briefs, 240 tech packs) |
| **Cross-Market Spillover Comparisons** | ~15 unique market pairs/week (cached 12h) | **30 comparisons** |
| **YouTube 13-Week Trajectory Backfills** | ~35 unique uncached trends/day × 14 days (400 quota units/trend) | **490 backfills** (~14,000 units/day) |
| **Optional: TikTok + Instagram (Targeted 2-Stage Funnel)** | 8 Creative Center market calls/day + Top 20 trends × 30 posts/platform/day | **~16,800 records** (8,400 TikTok + 8,400 Instagram) |
| **Optional: Reddit Commercial API** | 8 curated subreddits × 2×/day + brand-safety lookups | **~1,500 API calls** |
| **Comparison: X (Twitter) Pay-Per-Use** *(not recommended)* | 20 trends × 50 post reads/day × 14 days | **14,000 post reads** |

---

## 2. Per-API Unit Rates & 2-Week Pilot Cost Breakdown (5 Buyers)

| API / Service | Paid Rate (No Free Tier) | 2-Week Pilot Consumption | **2-Week Cost (USD)** | Operational & Quota Notes |
| :--- | :--- | :--- | ---: | :--- |
| **Gemini Text & JSON** (`gemini-3.5-flash-lite`) | `$0.30 / 1M` input · `$2.50 / 1M` output | ~4.5M input + ~1.8M output tokens | **$5.85** | Covers discovery, classification, summaries, safety advisories, spillover briefs, and Tech Packs. |
| **Gemini Search Grounding** | `$14.00 / 1,000` grounded requests *(first 5k/mo free if eligible)* | ~300 grounded queries | **$4.20** | Drops to `$0` if billing account free allowance applies. |
| **Gemini Studio Garment Images** (`gemini-3.1-flash-lite-image`) | `~$0.04 – $0.06 / image` (1K studio flat-lay) | 240 images (Gen Z + Millennial × 120 trends) | **$9.60 – $14.40** | Largest Gemini cost driver; 24h cache per trend keeps repeated buyer views at `$0`. |
| **BigQuery Public Google Trends** | `$6.25 / TiB` scanned *(first 1 TiB/mo free)* | ~8.7 GB total (~150 MB/scan via `INFORMATION_SCHEMA` partition pruning) | **$0.05** | 1 GB hard `maximum_bytes_billed` guardrail per query prevents accidental full-table scans. |
| **YouTube Data API v3** | `$0.00` dollar cost (quota-governed) | ~14,000 quota units/day | **$0.00** | Default quota is `10,000 units/day` (~25 trends/day). Request a free GCP quota bump to `50k–100k/day` before pilot (or cap uncached backfills at 20/day). |
| **Apple Music, Google Trends & Press RSS** | `$0.00` | Unlimited (cached 1–6h) | **$0.00** | Public editorial & chart RSS feeds. |
| **GCP Hosting (Cloud Run + GCS + Auth + Secrets)** | `europe-west2`, 1 vCPU / 1 GiB | Scale-to-zero (`~$3`) or always-warm `min-instances=1` (`~$15`) | **$3.00 – $15.00** | Always-warm (`min-instances=1`) recommended during buyer pilot for zero cold starts. |
| **Core Stack Subtotal (Current APIs)** | — | **5 buyers · 2 weeks** | **$22.70 – $39.50** | **~£18 – £32 total (~£4 – £6 per buyer)** |
| | | | | |
| **+ TikTok & Instagram (Pilot: ScrapeCreators)** | `$1.88 / 1k` (`$47` prepaid 25k non-expiring credits; `$0.99/1k` at scale) | ~16,800 records | **$31.60** *(1× `$47` pack)* | Best pilot option — no recurring subscription trap; credits roll over indefinitely. |
| **+ TikTok & Instagram (Alt: Apify Actors)** | `$1.50 – $2.70 / 1k` + `$19–$49/mo` plan + proxy | ~16,800 records + plan | **$45.00 – $65.00** | Managed `clockworks/tiktok-scraper` + `apify/instagram-scraper`; proxy bandwidth varies. |
| **+ Reddit Commercial API** *(optional)* | `$0.24 / 1k` calls *(commercial approval required)* | ~1,500 calls | **$0.36** | Low usage fee, but free tier forbids commercial use and requires Reddit Sales approval. |
| **+ X (Twitter) Pay-Per-Use** *(not recommended)* | `~$0.005 / post read` *(legacy Basic/Pro retired)* | 14,000 post reads | **$70.00** | Exceeds the entire Core Stack cost for noisy, text-only ephemeral chatter. |

---

## 3. Consumption & Cost Scaling Forecast (2 Weeks → Department → Enterprise)

Because discovery refreshes, BigQuery scans, and 24h AI Design/Tech Pack outputs are **cached centrally**, API spend scales primarily with **unique markets and unique trends inspected** rather than linearly with headcount.

| Cost Category | **Stage 1: Pilot**<br/>5 Buyers · 8 Markets<br/>*(2 Weeks)* | **Stage 1b: Pilot Run-Rate**<br/>5 Buyers · 8 Markets<br/>*(1 Month)* | **Stage 2: Buying Dept**<br/>25 Buyers · 8 Markets<br/>*(1 Month)* | **Stage 3: Enterprise**<br/>100 Buyers · 16 Markets<br/>*(1 Month)* |
| :--- | :---: | :---: | :---: | :---: |
| **Unique Refreshes / Period** | 28 | 60 | 90 | 180 |
| **Unique Design Generations** *(2 images each)* | 120 *(240 imgs)* | 240 *(480 imgs)* | 650 *(1,300 imgs)* | 1,800 *(3,600 imgs)* |
| **Grounded Search Requests** | ~300 | ~600 | ~2,000 | ~6,000 |
| **BigQuery Scan Volume** | ~9 GB | ~18 GB | ~40 GB | ~120 GB |
| | | | | |
| **Gemini Text + Grounding + Images** | `$19.65 – $24.45` | `$39 – $49` | `$105 – $135` | `$290 – $380` |
| **BigQuery Google Trends** | `$0.05` | `$0.11` | `$0.25` | `$0.75` |
| **YouTube Data API v3** | `$0` *(50k/d quota)* | `$0` *(50k/d quota)* | `$0` *(100k/d quota)* | `$0` *(250k/d quota)* |
| **Cloud Run + Storage + Auth / DB** | `$3 – $15` | `$6 – $30` | `$35 – $55` *(min=1 + Firestore)* | `$90 – $150` *(multi-inst + Jobs + WAF)* |
| **CORE STACK TOTAL** | **$23 – $40**<br/>*(~£18 – £32)* | **$45 – $80 / mo**<br/>*(~£36 – £64/mo)* | **$140 – $190 / mo**<br/>*(~£112 – £152/mo)* | **$380 – $530 / mo**<br/>*(~£304 – £424/mo)* |
| | | | | |
| **+ TikTok & Instagram (Pilot API: ScrapeCreators / Apify)** | `+$32 – $65` | `+$65 – $120 / mo` | `+$110 – $210 / mo` | `+$260 – $480 / mo` |
| **TOTAL WITH PILOT SOCIAL** | **$55 – $105**<br/>*(~£44 – £84)* | **$110 – $200 / mo**<br/>*(~£88 – £160/mo)* | **$250 – $400 / mo**<br/>*(~£200 – £320/mo)* | **$640 – $1,010 / mo**<br/>*(~£512 – £808/mo)* |
| **+ Licensed Enterprise Social Partner** *(Exolyt / Meltwater / Sprinklr)* | *Use pilot API* | *Use pilot API* | `+$1,000 – $2,000 / mo` | `+$1,500 – $3,500 / mo` |
| **TOTAL WITH LICENSED SOCIAL** | — | — | **$1,140 – $2,190 / mo** | **$1,880 – $4,030 / mo** |

---

## 4. Social Source Signal-to-Noise & Procurement Summary

| Source | Recommendation | Why |
| :--- | :--- | :--- |
| **TikTok** | **Add Next (Priority 1)** | Earliest visual & audio lead indicator for Gen Z micro-aesthetics, tour outfits, and viral apparel trends (1–3 weeks ahead of Google Search). Use a 2-stage funnel: daily TikTok Creative Center regional trends (8 calls/day) + targeted Top-20 enrichment cached 24h. |
| **Instagram** | **Add Alongside TikTok (Priority 2)** | Strongest proxy for real-world *wearability & visual styling* across Millennials, Sport × Culture, and festival fashion. Official Meta Graph API is capped at 30 hashtags/week per Business account, so broad discovery requires a third-party adapter (pilot) or official Meta Marketing Partner (production). |
| **Reddit** | **Defer / Niche Optional** | Useful for Gaming/Film/Music fandoms and fast Brand Safety warnings (collector already exists in `src/backend/src/collectors/reddit.py`), but heavily US/male-skewed with thin EU fashion coverage and requires Reddit Sales commercial approval. |
| **X (Twitter)** | **Skip** | High noise (politics, live sports threads, bots, 24-hour memes that expire before a 2-week production drop), zero visual garment signal, and Pay-Per-Use pricing (`~$0.005/post read`) costs more than the rest of the entire platform combined. |

---

## 5. Built-In Cost Guardrails

1. **Shared 12h–24h Cache (`SQLite` + `GCS` / `Firestore`):** Prevents buyer headcount from multiplying BigQuery, YouTube, Social, or Gemini Refresh spend.
2. **BigQuery Hard Scan Cap:** `_MAX_BYTES_BILLED = 1 GB` per query plus `INFORMATION_SCHEMA.PARTITIONS` pruning keeps every scan under ~150 MB (~$0.001).
3. **YouTube Daily Cap:** `_MAX_UNCACHED_PER_REFRESH = 15` protects the 10k/day default quota until a free GCP quota bump is approved.
4. **On-Demand Image Generation:** Studio garment mockups (`gemini-3.1-flash-lite-image`) only generate when a buyer opens the **2-Week Merch Studio** and clicks **Generate**, never eagerly across all 60 dashboard trends.
5. **Suggested GCP Billing Alerts:** Set budget alerts at **\$50 / \$100 / \$250** on the GCP project and configure a monthly hard cap on any prepaid social API provider.

---

## 6. Production GCP Scale-Up Path

| Pilot Layer (Current) | Production GCP Upgrade | Why |
| :--- | :--- | :--- |
| SQLite + GCS Sync (`cache.db`) | **Cloud Firestore (Native)** or **Cloud SQL (PostgreSQL)** | Safe concurrent writes across auto-scaled Cloud Run instances + native TTL / SQL analytics |
| Single Unified Container (`257 MB` slim standalone) | **2 Cloud Run Services** (Web + API) + **Cloud Armor / External HTTPS LB + IAP** | Independent scaling, WAF/rate-limiting, and custom domain (`radar.primark.com`) |
| On-demand Refresh + Cloud Run Job | **Cloud Scheduler → Cloud Run Jobs** + **Cloud Tasks** | Automated daily/hourly multi-market refreshes & backfills off the user request path |
| API Keys in Secret Manager | **Vertex AI (Gemini via Workload Identity)** + **Model Armor** | Zero API keys to rotate, enterprise VPC-SC, quota governance, and unified GCP billing |

