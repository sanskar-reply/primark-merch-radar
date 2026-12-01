"""
Background job that enriches trend trajectories with real social history.
Runs after main discovery. Fetches per-source weekly post counts (Instagram,
YouTube) and stores them under a dedicated cache key. The enricher attaches
this as `social_history` on the Trend on the next dashboard read.
"""

import asyncio
import logging

from src.cache import cache_get, cache_set
from src.collectors.social_history import (
    build_social_history,
    fetch_instagram_history,
    fetch_tiktok_history,
    fetch_youtube_history,
)

logger = logging.getLogger(__name__)

_TTL = 86400  # 24 hours — guard against repeated Apify runs


def _history_key(slug: str) -> str:
    return f"v3_social_history:{slug}"


def _top_post_key(slug: str) -> str:
    return f"top_post:{slug}"


def get_social_history(slug: str) -> list[dict] | None:
    return cache_get(_history_key(slug))


def get_top_post(slug: str) -> dict | None:
    return cache_get(_top_post_key(slug))


async def backfill_trajectory(slug: str, name: str) -> None:
    """Fetch and cache social history + top post for a single trend."""
    if cache_get(_history_key(slug)) is not None:
        return  # fresh within 24h — skip

    if cache_get("apify_quota_exhausted"):
        logger.warning("Apify quota exhausted — skipping live Apify fetch for %s", name)
        return

    try:
        ig_result, yt_weekly, tt_weekly = await asyncio.gather(
            asyncio.to_thread(fetch_instagram_history, name),
            asyncio.to_thread(fetch_youtube_history, name),
            asyncio.to_thread(fetch_tiktok_history, name),
        )
        ig_weekly, top_post = ig_result

        history = build_social_history(ig_weekly, yt_weekly, tt_weekly)
        total = sum(p["instagram"] + p["youtube"] + p["tiktok"] for p in history)

        cache_set(_history_key(slug), history, ttl_seconds=_TTL)
        logger.info(
            "Social history backfilled for %s: %d weeks, %d total posts",
            name,
            len(history),
            total,
        )

        if top_post:
            cache_set(_top_post_key(slug), top_post, ttl_seconds=_TTL)

    except Exception as e:
        logger.warning("Social history backfill failed for %s: %s", name, e)


async def backfill_all(trends: list[tuple[str, str]]) -> None:
    """Backfill social history for (slug, name) tuples sequentially."""
    logger.info("Starting social history backfill for %d trends", len(trends))
    for slug, name in trends:
        await backfill_trajectory(slug, name)
        await asyncio.sleep(2)
    logger.info("Social history backfill complete")
