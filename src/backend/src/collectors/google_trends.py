"""
Google Trends collector — official RSS feed for same-day breaking titles,
plus delegation to BigQueryGoogleTrendsProvider (and Alpha-ready adapter)
for real historical weekly interest, rising % gain, and sub-region scores.

Zero pytrends scraping and zero synthetic snapshot accumulation.
"""

import asyncio
import logging
import xml.etree.ElementTree as ET

import httpx

from src.cache import cache_get, cache_set
from src.collectors.google_trends_provider import (
    GoogleTrendsTermData,
    fetch_google_trends_snapshot,
    match_google_trends,
    provider_status,
)

logger = logging.getLogger(__name__)

_RSS_URL = "https://trends.google.com/trending/rss?geo={geo}"


def _trending_searches_rss(geo: str) -> list[str]:
    url = _RSS_URL.format(geo=geo)
    resp = httpx.get(url, timeout=15, follow_redirects=True)
    resp.raise_for_status()
    root = ET.fromstring(resp.text)
    titles: list[str] = []
    for item in root.iter("item"):
        title = item.findtext("title")
        if title:
            titles.append(title.strip())
    return titles[:30]


async def get_trending_searches(geo: str = "GB") -> list[str]:
    """Fetch same-day breaking search titles from official Google Trends RSS."""
    cache_key = f"trending_searches:{geo.upper()}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached
    try:
        result = await asyncio.to_thread(_trending_searches_rss, geo.upper())
    except Exception as e:
        logger.warning("Google Trends RSS failed for %s: %s", geo, e)
        result = []
    cache_set(cache_key, result, ttl_seconds=3600)
    return result


async def get_trends_snapshot(regions: list[str], weeks_back: int = 52) -> list[GoogleTrendsTermData]:
    """Fetch real multi-week Google Trends data from BigQuery (or Alpha when enabled)."""
    return await asyncio.to_thread(fetch_google_trends_snapshot, regions, weeks_back)


def lookup_trend_history(
    snapshot: list[GoogleTrendsTermData],
    name: str,
    regions: list[str] | None = None,
) -> GoogleTrendsTermData | None:
    """Match a trend against a fetched BigQuery/Alpha Google Trends snapshot."""
    return match_google_trends(snapshot, name, regions)


def get_google_trends_status() -> dict[str, bool]:
    return provider_status()
