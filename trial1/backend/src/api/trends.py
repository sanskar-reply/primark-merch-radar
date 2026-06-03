import logging
import uuid
from datetime import datetime

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query

from src.cache import cache_get
from src.engine.discovery import _cache_key, run_discovery
from src.engine.trajectory_backfiller import get_social_history, get_top_post
from src.models.trend import DashboardResponse, SocialWeekPoint, TopPost, Trend

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api")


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
                tiktok=p.get("tiktok", 0),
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


@router.get("/trends", response_model=DashboardResponse)
async def get_trends(region: str | None = Query(default=None)) -> DashboardResponse:
    region_upper = region.upper() if region else None

    # Try region-specific cache first, fall back to global snapshot filtered by region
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

    # If we loaded the global snapshot, filter it down to the requested region
    if region_upper and not cache_get(_cache_key(region_upper)):
        filtered = [t for t in hydrated if region_upper in t.regions]
        filtered_ids = {t.id for t in filtered}
        clusters = [
            c.model_copy(update={"trend_ids": [tid for tid in c.trend_ids if tid in filtered_ids]})
            for c in dashboard.clusters
        ]
        clusters = [c for c in clusters if c.trend_ids]
        return dashboard.model_copy(update={"trends": filtered, "clusters": clusters})

    return dashboard.model_copy(update={"trends": hydrated})


@router.get("/trends/{trend_id}", response_model=Trend)
async def get_trend_detail(trend_id: str) -> Trend:
    cached = cache_get(_cache_key(None))
    if cached is None:
        raise HTTPException(status_code=503, detail="No data available yet.")
    dashboard = DashboardResponse(**cached)
    trend = next((t for t in dashboard.trends if t.id == trend_id), None)
    if trend is None:
        raise HTTPException(status_code=404, detail=f"Trend '{trend_id}' not found.")
    return _hydrate_trend(trend)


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
