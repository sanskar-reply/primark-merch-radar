import asyncio
import logging
import os
from datetime import datetime

from src.cache import cache_get, cache_set
from src.collectors.apple_music_charts import get_charts
from src.collectors.google_trends import get_trending_searches
from src.collectors.instagram_apify import get_trending_instagram_music
from src.collectors.tiktok_apify import get_trending_tiktok_music, search_tiktok_for_artist
from src.collectors.x_apify import get_trending_x_posts
from src.collectors.youtube import get_trending_music_videos, search_youtube_for_artist
from src.engine.classifier import (
    classify_music_artists,
    generate_related_queries_batch,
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
from src.models.trend import DashboardResponse, RawSignal, Trend, TrendSource

logger = logging.getLogger(__name__)

_TRENDS_PER_REGION = int(os.getenv("TRENDS_PER_REGION", "8"))
_GLOBAL_EXTRA = int(os.getenv("GLOBAL_EXTRA_TRENDS", "8"))  # extra cross-market trends for "All" view
_ALL_REGIONS = ["GB", "ES", "FR", "PL"]


def _cache_key(region: str | None) -> str:
    return f"dashboard_snapshot:{region.upper()}" if region else "dashboard_snapshot"


async def run_discovery(region: str | None = None, dry_run: bool = False) -> DashboardResponse:
    """
    Run the full discovery pipeline.

    dry_run=True skips Phase 2 (YouTube / Apify / Instagram) and goes straight
    from oracle keywords into the classifier. Use this to validate oracle quality
    and classifier changes without spending any Apify or YouTube quota.
    """
    regions = [region.upper()] if region else _ALL_REGIONS
    logger.info("Starting discovery pipeline (regions: %s)", regions)
    started_at = datetime.utcnow().isoformat()

    # ── Phase 1: Oracle — English RSS + regional Google Trends ───────────────
    # Two oracle sources run in parallel:
    # (a) English music journalism RSS → GB-tagged keywords
    # (b) Local-language Google Trends terms per region → per-region keywords
    # Both produce (name, geo) tuples that drive targeted platform searches.

    logger.info("Phase 1: keyword oracle (RSS + regional Google Trends + Apple Music charts)")

    async def _google_all_regions() -> list[tuple[str, str]]:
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

    # RSS oracle only relevant when GB is in scope — it's English music press
    rss_task = asyncio.to_thread(get_trending_x_posts) if "GB" in regions else None
    google_task = _google_all_regions()
    charts_task = _apple_charts_all_regions()

    gather_inputs = [google_task, charts_task]
    if rss_task:
        gather_inputs.append(rss_task)

    gathered = await asyncio.gather(*gather_inputs, return_exceptions=True)
    google_terms = gathered[0] if isinstance(gathered[0], list) else []
    chart_signals = gathered[1] if isinstance(gathered[1], list) else []
    x_posts = gathered[2] if rss_task and isinstance(gathered[2], list) else []

    logger.info(
        "Phase 1 data: %d google terms, %d chart signals, %d rss posts",
        len(google_terms),
        len(chart_signals),
        len(x_posts),
    )

    # Run oracles in parallel:
    # (a) regional keyword oracle (Google Trends + Apple Charts)
    # (b) web search oracle (Gemini + live Google Search grounding)
    # (c) RSS/X oracle if GB is in scope
    oracle_tasks: list = [
        extract_regional_keywords(google_terms, chart_signals),
        web_search_oracle_full(regions),
    ]
    if x_posts:
        oracle_tasks.append(extract_music_keywords(x_posts))

    oracle_results = await asyncio.gather(*oracle_tasks)
    regional_keywords: list[tuple[str, str]] = oracle_results[0]
    # web oracle returns full structured items — extract keywords, momentum hints, and hashtags
    web_oracle_full: list[dict] = oracle_results[1]
    rss_keywords: list[tuple[str, str]] = oracle_results[2] if len(oracle_results) > 2 else []

    web_keywords: list[tuple[str, str]] = [(item["name"], item["geo"]) for item in web_oracle_full]
    # momentum_hints: name_lower -> "breaking" | "rising" | "peaked"
    momentum_hints: dict[str, str] = {item["name"].lower(): item["momentum"] for item in web_oracle_full}
    # Flatten all oracle hashtags for broad Apify discovery searches (strips leading #)
    all_oracle_hashtags: list[str] = list(
        {tag.lstrip("#") for item in web_oracle_full for tag in (item.get("hashtags") or [])}
    )[:20]

    # Combine — web oracle first (most current), regional second, RSS third
    seen: set[str] = set()
    oracle_keywords: list[tuple[str, str]] = []
    for name, geo in list(web_keywords) + list(regional_keywords) + list(rss_keywords):
        key = name.lower()
        if key not in seen:
            seen.add(key)
            oracle_keywords.append((name, geo))

    logger.info(
        "Keyword oracle returned %d trends (web:%d regional:%d rss:%d): %s",
        len(oracle_keywords),
        len(web_keywords),
        len(regional_keywords),
        len(rss_keywords),
        [n for n, _ in oracle_keywords[:8]],
    )

    # ── Phase 2: Broad collection (parallel) ─────────────────────────────────
    # YouTube and TikTok run BOTH category-trending AND oracle-targeted searches.
    # Targeted searches use the keyword's geo so results are region-relevant.

    logger.info("Phase 2: collecting from all platforms")

    async def _youtube_combined() -> list[dict]:
        region_tasks = [asyncio.to_thread(get_trending_music_videos, geo) for geo in regions]
        region_results = await asyncio.gather(*region_tasks, return_exceptions=True)
        trending: list[dict] = []
        for geo, r in zip(regions, region_results):
            if isinstance(r, list):
                for item in r:
                    item.setdefault("geo", geo)
                    trending.append(item)

        # Targeted searches using oracle keywords with their region
        targeted: list[dict] = []
        for name, geo in oracle_keywords[:6]:
            results = await asyncio.to_thread(search_youtube_for_artist, name, geo)
            for item in results:
                item.setdefault("geo", geo)
            targeted.extend(results)
        return trending + targeted

    async def _tiktok_combined() -> list[dict]:
        trending = await asyncio.to_thread(get_trending_tiktok_music, "GB")
        targeted: list[dict] = []
        for name, geo in oracle_keywords[:6]:
            results = await asyncio.to_thread(search_tiktok_for_artist, name)
            for item in results:
                item.setdefault("geo", geo)
            targeted.extend(results)
        return trending + targeted

    youtube_raw: list[dict] = []
    tiktok_raw: list[dict] = []
    instagram_raw: list[dict] = []

    if dry_run:
        logger.info("Phase 2: DRY RUN — skipping YouTube / Apify / Instagram")
    else:
        youtube_task = _youtube_combined()
        tiktok_task = _tiktok_combined()
        instagram_task = asyncio.to_thread(get_trending_instagram_music, all_oracle_hashtags or None)

        _gathered = await asyncio.gather(youtube_task, tiktok_task, instagram_task, return_exceptions=True)
        if isinstance(_gathered[0], list):
            youtube_raw = _gathered[0]
        if isinstance(_gathered[1], list):
            tiktok_raw = _gathered[1]
        if isinstance(_gathered[2], list):
            instagram_raw = _gathered[2]

    # ── Phase 3: Build raw signal list ───────────────────────────────────────
    raw_signals: list[RawSignal] = []
    total_discovered = 0

    # Oracle keywords as high-confidence signals, geo-tagged
    for name, geo in oracle_keywords:
        raw_signals.append(RawSignal(raw_text=name, source=TrendSource.X, geo=geo))
    total_discovered += len(oracle_keywords)

    # Google terms — inject as signals so region coverage flows into confidence scoring
    for term, geo in google_terms:
        raw_signals.append(RawSignal(raw_text=term, source=TrendSource.GOOGLE, geo=geo))
    total_discovered += len(google_terms)

    # Apple Music chart artists — high-confidence signal, score by inverse chart position
    for item in chart_signals:
        raw_signals.append(
            RawSignal(
                raw_text=item["artist"],
                source=TrendSource.YOUTUBE,  # reuse YOUTUBE weight; no dedicated chart source
                score=max(0, 50 - item.get("chart_position", 50)),
                geo=item.get("geo", "GB"),
            )
        )
    total_discovered += len(chart_signals)

    total_discovered += len(youtube_raw)
    for item in youtube_raw:
        raw_signals.append(
            RawSignal(
                raw_text=item["artist"],
                source=TrendSource.YOUTUBE,
                score=item.get("view_count", 0),
                geo=item.get("geo", "GB"),
            )
        )

    total_discovered += len(tiktok_raw)
    for item in tiktok_raw:
        raw_signals.append(
            RawSignal(
                raw_text=item["artist"],
                source=TrendSource.TIKTOK,
                score=item.get("play_count", 0),
                geo=item.get("geo", "GB"),
            )
        )

    total_discovered += len(instagram_raw)
    for item in instagram_raw:
            raw_signals.append(
                RawSignal(
                    raw_text=item["artist"],
                    source=TrendSource.INSTAGRAM,
                    score=item.get("likes_count", 0),
                )
            )

    logger.info("Collected %d raw signals total", len(raw_signals))

    # ── Phase 4: Classify — deduplicate + confirm music/culture trends ────────
    # Allow enough candidates so each region can have _TRENDS_PER_REGION,
    # plus a buffer of _GLOBAL_EXTRA for cross-market trends in the "All" view.
    max_trends = len(regions) * _TRENDS_PER_REGION + _GLOBAL_EXTRA
    classified = await classify_music_artists(raw_signals, max_results=max_trends)
    total_classified = len(classified)
    logger.info("Classified %d music/culture trends", total_classified)

    if not classified:
        logger.warning("No trends classified — returning empty dashboard")
        return DashboardResponse(
            refreshed_at=started_at,
            trends=[],
            clusters=[],
            total_discovered=total_discovered,
            total_classified_music=0,
        )

    # ── Phase 5: Enrich ───────────────────────────────────────────────────────
    # Pass momentum hints so the enricher can bootstrap BUY/REMOVE when there's
    # only 1 trajectory snapshot and slope would otherwise always be 0.
    enriched = await enrich_all(classified, momentum_hints=momentum_hints)
    logger.info("Enriched %d trends", len(enriched))

    # ── Phase 5b: Related queries (LLM batch) ────────────────────────────────
    trend_names = [t.name for t in enriched]
    related_map = await generate_related_queries_batch(trend_names)
    enriched = [
        t.model_copy(
            update={
                "related_queries_rising": related_map.get(t.name.lower(), {}).get("rising", []),
                "related_queries_top": related_map.get(t.name.lower(), {}).get("top", []),
            }
        )
        for t in enriched
    ]

    # ── Phase 6: Safety filter ───────────────────────────────────────────────
    enriched = await apply_safety_filter(enriched)

    # ── Phase 7: Batch summaries ─────────────────────────────────────────────
    trends_for_summary = [
        {
            "id": t.id,
            "name": t.name,
            "recommendation": t.recommendation.value,
            "slope_4w": t.slope_4w,
            "related_queries_rising": t.related_queries_rising,
            "cluster": t.cluster,
            "regions": t.regions,
        }
        for t in enriched
    ]
    summaries = await generate_summaries(trends_for_summary)
    enriched = [t.model_copy(update={"summary": summaries.get(t.id, "")}) for t in enriched]

    # ── Phase 8: Clustering ───────────────────────────────────────────────────
    enriched = apply_rule_based_clustering(enriched)
    ai_clusters = await cluster_unknown_trends(enriched)
    clusters = build_all_clusters(enriched, ai_clusters)

    ai_cluster_map: dict[str, str] = {}
    for cluster in ai_clusters:
        for tid in cluster.trend_ids:
            ai_cluster_map[tid] = cluster.name
    enriched = [t.model_copy(update={"cluster": ai_cluster_map.get(t.id, t.cluster)}) for t in enriched]

    # ── Phase 9: Merge with existing snapshot, sort + persist ────────────────
    existing = cache_get(_cache_key(region))
    if existing:
        try:
            existing_trends = {t["id"]: t for t in existing.get("trends", [])}
            new_ids = {t.id for t in enriched}

            # For re-discovered trends: preserve first_seen_at, bump last_seen_at to now
            updated_enriched: list[Trend] = []
            for t in enriched:
                if t.id in existing_trends:
                    first_seen = existing_trends[t.id].get("first_seen_at") or t.first_seen_at
                    t = t.model_copy(update={"first_seen_at": first_seen, "last_seen_at": started_at})
                updated_enriched.append(t)
            enriched = updated_enriched

            # Carry over trends not re-discovered this run
            carried_over = [t for tid, t in existing_trends.items() if tid not in new_ids]
            carried_over_trends = [Trend(**t) for t in carried_over]
            logger.info(
                "Merge: %d new/updated + %d carried over from previous snapshot (region: %s)",
                len(enriched),
                len(carried_over),
                region or "ALL",
            )
            enriched = enriched + carried_over_trends
        except Exception as e:
            logger.warning("Could not merge with existing snapshot: %s — proceeding with fresh set", e)

    order = {"BUY": 0, "WATCH": 1, "REMOVE": 2}
    enriched.sort(key=lambda t: (order.get(t.recommendation.value, 3), -t.confidence))

    response = DashboardResponse(
        refreshed_at=started_at,
        trends=enriched,
        clusters=clusters,
        total_discovered=total_discovered,
        total_classified_music=total_classified,
    )

    cache_set(_cache_key(region), response.model_dump(), ttl_seconds=604800)
    logger.info(
        "Discovery complete — %d trends in snapshot (region: %s, dry_run: %s)",
        len(enriched),
        region or "ALL",
        dry_run,
    )

    return response
