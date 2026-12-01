import logging
import os
import uuid
from datetime import datetime

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query

from src.cache import cache_get
from src.engine.discovery import _cache_key, run_discovery
from src.engine.trajectory_backfiller import get_social_history, get_top_post
from src.models.trend import DashboardResponse, SocialWeekPoint, TopPost, Trend

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api")

_TRENDS_PER_REGION = int(os.getenv("TRENDS_PER_REGION", "5"))
_ALL_REGIONS = ["GB", "ES", "FR", "PL"]
_GLOBAL_CAP = len(_ALL_REGIONS) * _TRENDS_PER_REGION + int(os.getenv("GLOBAL_EXTRA_TRENDS", "5"))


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


async def _run_discovery_job(job_id: str, region: str | None) -> None:
    try:
        _refresh_jobs[job_id]["status"] = "running"
        await run_discovery(region=region)
        _refresh_jobs[job_id]["status"] = "done"
        _refresh_jobs[job_id]["finished_at"] = datetime.utcnow().isoformat()
    except Exception as e:
        logger.error("Discovery job %s failed: %s", job_id, e)
        _refresh_jobs[job_id]["status"] = "failed"
        _refresh_jobs[job_id]["error"] = str(e)


@router.get("/health")
async def health() -> dict:
    return {"status": "ok", "time": datetime.utcnow().isoformat()}


def _assemble_global_from_regions() -> dict | None:
    """
    Build a global snapshot by merging all available region snapshots.
    Used when no global snapshot exists (e.g. only region-scoped refreshes have run).
    Deduplicates by trend id, merges regions lists, caps at _GLOBAL_CAP.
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
                # Merge region tags
                existing = seen_ids[tid]
                merged = sorted(set(existing.get("regions", []) + trend.get("regions", [])))
                seen_ids[tid] = {**existing, "regions": merged}
        all_clusters.extend(cached.get("clusters", []))

    if not seen_ids:
        return None

    # Global view = trends present in 2+ regions (genuinely cross-market)
    # Single-region trends stay in their region view only
    cross_market = {tid: t for tid, t in seen_ids.items() if len(t.get("regions", [])) >= 2}
    # If fewer than 5 cross-market trends exist, relax to 1+ region so the view isn't empty
    pool = cross_market if len(cross_market) >= 5 else seen_ids

    order = {"BUY": 0, "WATCH": 1, "REMOVE": 2}
    trends = sorted(
        pool.values(),
        key=lambda t: (order.get(t.get("recommendation", "WATCH"), 3), -t.get("confidence", 0)),
    )[:_GLOBAL_CAP]

    # Deduplicate clusters by id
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
        # Region view: use region snapshot directly, fall back to global filtered
        cached = cache_get(_cache_key(region_upper))
        if cached is None:
            cached = cache_get(_cache_key(None))
        if cached is None:
            raise HTTPException(
                status_code=503,
                detail="No data available yet. Trigger POST /api/refresh to start discovery.",
            )
        dashboard = DashboardResponse(**cached)
        hydrated = [_hydrate_trend(t) for t in dashboard.trends]
        # Filter to requested region if we fell back to global snapshot
        if region_upper not in (dashboard.refreshed_at or "") and cached == cache_get(_cache_key(None)):
            hydrated = [t for t in hydrated if region_upper in t.regions]
        hydrated = hydrated[:_TRENDS_PER_REGION]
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

    # Global view: only show cross-market trends (2+ regions)
    cross_market = [t for t in all_hydrated if len(t.regions) >= 2]
    hydrated = cross_market if len(cross_market) >= 5 else all_hydrated
    return dashboard.model_copy(update={"trends": hydrated[:_GLOBAL_CAP]})


@router.get("/trends/{trend_id}", response_model=Trend)
async def get_trend_detail(trend_id: str) -> Trend:
    # Search global snapshot first, then each region snapshot
    sources = [cache_get(_cache_key(None))] + [cache_get(_cache_key(geo)) for geo in _ALL_REGIONS]
    for cached in sources:
        if not cached:
            continue
        dashboard = DashboardResponse(**cached)
        trend = next((t for t in dashboard.trends if t.id == trend_id), None)
        if trend is not None:
            return _hydrate_trend(trend)
    raise HTTPException(status_code=404, detail=f"Trend '{trend_id}' not found.")


@router.post("/refresh")
async def trigger_refresh(
    background_tasks: BackgroundTasks,
    region: str | None = Query(default=None),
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
        "started_at": datetime.utcnow().isoformat(),
    }
    background_tasks.add_task(_run_discovery_job, job_id, region_upper)
    return {"job_id": job_id, "status": "running", "region": region_upper or "ALL"}


@router.get("/refresh/{job_id}")
async def get_refresh_status(job_id: str) -> dict:
    if job_id not in _refresh_jobs:
        raise HTTPException(status_code=404, detail="Job not found.")
    return _refresh_jobs[job_id]
