"""
Automatic 13-week YouTube trajectory loader (replaces manual Apify backfill).
Runs automatically inside discovery (with 24h caching and a safe per-refresh
uncached cap to stay within YouTube Data API v3's 10,000 units/day free tier)
and on first open if a trend is not yet cached.
"""

import asyncio
import logging

from src.cache import cache_get, cache_get_many, cache_set
from src.collectors.social_history import (
    build_social_history,
    fetch_youtube_history,
    is_youtube_history_cached,
)

logger = logging.getLogger(__name__)

_TTL = 86400  # 24 hours
_MAX_UNCACHED_PER_REFRESH = 15  # 15 * 400 units = 6,000 units max per cold refresh


def _history_key(slug: str) -> str:
    return f"v3_social_history:{slug}"


def get_social_history(slug: str) -> list[dict] | None:
    cached = cache_get(_history_key(slug))
    if isinstance(cached, list) and any(p.get("youtube", 0) > 0 for p in cached):
        return cached
    return None


def get_social_histories_batch(slugs: list[str]) -> dict[str, list[dict]]:
    """Batch-fetch cached 13-week YouTube histories for many trends in one SQLite query."""
    if not slugs:
        return {}
    key_to_slug = {_history_key(s): s for s in slugs}
    cached_map = cache_get_many(list(key_to_slug.keys()))
    result: dict[str, list[dict]] = {}
    for key, val in cached_map.items():
        if isinstance(val, list) and any(p.get("youtube", 0) > 0 for p in val):
            result[key_to_slug[key]] = val
    return result


async def backfill_trajectory(slug: str, name: str, force: bool = False) -> list[dict]:
    """Fetch and cache 13-week YouTube history for a single trend (never caches all-zero failures)."""
    if not force:
        cached = get_social_history(slug)
        if cached is not None:
            return cached

    try:
        yt_weekly = await asyncio.to_thread(fetch_youtube_history, name)
        if not yt_weekly or sum(yt_weekly.values()) == 0:
            logger.info("YouTube 13w history empty/unavailable for %s — not caching zeros", name)
            return []
        history = build_social_history(yt_weekly)
        total = sum(p["youtube"] for p in history)
        cache_set(_history_key(slug), history, ttl_seconds=_TTL)
        logger.info(
            "YouTube 13w history loaded for %s: %d weeks, %d videos",
            name,
            len(history),
            total,
        )
        return history
    except Exception as e:
        logger.warning("YouTube history load failed for %s: %s", name, e)
        return []


async def populate_youtube_histories(
    trends: list[tuple[str, str]],
    max_uncached: int = _MAX_UNCACHED_PER_REFRESH,
) -> None:
    """
    Auto-populate 13-week YouTube histories during Refresh with bounded concurrency.
    Already-cached trends cost 0 quota; uncached trends are capped at `max_uncached`
    per refresh to protect the 10,000 units/day YouTube quota.
    """
    uncached_count = 0
    to_fetch: list[tuple[str, str]] = []

    for slug, name in trends:
        if get_social_history(slug) is not None:
            continue
        if is_youtube_history_cached(name):
            to_fetch.append((slug, name))
        elif uncached_count < max_uncached:
            to_fetch.append((slug, name))
            uncached_count += 1

    if not to_fetch:
        return

    sem = asyncio.Semaphore(4)

    async def _run(slug: str, name: str) -> None:
        async with sem:
            await backfill_trajectory(slug, name)

    logger.info(
        "Auto-populating YouTube 13w history for %d trends (%d uncached)",
        len(to_fetch),
        uncached_count,
    )
    await asyncio.gather(*[_run(slug, name) for slug, name in to_fetch])


async def backfill_all(trends: list[tuple[str, str]]) -> None:
    """Compatibility helper for admin/manual full refresh."""
    await populate_youtube_histories(trends, max_uncached=len(trends))
