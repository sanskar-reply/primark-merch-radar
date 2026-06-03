import logging
from datetime import datetime

from src.collectors.google_trends import (
    get_trajectory_from_snapshots,
    record_snapshot,
)
from src.engine.scorer import calculate_slope, get_peak_info, get_recommendation
from src.engine.trajectory_backfiller import get_social_history, get_top_post
from src.models.trend import (
    SafetyAdvisory,
    SocialWeekPoint,
    TopPost,
    TrajectoryPoint,
    Trend,
    TrendSource,
)

logger = logging.getLogger(__name__)

# Score weights for synthesising a current signal strength from available data
_SOURCE_WEIGHTS = {
    TrendSource.GOOGLE: 30,
    TrendSource.X: 30,
    TrendSource.YOUTUBE: 20,
    TrendSource.TIKTOK: 20,
    TrendSource.INSTAGRAM: 20,
}


def _compute_signal_score(
    sources: list[TrendSource],
    regions: list[str],
    metadata: dict | None = None,
) -> int:
    """
    Synthesise a 0-100 signal strength from source breadth and region coverage.
    Used to record a weekly snapshot and bootstrap the trajectory.
    """
    raw = sum(_SOURCE_WEIGHTS.get(s, 10) for s in sources)
    region_bonus = min(len(regions) * 10, 30)
    score = min(raw + region_bonus, 100)
    return score


async def enrich_trend(
    name: str,
    sources: list[TrendSource],
    slug: str,
    regions: list[str] | None = None,
) -> Trend | None:
    try:
        current_score = _compute_signal_score(sources, regions or ["GB"])

        # Record this week's score — builds trajectory over time
        record_snapshot(slug, current_score)

        # Retrieve accumulated history (may be 1 point on first run)
        history = get_trajectory_from_snapshots(slug)

        # Need at least 1 data point
        if not history:
            logger.warning("No trajectory data for %s — skipping", name)
            return None

        trajectory_scores = [p["score"] for p in history]
        trajectory = [TrajectoryPoint(week=p["week"], score=p["score"]) for p in history]

        slope_4w = calculate_slope(trajectory_scores, min(4, len(trajectory_scores)))
        slope_4w_prior = calculate_slope(trajectory_scores[-8:-4], 4) if len(trajectory_scores) >= 8 else 0.0

        peak_value, weeks_since_peak = get_peak_info(trajectory_scores)
        current_value = trajectory_scores[-1]

        recommendation, confidence = get_recommendation(trajectory_scores, current_value, peak_value)

        raw_social = get_social_history(slug) or []
        social_history = [
            SocialWeekPoint(
                week=p["week"],
                instagram=p.get("instagram", 0),
                tiktok=p.get("tiktok", 0),
                youtube=p.get("youtube", 0),
            )
            for p in raw_social
        ]

        raw_top = get_top_post(slug)
        top_post = TopPost(**raw_top) if raw_top else None

        return Trend(
            id=slug,
            name=name,
            recommendation=recommendation,
            confidence=confidence,
            cluster=None,
            trajectory=trajectory,
            social_history=social_history,
            top_post=top_post,
            slope_4w=slope_4w,
            slope_4w_prior=slope_4w_prior,
            peak_value=peak_value,
            weeks_since_peak=weeks_since_peak,
            current_value=current_value,
            related_queries_rising=[],
            related_queries_top=[],
            sources=sources,
            source_count=len(sources),
            regions=sorted(set(regions or ["GB"])),
            safety_advisory=SafetyAdvisory(flagged=False),
            summary="",
            refreshed_at=datetime.utcnow().isoformat(),
        )

    except Exception as e:
        logger.error("Failed to enrich trend %s: %s", name, e)
        return None


async def enrich_all(
    artists: list[tuple[str, str, list[TrendSource], list[str]]],  # (name, slug, sources, regions)
) -> list[Trend]:
    enriched: list[Trend] = []
    for name, slug, sources, regions in artists:
        trend = await enrich_trend(name, sources, slug, regions)
        if trend is not None:
            enriched.append(trend)
    return enriched
