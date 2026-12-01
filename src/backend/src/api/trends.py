import asyncio
import logging
import os
import uuid
from datetime import datetime

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query, Request

from src.cache import cache_get, cache_set
from src.engine import llm
from src.engine.design_translator import translate_both_demographics
from src.engine.discovery import _cache_key, run_discovery
from src.engine.scorer import buzz_metrics, derive_trajectory_stage, recommendation_from_buzz
from src.engine.tech_pack_generator import generate_tech_pack_ai
from src.engine.trajectory_backfiller import backfill_all, backfill_trajectory, get_social_history, get_top_post
from src.models.trend import (
    DashboardResponse,
    DesignConcept,
    SocialWeekPoint,
    TechPack,
    TopPost,
    Trend,
    TrendDesignResponse,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api")

_ALL_REGIONS = ["GB", "ES", "FR", "PL"]
_LOOKUP_REGIONS = ["GB", "IE", "ES", "FR", "PL", "DE", "IT", "NL", "US"]


def _hydrate_trend(trend: Trend) -> Trend:
    """
    Patch the latest social history and top post from cache onto a trend.
    The dashboard snapshot is written before backfill completes, so these
    fields are always empty in the snapshot. Reading them live here means
    the frontend gets populated data as soon as backfill finishes.
    """
    updates: dict = {}

    raw_social = get_social_history(trend.id)
    if raw_social:
        updates["social_history"] = [
            SocialWeekPoint(
                week=p["week"],
                instagram=p.get("instagram", 0),
                instagram_likes=p.get("instagram_likes", 0),
                instagram_comments=p.get("instagram_comments", 0),
                tiktok=p.get("tiktok", 0),
                tiktok_views=p.get("tiktok_views", 0),
                tiktok_likes=p.get("tiktok_likes", 0),
                tiktok_comments=p.get("tiktok_comments", 0),
                youtube=p.get("youtube", 0),
            )
            for p in raw_social
        ]

    raw_top = get_top_post(trend.id)
    if raw_top and trend.top_post is None:
        updates["top_post"] = TopPost(**raw_top)

    return trend.model_copy(update=updates) if updates else trend


# In-memory job store (sufficient for POC)
_refresh_jobs: dict[str, dict] = {}


async def _run_discovery_job(
    job_id: str,
    region: str | None,
    dry_run: bool = False,
    demographic: str = "all",
    days: int = 90,
) -> None:
    try:
        _refresh_jobs[job_id]["status"] = "running"
        await run_discovery(region=region, dry_run=dry_run, demographic=demographic, days=days)
        _refresh_jobs[job_id]["status"] = "done"
        _refresh_jobs[job_id]["finished_at"] = datetime.utcnow().isoformat()
    except Exception as e:
        logger.error("Discovery job %s failed: %s", job_id, e)
        _refresh_jobs[job_id]["status"] = "failed"
        _refresh_jobs[job_id]["error"] = str(e)


_backfill_jobs: dict[str, dict] = {}


async def _run_backfill_job(job_id: str, trend_pairs: list[tuple[str, str]]) -> None:
    try:
        _backfill_jobs[job_id]["status"] = "running"
        await backfill_all(trend_pairs)
        _backfill_jobs[job_id]["status"] = "done"
        _backfill_jobs[job_id]["finished_at"] = datetime.utcnow().isoformat()
    except Exception as e:
        logger.error("Backfill job %s failed: %s", job_id, e)
        _backfill_jobs[job_id]["status"] = "failed"
        _backfill_jobs[job_id]["error"] = str(e)


@router.get("/health")
async def health() -> dict:
    return {"status": "ok", "time": datetime.utcnow().isoformat()}


@router.get("/me")
async def get_current_user(request: Request) -> dict:
    """Read real signed-in identity from Cloud Run IAP header (with clean local fallback)."""
    raw_email = request.headers.get("X-Goog-Authenticated-User-Email", "")
    email = raw_email.split(":", 1)[-1].strip() if ":" in raw_email else raw_email.strip()
    is_iap = bool(email)
    if not email:
        email = "buyer@primark.com"
        name = "Primark Buyer"
        initials = "PB"
    else:
        local_part = email.split("@", 1)[0]
        parts = [p for p in local_part.replace(".", " ").replace("_", " ").replace("-", " ").split() if p]
        name = " ".join(p.capitalize() for p in parts) if parts else local_part
        initials = (parts[0][0] + parts[-1][0]).upper() if len(parts) >= 2 else local_part[:2].upper()
    return {
        "email": email,
        "name": name,
        "initials": initials,
        "role": "Buying & Licensing",
        "authenticated_via": "Google Cloud IAP" if is_iap else "Local Preview",
    }


@router.get("/status")
async def system_status() -> dict:
    """Report which live data collectors & AI providers are configured (no secrets)."""
    return {
        "ai_provider": llm.provider_name(),
        "ai_configured": bool(os.getenv("GEMINI_API_KEY") or os.getenv("ANTHROPIC_API_KEY")),
        "connectors": {
            "gemini_ai": bool(os.getenv("GEMINI_API_KEY")),
            "youtube_api": bool(os.getenv("YOUTUBE_API_KEY")),
            "apify_social": bool(os.getenv("APIFY_API_TOKEN")),
            "google_trends_rss": True,
            "apple_music_rss": True,
            "music_press_rss": True,
        },
        "time": datetime.utcnow().isoformat(),
    }


def _assemble_global_from_regions() -> dict | None:
    """
    Build a global snapshot by merging all available region snapshots.
    Used when no global snapshot exists (e.g. only region-scoped refreshes have run).
    Deduplicates by trend id and merges region lists.
    """
    seen_ids: dict[str, dict] = {}
    latest_refresh = ""
    all_clusters: list = []

    for geo in _ALL_REGIONS:
        cached = cache_get(_cache_key(geo))
        if not cached:
            continue
        if cached.get("refreshed_at", "") > latest_refresh:
            latest_refresh = cached["refreshed_at"]
        for trend in cached.get("trends", []):
            tid = trend["id"]
            if tid not in seen_ids:
                seen_ids[tid] = trend
            else:
                existing = seen_ids[tid]
                merged = sorted(set(existing.get("regions", []) + trend.get("regions", [])))
                seen_ids[tid] = {**existing, "regions": merged}
        all_clusters.extend(cached.get("clusters", []))

    if not seen_ids:
        return None

    order = {"BUY": 0, "WATCH": 1, "REMOVE": 2}
    trends = sorted(
        seen_ids.values(),
        key=lambda t: (order.get(t.get("recommendation", "WATCH"), 3), -t.get("confidence", 0)),
    )

    cluster_ids: set = set()
    unique_clusters = []
    for c in all_clusters:
        if c["id"] not in cluster_ids:
            cluster_ids.add(c["id"])
            unique_clusters.append(c)

    return {
        "refreshed_at": latest_refresh,
        "trends": trends,
        "clusters": unique_clusters,
        "total_discovered": sum((cache_get(_cache_key(geo)) or {}).get("total_discovered", 0) for geo in _ALL_REGIONS),
        "total_classified_music": len(trends),
    }


@router.get("/trends", response_model=DashboardResponse)
async def get_trends(region: str | None = Query(default=None)) -> DashboardResponse:
    region_upper = region.upper() if region else None

    if region_upper:
        region_cached = cache_get(_cache_key(region_upper))
        global_cached = cache_get(_cache_key(None))

        # Prefer whichever snapshot is more recent
        if region_cached and global_cached:
            r_time = region_cached.get("refreshed_at", "")
            g_time = global_cached.get("refreshed_at", "")
            cached = region_cached if r_time >= g_time else global_cached
        else:
            cached = region_cached or global_cached

        if cached is None:
            raise HTTPException(
                status_code=503,
                detail="No data available yet. Trigger POST /api/refresh to start discovery.",
            )

        dashboard = DashboardResponse(**cached)
        hydrated = [_hydrate_trend(t) for t in dashboard.trends]

        # If serving from global snapshot, filter to requested region
        if cached is global_cached and cached is not region_cached:
            hydrated = [t for t in hydrated if region_upper in t.regions]

        filtered_ids = {t.id for t in hydrated}
        clusters = [
            c.model_copy(update={"trend_ids": [tid for tid in c.trend_ids if tid in filtered_ids]})
            for c in dashboard.clusters
        ]
        clusters = [c for c in clusters if c.trend_ids]
        return dashboard.model_copy(update={"trends": hydrated, "clusters": clusters})

    # Global view: prefer global snapshot, fall back to assembled region snapshots
    cached = cache_get(_cache_key(None))
    if cached is None:
        cached = _assemble_global_from_regions()
    if cached is None:
        raise HTTPException(
            status_code=503,
            detail="No data available yet. Trigger POST /api/refresh to start discovery.",
        )

    dashboard = DashboardResponse(**cached)
    all_hydrated = [_hydrate_trend(t) for t in dashboard.trends]
    return dashboard.model_copy(update={"trends": all_hydrated})


@router.get("/trends/{trend_id}", response_model=Trend)
async def get_trend_detail(trend_id: str) -> Trend:
    # Search global snapshot first, then every supported market snapshot
    sources = [cache_get(_cache_key(None))] + [cache_get(_cache_key(geo)) for geo in _LOOKUP_REGIONS]
    for cached in sources:
        if not cached:
            continue
        dashboard = DashboardResponse(**cached)
        trend = next((t for t in dashboard.trends if t.id == trend_id), None)
        if trend is not None:
            return _hydrate_trend(trend)
    raise HTTPException(status_code=404, detail=f"Trend '{trend_id}' not found.")


@router.post("/trends/{trend_id}/backfill", response_model=Trend)
async def backfill_single_trend(trend_id: str) -> Trend:
    """On-demand 13-week YouTube/social backfill for a single trend (~1-2s)."""
    trend = await get_trend_detail(trend_id)
    await backfill_trajectory(trend.id, trend.name)
    hydrated = _hydrate_trend(trend)

    raw_social = get_social_history(trend.id) or []
    metrics = buzz_metrics(raw_social)
    if metrics["data_weeks"] >= 2:
        rec, conf = recommendation_from_buzz(metrics)
        stage = derive_trajectory_stage(
            rec,
            metrics["momentum_pct"],
            metrics["weeks_since_peak"],
            int(metrics["current_buzz"]),
            int(metrics["peak_buzz"]),
        )
        yt_total = sum(p.get("youtube", 0) for p in raw_social)
        ev = [e for e in (hydrated.evidence or []) if e.get("source") != "YouTube Data API v3"]
        if yt_total > 0:
            ev.append({
                "source": "YouTube Data API v3",
                "metric": f"{yt_total} videos / 13w",
                "detail": f"4-week velocity {metrics['momentum_pct']:+.1f}% (current buzz {int(metrics['current_buzz'])} vs 13w peak {int(metrics['peak_buzz'])}, {metrics['weeks_since_peak']}w since peak).",
            })
        hydrated = hydrated.model_copy(
            update={
                "recommendation": rec,
                "confidence": conf,
                "slope_4w": metrics["momentum_pct"],
                "slope_4w_prior": metrics["prior_momentum_pct"],
                "peak_value": int(metrics["peak_buzz"]),
                "current_value": int(metrics["current_buzz"]),
                "weeks_since_peak": metrics["weeks_since_peak"],
                "trajectory_stage": stage,
                "evidence": ev,
            }
        )
    return hydrated


@router.post("/refresh")
async def trigger_refresh(
    background_tasks: BackgroundTasks,
    region: str | None = Query(default=None),
    dry_run: bool = Query(default=False),
    demographic: str = Query(default="all"),
    days: int = Query(default=90),
) -> dict:
    region_upper = region.upper() if region else None

    # Prevent concurrent runs for the same region scope
    running = [j for j in _refresh_jobs.values() if j["status"] == "running" and j.get("region") == region_upper]
    if running:
        return {
            "job_id": None,
            "status": "already_running",
            "message": f"A refresh is already in progress for region: {region_upper or 'ALL'}.",
        }

    job_id = str(uuid.uuid4())
    _refresh_jobs[job_id] = {
        "status": "running",
        "region": region_upper,
        "dry_run": dry_run,
        "demographic": demographic,
        "days": days,
        "started_at": datetime.utcnow().isoformat(),
    }
    background_tasks.add_task(_run_discovery_job, job_id, region_upper, dry_run, demographic, days)
    return {
        "job_id": job_id,
        "status": "running",
        "region": region_upper or "ALL",
        "dry_run": dry_run,
        "demographic": demographic,
        "days": days,
    }


@router.post("/backfill")
async def trigger_backfill(
    background_tasks: BackgroundTasks,
) -> dict:
    """Manually trigger social history backfill (TikTok + Instagram via Apify). Costs Apify credits."""
    cached = cache_get(_cache_key(None))
    trend_pairs: list[tuple[str, str]] = []
    if cached:
        trend_pairs = [(t["id"], t["name"]) for t in cached.get("trends", [])]

    if not trend_pairs:
        return {"job_id": None, "status": "failed", "message": "No trends in snapshot to backfill."}

    running = [j for j in _backfill_jobs.values() if j["status"] == "running"]
    if running:
        return {"job_id": None, "status": "already_running", "message": "A backfill is already in progress."}

    job_id = str(uuid.uuid4())
    _backfill_jobs[job_id] = {
        "status": "running",
        "trend_count": len(trend_pairs),
        "started_at": datetime.utcnow().isoformat(),
    }
    background_tasks.add_task(_run_backfill_job, job_id, trend_pairs)
    return {"job_id": job_id, "status": "running", "trend_count": len(trend_pairs)}


@router.get("/backfill/{job_id}")
async def get_backfill_status(job_id: str) -> dict:
    if job_id not in _backfill_jobs:
        raise HTTPException(status_code=404, detail="Backfill job not found.")
    return _backfill_jobs[job_id]


@router.get("/refresh/{job_id}")
async def get_refresh_status(job_id: str) -> dict:
    if job_id not in _refresh_jobs:
        raise HTTPException(status_code=404, detail="Job not found.")
    return _refresh_jobs[job_id]


_DESIGN_CACHE_TTL = 86400  # 24 hours


@router.get("/trends/{trend_id}/design", response_model=TrendDesignResponse)
async def get_trend_design(
    trend_id: str,
    force: bool = Query(default=False),
) -> TrendDesignResponse:
    cache_key = f"trend_design:{trend_id}"
    if not force:
        cached = cache_get(cache_key)
        if cached is not None:
            return TrendDesignResponse(**cached)

    # Look up the trend to get name/cluster/summary/regions
    sources = [cache_get(_cache_key(None))] + [cache_get(_cache_key(geo)) for geo in _LOOKUP_REGIONS]
    trend: Trend | None = None
    for src in sources:
        if not src:
            continue
        dashboard = DashboardResponse(**src)
        trend = next((t for t in dashboard.trends if t.id == trend_id), None)
        if trend is not None:
            break

    if trend is None:
        raise HTTPException(status_code=404, detail=f"Trend '{trend_id}' not found.")

    gen_z_dict, millennial_dict = await translate_both_demographics(
        trend_name=trend.name,
        cluster=trend.cluster,
        summary=trend.summary,
        regions=trend.regions or ["GB"],
    )

    gen_z_tp, millennial_tp = await asyncio.gather(
        generate_tech_pack_ai(gen_z_dict, trend.name, trend.regions or ["GB"]),
        generate_tech_pack_ai(millennial_dict, trend.name, trend.regions or ["GB"]),
    )

    response = TrendDesignResponse(
        trend_id=trend_id,
        gen_z=DesignConcept(**gen_z_dict),
        millennial=DesignConcept(**millennial_dict),
        gen_z_tech_pack=TechPack(**gen_z_tp),
        millennial_tech_pack=TechPack(**millennial_tp),
        generated_at=datetime.utcnow().isoformat(),
    )
    cache_set(cache_key, response.model_dump(), ttl_seconds=_DESIGN_CACHE_TTL)
    return response
