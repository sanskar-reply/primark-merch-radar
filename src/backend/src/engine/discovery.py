import asyncio
import logging
import os
from datetime import datetime

from src.cache import cache_get, cache_set, log_trend_snapshot
from src.collectors.apple_music_charts import get_charts
from src.collectors.google_trends import (
    get_trending_searches,
    get_trends_snapshot,
    lookup_trend_history,
)
from src.collectors.google_trends_provider import GoogleTrendsTermData
from src.collectors.press_rss import get_press_rss_articles
from src.collectors.youtube import get_trending_music_videos, search_youtube_for_artist
from src.engine.classifier import (
    classify_music_artists,
    generate_summaries,
)
from src.engine.clusterer import (
    apply_rule_based_clustering,
    build_all_clusters,
    cluster_unknown_trends,
)
from src.engine.enricher import enrich_all
from src.engine.keyword_oracle import (
    extract_music_keywords,
    extract_regional_keywords,
    web_search_oracle_full,
)
from src.engine.safety_filter import apply_safety_filter
from src.engine.trajectory_backfiller import populate_youtube_histories
from src.models.trend import DashboardResponse, RawSignal, Trend, TrendSource

logger = logging.getLogger(__name__)

_TRENDS_PER_REGION = int(os.getenv("TRENDS_PER_REGION", "6"))
_GLOBAL_EXTRA = int(os.getenv("GLOBAL_EXTRA_TRENDS", "6"))
# Primark Core 6 markets + EU Growth markets (all queried in 1 BigQuery pass)
CORE_REGIONS = ["GB", "ES", "IE", "FR", "DE", "US"]
ALL_SUPPORTED_REGIONS = ["GB", "ES", "IE", "FR", "DE", "US", "IT", "PL"]


def _cache_key(region: str | None) -> str:
    return f"dashboard_snapshot:{region.upper()}" if region else "dashboard_snapshot"


async def run_discovery(
    region: str | None = None,
    dry_run: bool = False,
    demographic: str = "all",
    days: int = 90,
) -> DashboardResponse:
    """
    Run the full zero-synthetic discovery pipeline:
      1. BigQuery Public Google Trends (52w history + rising % gain + sub-regions)
         + Google Trends RSS + Apple Music Charts + Press RSS + Gemini Web Oracle
      2. YouTube Trending + Targeted YouTube search
      3. Unified 4-vertical classification (Music, Sport × Culture, Film & Gaming, Aesthetics)
      4. Automatic timeline population (BigQuery 52w + cached YouTube 13w) — no manual backfill needed
      5. Dual-signal deterministic scoring, safety filter, clustering, and grounded buyer summaries
    """
    regions = [region.upper()] if region else ALL_SUPPORTED_REGIONS
    logger.info(
        "Starting discovery pipeline (regions: %s, demographic: %s, days: %d)",
        regions,
        demographic,
        days,
    )
    started_at = datetime.utcnow().isoformat()

    # ── Phase 1: Parallel live signal ingestion ──────────────────────────────
    async def _google_rss_all_regions() -> list[tuple[str, str]]:
        tasks = [get_trending_searches(geo) for geo in regions]
        results = await asyncio.gather(*tasks, return_exceptions=True)
        combined: list[tuple[str, str]] = []
        for geo, r in zip(regions, results):
            if isinstance(r, list):
                for term in r:
                    combined.append((term, geo))
        return combined

    async def _apple_charts_all_regions() -> list[dict]:
        tasks = [asyncio.to_thread(get_charts, geo) for geo in regions]
        results = await asyncio.gather(*tasks, return_exceptions=True)
        combined: list[dict] = []
        for r in results:
            if isinstance(r, list):
                combined.extend(r)
        return combined

    bq_task = get_trends_snapshot(regions, weeks_back=52)
    rss_gt_task = _google_rss_all_regions()
    charts_task = _apple_charts_all_regions()
    press_task = asyncio.to_thread(get_press_rss_articles) if any(r in ("GB", "IE", "US") for r in regions) else None

    gather_inputs: list = [bq_task, rss_gt_task, charts_task]
    if press_task:
        gather_inputs.append(press_task)

    gathered = await asyncio.gather(*gather_inputs, return_exceptions=True)
    bq_snapshot: list[GoogleTrendsTermData] = gathered[0] if isinstance(gathered[0], list) else []
    google_rss_terms: list[tuple[str, str]] = gathered[1] if isinstance(gathered[1], list) else []
    chart_signals: list[dict] = gathered[2] if isinstance(gathered[2], list) else []
    press_articles: list[dict] = gathered[3] if press_task and isinstance(gathered[3], list) else []

    # BigQuery rising/top terms lead the regional term list, followed by same-day RSS titles
    bq_terms: list[tuple[str, str]] = [(item.term, item.geo) for item in bq_snapshot]
    google_terms: list[tuple[str, str]] = bq_terms + google_rss_terms

    logger.info(
        "Phase 1 data: %d BQ Trends series, %d GT RSS terms, %d chart signals, %d press articles",
        len(bq_snapshot),
        len(google_rss_terms),
        len(chart_signals),
        len(press_articles),
    )

    # Run oracles in parallel (wired with demographic + days)
    oracle_tasks: list = [
        extract_regional_keywords(google_terms, chart_signals, demographic=demographic, days=days),
        web_search_oracle_full(regions, demographic=demographic, days=days),
    ]
    if press_articles:
        oracle_tasks.append(extract_music_keywords(press_articles, demographic=demographic, days=days))

    oracle_results = await asyncio.gather(*oracle_tasks)
    regional_keywords: list[tuple[str, str]] = oracle_results[0]
    web_oracle_full: list[dict] = oracle_results[1]
    press_keywords: list[tuple[str, str]] = oracle_results[2] if len(oracle_results) > 2 else []

    web_keywords: list[tuple[str, str]] = [(item["name"], item["geo"]) for item in web_oracle_full]

    seen: set[str] = set()
    oracle_keywords: list[tuple[str, str]] = []
    # Web Search Oracle breaking hits first so Preview candidates (e.g. Oasis) land on the board
    for name, geo in list(web_keywords) + list(regional_keywords) + list(press_keywords):
        key = name.lower()
        if key not in seen:
            seen.add(key)
            oracle_keywords.append((name, geo))

    logger.info(
        "Keyword oracle returned %d trends (bq/regional:%d web:%d press:%d)",
        len(oracle_keywords),
        len(regional_keywords),
        len(web_keywords),
        len(press_keywords),
    )

    # ── Phase 2: YouTube Data API v3 collection (zero Apify) ─────────────────
    youtube_raw: list[dict] = []
    if not dry_run:
        region_tasks = [asyncio.to_thread(get_trending_music_videos, geo) for geo in regions[:6]]
        region_results = await asyncio.gather(*region_tasks, return_exceptions=True)
        for geo, r in zip(regions[:6], region_results):
            if isinstance(r, list):
                for item in r:
                    item.setdefault("geo", geo)
                    youtube_raw.append(item)

        for name, geo in oracle_keywords[:6]:
            results = await asyncio.to_thread(search_youtube_for_artist, name, geo)
            for item in results:
                item.setdefault("geo", geo)
            youtube_raw.extend(results)

    # ── Phase 3: Build raw signal list ───────────────────────────────────────
    raw_signals: list[RawSignal] = []
    total_discovered = 0

    for name, geo in oracle_keywords:
        raw_signals.append(RawSignal(raw_text=name, source=TrendSource.X, geo=geo))
    total_discovered += len(oracle_keywords)

    for item in bq_snapshot:
        raw_signals.append(
            RawSignal(
                raw_text=item.term,
                source=TrendSource.GOOGLE,
                score=item.rising_percent_gain or (item.weekly_interest[-1]["score"] if item.weekly_interest else 0),
                geo=item.geo,
            )
        )
    total_discovered += len(bq_snapshot)

    for term, geo in google_rss_terms:
        raw_signals.append(RawSignal(raw_text=term, source=TrendSource.GOOGLE, geo=geo))
    total_discovered += len(google_rss_terms)

    for item in chart_signals:
        raw_signals.append(
            RawSignal(
                raw_text=item["artist"],
                source=TrendSource.YOUTUBE,
                score=max(0, 50 - item.get("chart_position", 50)),
                geo=item.get("geo", "GB"),
            )
        )
    total_discovered += len(chart_signals)

    for item in youtube_raw:
        raw_signals.append(
            RawSignal(
                raw_text=item["artist"],
                source=TrendSource.YOUTUBE,
                score=item.get("view_count", 0),
                geo=item.get("geo", "GB"),
            )
        )
    total_discovered += len(youtube_raw)

    logger.info("Collected %d raw signals total", len(raw_signals))

    # ── Phase 4: Unified 4-vertical classification ───────────────────────────
    max_trends = min(len(regions) * _TRENDS_PER_REGION + _GLOBAL_EXTRA, 32)
    classified = await classify_music_artists(raw_signals, max_results=max_trends, demographic=demographic)
    total_classified = len(classified)
    logger.info("Classified %d Primark merch trends across 4 verticals", total_classified)

    if not classified:
        return DashboardResponse(
            refreshed_at=started_at,
            trends=[],
            clusters=[],
            total_discovered=total_discovered,
            total_classified_music=0,
        )

    # ── Phase 5: Auto-populate real timelines (BQ 52w + YouTube 13w) ─────────
    gt_matches: dict[str, GoogleTrendsTermData | None] = {
        slug: lookup_trend_history(bq_snapshot, name, trend_regions)
        for name, slug, _, trend_regions, _ in classified
    }

    if not dry_run:
        # Prioritise trends without a BigQuery match so every card gets real history
        unmatched_first = sorted(
            [(slug, name) for name, slug, _, _, _ in classified],
            key=lambda pair: 0 if gt_matches.get(pair[0]) is None else 1,
        )
        await populate_youtube_histories(unmatched_first)

    enriched = await enrich_all(classified, gt_matches=gt_matches)
    logger.info("Enriched %d trends (real BQ GT matches: %d)", len(enriched), sum(1 for m in gt_matches.values() if m))

    # ── Phase 6: Safety Filter + Clustering (zero LLM-invented related queries)
    enriched = apply_rule_based_clustering(enriched)
    safe_enriched, ai_clusters = await asyncio.gather(
        apply_safety_filter(enriched),
        cluster_unknown_trends(enriched),
    )

    clusters = build_all_clusters(safe_enriched, ai_clusters)
    ai_cluster_map: dict[str, str] = {}
    for cluster in ai_clusters:
        for tid in cluster.trend_ids:
            ai_cluster_map[tid] = cluster.name

    enriched = [
        t.model_copy(update={"cluster": ai_cluster_map.get(t.id, t.cluster)})
        for t in safe_enriched
    ]

    # ── Phase 7: Data-grounded summaries ─────────────────────────────────────
    trends_for_summary = [
        {
            "id": t.id,
            "name": t.name,
            "vertical": t.vertical,
            "recommendation": t.recommendation.value,
            "data_completeness": t.data_completeness,
            "slope_4w": t.slope_4w,
            "google_trends_percent_gain": t.google_trends_percent_gain,
            "google_trends_rank": t.google_trends_rank,
            "top_subregions": [f"{sr.region} ({sr.score})" for sr in t.subregion_interest[:3]],
            "youtube_13w_videos": sum(p.youtube for p in t.social_history),
            "cluster": t.cluster,
            "regions": t.regions,
        }
        for t in enriched
    ]
    summaries = await generate_summaries(trends_for_summary)
    enriched = [t.model_copy(update={"summary": summaries.get(t.id, "")}) for t in enriched]

    # ── Phase 8: Merge with existing snapshot, sort & persist ────────────────
    existing = cache_get(_cache_key(region))
    if existing:
        try:
            existing_trends = {t["id"]: t for t in existing.get("trends", [])}
            new_ids = {t.id for t in enriched}

            updated_enriched: list[Trend] = []
            for t in enriched:
                if t.id in existing_trends:
                    first_seen = existing_trends[t.id].get("first_seen_at") or t.first_seen_at
                    t = t.model_copy(update={"first_seen_at": first_seen, "last_seen_at": started_at})
                updated_enriched.append(t)
            enriched = updated_enriched

            carried_over = [t for tid, t in existing_trends.items() if tid not in new_ids]
            carried_over_trends = [Trend(**t) for t in carried_over]
            enriched = enriched + carried_over_trends
        except Exception as e:
            logger.warning("Could not merge with existing snapshot: %s — proceeding with fresh set", e)

    order = {"BUY": 0, "WATCH": 1, "REMOVE": 2}
    enriched.sort(
        key=lambda t: (
            order.get(t.recommendation.value, 3),
            0 if t.data_completeness != "insufficient" else 1,
            -t.confidence,
        )
    )

    response = DashboardResponse(
        refreshed_at=started_at,
        trends=enriched,
        clusters=clusters,
        total_discovered=total_discovered,
        total_classified_music=total_classified,
    )

    cache_set(_cache_key(region), response.model_dump(), ttl_seconds=604800)
    log_trend_snapshot(started_at[:10], [t.model_dump() for t in enriched])
    logger.info(
        "Discovery complete — %d trends in snapshot (region: %s, dry_run: %s)",
        len(enriched),
        region or "ALL",
        dry_run,
    )
    return response
