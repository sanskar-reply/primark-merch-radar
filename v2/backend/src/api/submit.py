import json
import logging
import re
from datetime import datetime

from fastapi import APIRouter, HTTPException

from src.cache import cache_get, cache_set
from src.engine import llm
from src.engine.discovery import _cache_key
from src.engine.enricher import enrich_trend
from src.engine.safety_filter import apply_safety_filter
from src.engine.trajectory_backfiller import backfill_trajectory
from src.models.trend import (
    DashboardResponse,
    SubmitTrendRequest,
    Trend,
    TrendSource,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api")

_SUBMIT_TTL = 604800  # 7 days — same as dashboard snapshot


def _slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")


async def _validate_trend(name: str, hashtags: list[str] | None) -> tuple[bool, str, str]:
    """
    Ask the LLM whether the submitted name has Primark merchandise potential.
    Returns (is_valid, rejection_reason_or_empty, vertical).
    """
    context = f'Name: "{name}"'
    if hashtags:
        context += f"\nHashtags: {', '.join(hashtags)}"

    prompt = f"""You are a licensing & trend analyst for Primark, a UK/EU high-street retailer targeting 16–40 year olds.

Determine whether the following has genuine licensed or inspired merchandise potential for Gen Z / Millennials at Primark.

VALID examples (and their vertical):
- Music: music artists, bands, DJs, K-pop/Latin acts, tours, music festivals
- Sport × Culture: iconic athletes & sport-fashion crossovers with streetwear/fan-apparel demand (e.g. Jude Bellingham, Lewis Hamilton, F1 paddock, blokecore, WNBA/tennis style icons)
- Film & Gaming: films, TV shows, anime, franchises, video games with fan apparel appeal (e.g. Stranger Things, Wicked, Minecraft, Studio Ghibli)
- Aesthetics: wearable youth fashion movements (e.g. "brat summer", "cottagecore", "gorpcore", "indie sleaze", "blokecore")

INVALID examples: raw match scores/fixtures ("Arsenal vs Chelsea"), politicians, stock tickers/crypto, generic groceries, B2B software.

{context}

Return JSON only:
{{"valid": true/false, "vertical": "Music" | "Sport × Culture" | "Film & Gaming" | "Aesthetics", "reason": "one sentence explanation if invalid, else null"}}"""

    try:
        raw = llm.complete(prompt, fast=True)
        data = json.loads(raw)
        vertical = data.get("vertical") or "Music"
        if vertical not in ("Music", "Sport × Culture", "Film & Gaming", "Aesthetics"):
            vertical = "Music"
        if data.get("valid"):
            return True, "", vertical
        return False, data.get("reason") or "Not recognised as a merchandise-relevant cultural trend.", vertical
    except Exception as e:
        logger.error("Trend validation failed: %s", e)
        return True, "", "Music"  # fail open — let the enrichment proceed


async def _generate_summary_single(trend: Trend) -> str:
    prompt = f"""Write a brief 2-sentence buyer-focused, evidence-grounded summary for this trend at Primark.
Focus on: what cultural/fashion demand it represents, specific apparel/merch opportunities, and its trajectory ({trend.trajectory_stage}, {round(trend.slope_4w, 1)}% 4w momentum).

Name: {trend.name}
Vertical: {trend.vertical}
Recommendation: {trend.recommendation.value}
Trajectory Stage: {trend.trajectory_stage}
Momentum: {round(trend.slope_4w, 1)}%
Cluster: {trend.cluster or "Emerging Signal"}

Return JSON only: {{"summary": "your 2-sentence buyer summary"}}"""

    try:
        raw = llm.complete(prompt, fast=False)
        data = json.loads(raw)
        if isinstance(data, dict) and isinstance(data.get("summary"), str):
            return data["summary"].strip()
        return str(raw).strip()
    except Exception:
        return ""


@router.post("/trends/submit", response_model=Trend)
async def submit_trend(body: SubmitTrendRequest) -> Trend:
    name = body.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Trend name is required.")

    slug = _slugify(name)

    # Step 1: Validate (unless Buyer Override force=True)
    is_valid, rejection_reason, vertical = await _validate_trend(name, body.hashtags)
    if not is_valid and not body.force:
        raise HTTPException(status_code=422, detail=rejection_reason)

    # Step 2: Backfill 13-week YouTube/social history immediately so chart & momentum populate
    await backfill_trajectory(slug, name)

    # Step 3: Enrich — use X as source (user-submitted), default to GB region
    sources = [TrendSource.X]
    trend = await enrich_trend(
        name=name,
        sources=sources,
        slug=slug,
        regions=["GB"],
        momentum_hint="rising",
    )
    if trend is None:
        raise HTTPException(status_code=500, detail="Could not enrich trend — no trajectory data.")

    trend = trend.model_copy(update={"vertical": vertical})

    # Step 4: Safety filter
    [trend] = await apply_safety_filter([trend])

    # Step 5: Summary
    summary = await _generate_summary_single(trend)
    trend = trend.model_copy(update={"summary": summary, "refreshed_at": datetime.utcnow().isoformat()})

    # Step 5: Inject into cached dashboard snapshot (append, do not replace)
    _inject_into_snapshots(trend)

    logger.info("Submitted trend '%s' added to dashboard", name)
    return trend


def _inject_into_snapshots(trend: Trend) -> None:
    """Append the submitted trend into every cached region snapshot that exists."""
    snapshot_keys = [_cache_key(None)] + [_cache_key(geo) for geo in ["GB", "ES", "FR", "PL"]]
    for key in snapshot_keys:
        cached = cache_get(key)
        if cached is None:
            continue
        try:
            dashboard = DashboardResponse(**cached)
            # Don't duplicate if already present
            if any(t.id == trend.id for t in dashboard.trends):
                continue
            updated = dashboard.model_copy(update={"trends": [*dashboard.trends, trend]})
            cache_set(key, updated.model_dump(), ttl_seconds=_SUBMIT_TTL)
        except Exception as e:
            logger.warning("Could not inject submitted trend into snapshot %s: %s", key, e)
