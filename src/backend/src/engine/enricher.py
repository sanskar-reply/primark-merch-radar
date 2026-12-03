"""
Zero-synthetic trend enricher.
Attaches real BigQuery Google Trends 52-week history + sub-region interest + rising % gain
and real 13-week YouTube Data API v3 history, then runs deterministic dual-signal scoring.
"""

import logging
from datetime import datetime

from src.collectors.google_trends_provider import GoogleTrendsTermData
from src.engine.scorer import (
    compute_blended_metrics,
    derive_trajectory_stage,
)
from src.engine.trajectory_backfiller import get_social_history
from src.models.trend import (
    SafetyAdvisory,
    SocialWeekPoint,
    SubRegionScore,
    TrajectoryPoint,
    Trend,
    TrendSource,
)

logger = logging.getLogger(__name__)


async def enrich_trend(
    name: str,
    sources: list[TrendSource],
    slug: str,
    regions: list[str] | None = None,
    vertical: str = "Music",
    gt_data: GoogleTrendsTermData | None = None,
) -> Trend | None:
    try:
        gt_weekly_raw = gt_data.weekly_interest if gt_data else []
        gt_history = [TrajectoryPoint(week=p["week"], score=int(p["score"])) for p in gt_weekly_raw]
        subregion_interest = [
            SubRegionScore(
                region=sr["region"],
                country=sr["country"],
                score=int(sr["score"]),
                rank=sr.get("rank"),
                percent_gain=sr.get("percent_gain"),
                weeks_active=int(sr.get("weeks_active", 1)),
            )
            for sr in (gt_data.subregion_interest if gt_data else [])
        ]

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

        rising_gain = gt_data.rising_percent_gain if gt_data else None
        gt_rank = gt_data.latest_rank if gt_data else None

        blended = compute_blended_metrics(
            gt_history=gt_weekly_raw,
            social_history=raw_social,
            rising_percent_gain=rising_gain,
        )

        recommendation = blended["recommendation"]
        confidence = blended["confidence"]
        slope_4w = blended["momentum_pct"]
        slope_4w_prior = blended["prior_momentum_pct"]
        peak_value = blended["peak_value"]
        current_value = blended["current_value"]
        weeks_since_peak = blended["weeks_since_peak"]
        data_completeness = blended["data_completeness"]

        stage = derive_trajectory_stage(
            recommendation=recommendation,
            slope_4w=slope_4w,
            weeks_since_peak=weeks_since_peak,
            current_value=current_value,
            peak_value=peak_value,
            has_real_data=blended["has_real_data"],
        )

        # Ensure GOOGLE source badge is attached whenever real BQ/Alpha GT data matched
        enriched_sources = list(sources)
        if gt_data and TrendSource.GOOGLE not in enriched_sources:
            enriched_sources.insert(0, TrendSource.GOOGLE)

        # Build strictly real, auditable evidence items (zero synthetic bootstrap cards)
        evidence: list[dict] = []
        region_list = sorted(set(regions or ["GB"]))

        if gt_data and gt_history:
            gt_metric_parts: list[str] = []
            if gt_rank is not None:
                gt_metric_parts.append(f"Rank #{gt_rank}")
            if rising_gain is not None:
                gt_metric_parts.append(f"+{rising_gain:,}% Rising")
            if not gt_metric_parts:
                gt_metric_parts.append(f"Peak {max(p.score for p in gt_history)}/100")

            top_sr = ", ".join(f"{sr.region} ({sr.score})" for sr in subregion_interest[:3])
            detail = f"{len(gt_history)}w real Google Search history in {gt_data.geo}."
            if top_sr:
                detail += f" Top sub-regions: {top_sr}."
            evidence.append(
                {
                    "source": "Google Trends (BigQuery)",
                    "metric": " · ".join(gt_metric_parts),
                    "detail": detail,
                }
            )

        yt_total = sum(p.youtube for p in social_history)
        if yt_total > 0:
            evidence.append(
                {
                    "source": "YouTube Data API v3",
                    "metric": f"{yt_total} videos / 13w",
                    "detail": (
                        f"4-week velocity {slope_4w:+.1f}% "
                        f"(current {current_value} vs peak {peak_value}, {weeks_since_peak}w since peak)."
                    ),
                }
            )

        def _source_label(s: TrendSource) -> str:
            if s == TrendSource.X:
                return "Press & Search"
            return s.value.replace("_", " ").title()

        evidence.append(
            {
                "source": "Market Coverage",
                "metric": f"{len(region_list)} market{'s' if len(region_list) != 1 else ''} ({', '.join(region_list)})",
                "detail": (
                    f"Detected across {len(enriched_sources)} live signal feed"
                    f"{'s' if len(enriched_sources) != 1 else ''}: "
                    f"{', '.join(_source_label(s) for s in enriched_sources)}."
                ),
            }
        )

        # Plain-English 1-line explanation of the verdict (zero jargon)
        if not blended["has_real_data"]:
            why_signal = "Early cultural signal detected — awaiting 2+ weeks of search or video history before recommending production."
        elif recommendation.value == "BUY":
            if rising_gain and gt_rank:
                why_signal = f"Ready for 2-week drop: Google Search surged +{rising_gain:,}% (Rank #{gt_rank}) with room to grow before peak."
            elif yt_total > 0:
                why_signal = f"Ready for 2-week drop: demand grew +{round(slope_4w)}% over the last 4 weeks ({yt_total} YouTube videos tracked) with headroom before peak."
            else:
                why_signal = f"Ready for 2-week drop: search momentum accelerated +{round(slope_4w)}% over the last 4 weeks."
        elif recommendation.value == "REMOVE":
            why_signal = f"Past peak ({weeks_since_peak}w ago) and cooling ({round(slope_4w)}% over 4 weeks) — do not commit new stock."
        else:
            if rising_gain:
                why_signal = f"Monitoring closely: +{rising_gain:,}% Google Search spike detected, currently at local peak — watch for sustained follow-through."
            elif yt_total > 0:
                why_signal = f"Monitoring closely: steady interest ({yt_total} YouTube videos in 13w, {round(slope_4w):+}% 4w change) — hold before committing bulk stock."
            else:
                why_signal = "Monitoring closely: search interest is steady — add to Shortlist if aligned with upcoming seasonal drops."

        now = datetime.utcnow().isoformat()
        return Trend(
            id=slug,
            name=name,
            recommendation=recommendation,
            confidence=confidence,
            cluster=None,
            trajectory=gt_history,  # real Google Trends history (empty when unmatched — zero synthetic points)
            google_trends_history=gt_history,
            google_trends_percent_gain=rising_gain,
            google_trends_rank=gt_rank,
            subregion_interest=subregion_interest,
            data_completeness=data_completeness,
            social_history=social_history,
            top_post=None,
            slope_4w=slope_4w,
            slope_4w_prior=slope_4w_prior,
            peak_value=peak_value,
            weeks_since_peak=weeks_since_peak,
            current_value=current_value,
            related_queries_rising=gt_data.related_rising if gt_data else [],
            related_queries_top=gt_data.related_top if gt_data else [],
            sources=enriched_sources,
            source_count=len(enriched_sources),
            regions=region_list,
            safety_advisory=SafetyAdvisory(flagged=False),
            summary="",
            why_signal=why_signal,
            vertical=vertical,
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
    artists: list[tuple[str, str, list[TrendSource], list[str], str]],
    gt_matches: dict[str, GoogleTrendsTermData | None] | None = None,
) -> list[Trend]:
    matches = gt_matches or {}
    enriched: list[Trend] = []
    for name, slug, sources, regions, vertical in artists:
        trend = await enrich_trend(
            name=name,
            sources=sources,
            slug=slug,
            regions=regions,
            vertical=vertical,
            gt_data=matches.get(slug),
        )
        if trend is not None:
            enriched.append(trend)
    return enriched
