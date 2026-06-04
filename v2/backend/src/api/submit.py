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


async def _validate_trend(name: str, hashtags: list[str] | None) -> tuple[bool, str]:
    """
    Ask the LLM whether the submitted name is a real music/culture trend.
    Returns (is_valid, rejection_reason_or_empty).
    """
    context = f'Name: "{name}"'
    if hashtags:
        context += f"\nHashtags: {', '.join(hashtags)}"

    prompt = f"""You are a trend validator for Primark, a UK high-street retailer.

Determine whether the following is a genuine music, youth culture, or lifestyle trend
with potential for merchandise at a high-street retailer.

Valid examples: music artists, bands, DJs, music festivals, aesthetic movements
(e.g. "cottagecore"), genre revivals.
Invalid examples: food brands, politicians, sports teams, generic product names,
unrelated TV shows, company names.

{context}

Return JSON only: {{"valid": true/false, "reason": "one sentence explanation if invalid, else null"}}"""

    try:
        raw = llm.complete(prompt, fast=True)
        data = json.loads(raw)
        if data.get("valid"):
            return True, ""
        return False, data.get("reason") or "Not recognised as a music or culture trend."
    except Exception as e:
        logger.error("Trend validation failed: %s", e)
        return True, ""  # fail open — let the enrichment proceed


async def _generate_summary_single(trend: Trend) -> str:
    prompt = f"""Write a brief 2-sentence buyer-focused summary for this trend at Primark.
Focus on: what it represents, merch/product opportunities, and trajectory direction.

Name: {trend.name}
Recommendation: {trend.recommendation.value}
Momentum: {round(trend.slope_4w, 1)}%
Cluster: {trend.cluster or "Unknown"}

Return plain text only, no JSON."""

    try:
        return llm.complete(prompt, fast=False)
    except Exception:
        return ""


@router.post("/trends/submit", response_model=Trend)
async def submit_trend(body: SubmitTrendRequest) -> Trend:
    name = body.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Trend name is required.")

    slug = _slugify(name)

    # Step 1: Validate
    is_valid, rejection_reason = await _validate_trend(name, body.hashtags)
    if not is_valid:
        raise HTTPException(status_code=422, detail=rejection_reason)

    # Step 2: Enrich — use X as source (user-submitted), default to GB region
    # If Apify quota is exhausted, enrich_trend will still work — just no social history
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

    # Step 3: Safety filter
    [trend] = await apply_safety_filter([trend])

    # Step 4: Summary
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
