import logging
from datetime import datetime

from src.collectors.google_trends import (
    get_trajectory_from_snapshots,
    record_snapshot,
)
from src.engine.scorer import (
    buzz_metrics,
    calculate_slope,
    derive_trajectory_stage,
    get_peak_info,
    recommendation_from_buzz,
    recommendation_from_momentum,
)
from src.engine.trajectory_backfiller import get_social_history, get_top_post
from src.models.trend import (
    Recommendation,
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
    momentum_hint: str | None = None,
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

        raw_social = get_social_history(slug) or []
        social_history = [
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

        metrics = buzz_metrics(raw_social)
        has_engagement = metrics["data_weeks"] >= 2

        if has_engagement:
            recommendation, confidence = recommendation_from_buzz(metrics)
            # slope_4w expressed as % change (e.g. +45.0 = up 45%)
            slope_4w = metrics["momentum_pct"]
            slope_4w_prior = metrics["prior_momentum_pct"]
            peak_value = int(metrics["peak_buzz"])
            current_value = int(metrics["current_buzz"])
            weeks_since_peak = metrics["weeks_since_peak"]
        elif momentum_hint:
            recommendation, confidence = recommendation_from_momentum(momentum_hint)
            slope_hint = {"breaking": 40.0, "rising": 25.0, "peaked": 5.0}
            slope_4w = slope_hint.get(momentum_hint, 0.0)
            slope_4w_prior = 0.0
            peak_value, weeks_since_peak = get_peak_info(trajectory_scores)
            current_value = trajectory_scores[-1] if trajectory_scores else 0
        else:
            # No engagement data and no hint — use trajectory only
            slope_4w = calculate_slope(trajectory_scores, min(4, len(trajectory_scores)))
            slope_4w_prior = 0.0
            peak_value, weeks_since_peak = get_peak_info(trajectory_scores)
            current_value = trajectory_scores[-1] if trajectory_scores else 0
            confidence = 0.15
            recommendation = Recommendation.WATCH

        raw_top = get_top_post(slug)
        top_post = TopPost(**raw_top) if raw_top else None

        stage = derive_trajectory_stage(
            recommendation=recommendation,
            slope_4w=slope_4w,
            weeks_since_peak=weeks_since_peak,
            current_value=current_value,
            peak_value=peak_value,
        )

        # Build deterministic, auditable evidence items from real ingested signals
        evidence: list[dict] = []
        region_list = sorted(set(regions or ["GB"]))
        evidence.append({
            "source": "Market Coverage",
            "metric": f"{len(region_list)} market{'s' if len(region_list) != 1 else ''} ({', '.join(region_list)})",
            "detail": f"Detected across {len(sources)} live signal feed{'s' if len(sources) != 1 else ''}: {', '.join(s.value.replace('_', ' ').title() for s in sources)}.",
        })
        yt_total = sum(p.youtube for p in social_history)
        if yt_total > 0:
            evidence.append({
                "source": "YouTube Data API v3",
                "metric": f"{yt_total} videos / 13w",
                "detail": f"4-week velocity {slope_4w:+.1f}% (current buzz {current_value} vs 13w peak {peak_value}, {weeks_since_peak}w since peak).",
            })
        elif momentum_hint:
            evidence.append({
                "source": "Gemini Search Grounding",
                "metric": f"Signal: {momentum_hint.title()}",
                "detail": f"Real-time web & press oracle classified momentum as {momentum_hint} ({slope_4w:+.1f}% bootstrap slope).",
            })

        now = datetime.utcnow().isoformat()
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
            regions=region_list,
            safety_advisory=SafetyAdvisory(flagged=False),
            summary="",
            vertical="Music",
            trajectory_stage=stage,
            evidence=evidence,
            refreshed_at=now,
            first_seen_at=now,
            last_seen_at=now,
        )

    except Exception as e:
        logger.error("Failed to enrich trend %s: %s", name, e)
        return None


async def enrich_all(
    artists: list[tuple[str, str, list[TrendSource], list[str]]],  # (name, slug, sources, regions)
    momentum_hints: dict[str, str] | None = None,  # name_lower -> "breaking"|"rising"|"peaked"
) -> list[Trend]:
    hints = momentum_hints or {}
    enriched: list[Trend] = []
    for name, slug, sources, regions in artists:
        hint = hints.get(name.lower())
        trend = await enrich_trend(name, sources, slug, regions, momentum_hint=hint)
        if trend is not None:
            enriched.append(trend)
    return enriched
