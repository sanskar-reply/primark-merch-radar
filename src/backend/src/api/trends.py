import asyncio
import logging
import os
import uuid
from datetime import datetime

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query, Request, Response
from pydantic import BaseModel

from src.auth import get_verified_user
from src.cache import (
    cache_get,
    cache_set,
    get_buyer_watchlist,
    query_trend_history,
    set_buyer_watchlist_status,
)
from src.collectors.google_trends import get_google_trends_status
from src.engine import llm
from src.engine.design_translator import translate_both_demographics
from src.engine.discovery import ALL_SUPPORTED_REGIONS, _cache_key, run_discovery
from src.engine.scorer import compute_blended_metrics, derive_trajectory_stage
from src.engine.tech_pack_generator import generate_tech_pack_ai
from src.engine.trajectory_backfiller import (
    backfill_all,
    backfill_trajectory,
    get_social_histories_batch,
    get_social_history,
)
from src.models.trend import (
    DashboardResponse,
    DesignConcept,
    SocialWeekPoint,
    TechPack,
    Trend,
    TrendDesignResponse,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api")

_ALL_REGIONS = ALL_SUPPORTED_REGIONS
_LOOKUP_REGIONS = ALL_SUPPORTED_REGIONS


def _hydrate_trend(
    trend: Trend,
    *,
    raw_social: list[dict] | None = None,
    social_preloaded: bool = False,
) -> Trend:
    """
    Patch cached 13-week YouTube history onto a trend if fresher than the snapshot,
    and normalize any legacy 'X' feed label in cached evidence text.
    """
    updates: dict = {}

    if trend.evidence:
        cleaned_ev = []
        changed = False
        for ev in trend.evidence:
            detail = str(ev.get("detail") or "")
            if " X," in detail or " X." in detail or ": X," in detail or ": X." in detail:
                detail = (
                    detail.replace(": X,", ": Press & Search,")
                    .replace(": X.", ": Press & Search.")
                    .replace(", X,", ", Press & Search,")
                    .replace(", X.", ", Press & Search.")
                )
                changed = True
                cleaned_ev.append({**ev, "detail": detail})
            else:
                cleaned_ev.append(ev)
        if changed:
            updates["evidence"] = cleaned_ev

    social_rows = raw_social if social_preloaded else get_social_history(trend.id)
    if social_rows:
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
            for p in social_rows
        ]
    return trend.model_copy(update=updates) if updates else trend


def _hydrate_trends_batch(trends: list[Trend]) -> list[Trend]:
    """Hydrate a list of trends using a single batched SQLite query for social histories."""
    if not trends:
        return []
    social_map = get_social_histories_batch([t.id for t in trends])
    return [
        _hydrate_trend(t, raw_social=social_map.get(t.id), social_preloaded=True)
        for t in trends
    ]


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
    """Resolve authenticated user from Firebase ID Token (preferred), Cloud Run IAP, or local preview."""
    return get_verified_user(request)


@router.get("/status")
async def system_status() -> dict:
    """Report which live data collectors & AI providers are configured (no secrets)."""
    gt_status = get_google_trends_status()
    return {
        "ai_provider": llm.provider_name(),
        "ai_configured": bool(os.getenv("GEMINI_API_KEY") or os.getenv("ANTHROPIC_API_KEY")),
        "connectors": {
            "gemini_ai": bool(os.getenv("GEMINI_API_KEY")),
            "bigquery_google_trends": gt_status["bigquery_google_trends"],
            "google_trends_alpha": gt_status["google_trends_alpha"],
            "youtube_api": bool(os.getenv("YOUTUBE_API_KEY")),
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
async def get_trends(
    response: Response,
    region: str | None = Query(default=None),
) -> DashboardResponse:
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
        trends_to_hydrate = dashboard.trends
        # If serving from global snapshot, filter to requested region before hydrating
        if cached is global_cached and cached is not region_cached:
            trends_to_hydrate = [t for t in trends_to_hydrate if region_upper in t.regions]
        hydrated = _hydrate_trends_batch(trends_to_hydrate)

        filtered_ids = {t.id for t in hydrated}
        clusters = [
            c.model_copy(update={"trend_ids": [tid for tid in c.trend_ids if tid in filtered_ids]})
            for c in dashboard.clusters
        ]
        clusters = [c for c in clusters if c.trend_ids]
        response.headers["Cache-Control"] = "private, max-age=30"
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
    all_hydrated = _hydrate_trends_batch(dashboard.trends)
    response.headers["Cache-Control"] = "private, max-age=30"
    return dashboard.model_copy(update={"trends": all_hydrated})


def _recompute_with_social(hydrated: Trend, raw_social: list[dict]) -> Trend:
    gt_raw = [{"week": p.week, "score": p.score} for p in hydrated.google_trends_history]
    blended = compute_blended_metrics(
        gt_history=gt_raw,
        social_history=raw_social,
        rising_percent_gain=hydrated.google_trends_percent_gain,
    )
    stage = derive_trajectory_stage(
        recommendation=blended["recommendation"],
        slope_4w=blended["momentum_pct"],
        weeks_since_peak=blended["weeks_since_peak"],
        current_value=blended["current_value"],
        peak_value=blended["peak_value"],
        has_real_data=blended["has_real_data"],
    )
    yt_total = sum(p.get("youtube", 0) for p in raw_social)
    ev = [e for e in (hydrated.evidence or []) if e.get("source") != "YouTube Data API v3"]
    if yt_total > 0:
        ev.append(
            {
                "source": "YouTube Data API v3",
                "metric": f"{yt_total} videos / 13w",
                "detail": (
                    f"4-week velocity {blended['momentum_pct']:+.1f}% "
                    f"(current {blended['current_value']} vs peak {blended['peak_value']}, "
                    f"{blended['weeks_since_peak']}w since peak)."
                ),
            }
        )
    return hydrated.model_copy(
        update={
            "recommendation": blended["recommendation"],
            "confidence": blended["confidence"],
            "slope_4w": blended["momentum_pct"],
            "slope_4w_prior": blended["prior_momentum_pct"],
            "peak_value": blended["peak_value"],
            "current_value": blended["current_value"],
            "weeks_since_peak": blended["weeks_since_peak"],
            "data_completeness": blended["data_completeness"],
            "trajectory_stage": stage,
            "evidence": ev,
        }
    )


class WatchlistUpdate(BaseModel):
    status: str | None = "shortlisted"  # "watching" | "shortlisted" | "approved" | "none"


@router.get("/watchlist")
async def list_watchlist(request: Request) -> dict:
    """Return the signed-in buyer's persistent Watchlist / Shortlist pipeline."""
    user = get_verified_user(request)
    items = get_buyer_watchlist(user["email"])
    return {"user": user["email"], "items": items, "count": len(items)}


@router.put("/watchlist/{trend_id}")
async def update_watchlist(trend_id: str, body: WatchlistUpdate, request: Request) -> dict:
    """Add, move, or remove a trend in the buyer's personal Shortlist / 2-Week Drop pipeline."""
    user = get_verified_user(request)
    status = body.status if body.status in ("watching", "shortlisted", "approved", "none", None) else "shortlisted"
    items = set_buyer_watchlist_status(user["email"], trend_id, status)
    return {"user": user["email"], "trend_id": trend_id, "status": status, "items": items, "count": len(items)}


@router.get("/trends/history")
async def get_trends_history(
    days: int = Query(default=7, ge=1, le=365),
    region: str | None = Query(default=None),
) -> dict:
    """Return tunable historical trend log (7d | 14d | 30d | 90d) + movers diff."""
    return query_trend_history(days=days, region=region)


@router.get("/trends/{trend_id}", response_model=Trend)
async def get_trend_detail(trend_id: str, response: Response) -> Trend:
    sources = [cache_get(_cache_key(None))] + [cache_get(_cache_key(geo)) for geo in _LOOKUP_REGIONS]
    for cached in sources:
        if not cached:
            continue
        dashboard = DashboardResponse(**cached)
        trend = next((t for t in dashboard.trends if t.id == trend_id), None)
        if trend is not None:
            hydrated = _hydrate_trend(trend)
            # Auto-populate YouTube 13w seamlessly on first open if missing or all-zero
            has_yt = any(p.youtube > 0 for p in (hydrated.social_history or []))
            if not has_yt and os.getenv("YOUTUBE_API_KEY"):
                raw_social = await backfill_trajectory(hydrated.id, hydrated.name)
                if raw_social:
                    hydrated = _hydrate_trend(hydrated)
                    hydrated = _recompute_with_social(hydrated, raw_social)
            response.headers["Cache-Control"] = "private, max-age=30"
            return hydrated
    raise HTTPException(status_code=404, detail=f"Trend '{trend_id}' not found.")


@router.post("/trends/{trend_id}/backfill", response_model=Trend)
async def backfill_single_trend(trend_id: str, response: Response) -> Trend:
    """Admin/force-refresh 13-week YouTube history for a single trend."""
    trend = await get_trend_detail(trend_id, response)
    raw_social = await backfill_trajectory(trend.id, trend.name, force=True)
    hydrated = _hydrate_trend(trend)
    if raw_social:
        return _recompute_with_social(hydrated, raw_social)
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
    http_response: Response,
    force: bool = Query(default=False),
) -> TrendDesignResponse:
    cache_key = f"trend_design:{trend_id}"
    if not force:
        cached = cache_get(cache_key)
        if cached is not None:
            http_response.headers["Cache-Control"] = "private, max-age=300"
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
    http_response.headers["Cache-Control"] = "private, max-age=300"
    return response
