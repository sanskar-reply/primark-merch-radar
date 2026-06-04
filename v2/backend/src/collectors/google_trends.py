import asyncio
import logging
import xml.etree.ElementTree as ET

import backoff
import httpx
import pandas as pd
from pytrends.exceptions import ResponseError
from pytrends.request import TrendReq

from src.cache import cache_get, cache_set

logger = logging.getLogger(__name__)

BENCHMARKS = ["Wednesday", "Barbie film", "Stranger Things"]
_MUSIC_CATEGORY = 35
_RSS_URL = "https://trends.google.com/trending/rss?geo={geo}"

_pt: TrendReq | None = None


def _get_client() -> TrendReq:
    global _pt
    if _pt is None:
        _pt = TrendReq(hl="en-GB", tz=0, timeout=(10, 45), retries=0, backoff_factor=0)
    return _pt


# ── Trending searches (RSS — official, no rate limits) ───────────────────────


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
    cache_key = f"trending_searches:{geo}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached
    try:
        result = await asyncio.to_thread(_trending_searches_rss, geo)
    except Exception as e:
        logger.warning("Google Trends RSS failed for %s: %s", geo, e)
        result = []
    cache_set(cache_key, result, ttl_seconds=3600)
    return result


# ── Interest over time — snapshot-accumulation approach ──────────────────────
# pytrends is unreliable so we build trajectory from cached weekly snapshots.
# Each enrichment call records the current signal score. After a few refreshes
# a real history accumulates. On first run we synthesise from source strength.


def _snapshot_key(slug: str) -> str:
    return f"trajectory_snapshots:{slug}"


def record_snapshot(slug: str, score: int) -> None:
    """Append a weekly score to the snapshot history for this trend."""
    from datetime import datetime

    key = _snapshot_key(slug)
    history: list[dict] = cache_get(key) or []
    week = datetime.utcnow().strftime("%Y-%m-%d")
    # Avoid duplicate entries for the same week
    if not history or history[-1]["week"] != week:
        history.append({"week": week, "score": score})
    history = history[-13:]  # keep 13 weeks max
    cache_set(key, history, ttl_seconds=90 * 86400)


def get_trajectory_from_snapshots(slug: str) -> list[dict]:
    key = _snapshot_key(slug)
    return cache_get(key) or []


async def get_interest_over_time(slug: str, geo: str = "GB") -> list[dict]:
    """Return weekly trajectory from accumulated snapshots."""
    return get_trajectory_from_snapshots(slug)


# ── Related queries (pytrends, best available free source) ───────────────────


@backoff.on_exception(
    backoff.expo,
    (ResponseError, Exception),
    max_tries=2,
    jitter=backoff.full_jitter,
    base=10,
)
def _related_queries_sync(artist: str) -> dict[str, list[str]]:
    pt = _get_client()
    pt.build_payload([artist], cat=_MUSIC_CATEGORY, timeframe="today 3-m", geo="GB")
    related = pt.related_queries()
    if not related or artist not in related:
        return {"rising": [], "top": []}

    def _extract(df: pd.DataFrame | None) -> list[str]:
        if df is None or df.empty:
            return []
        return df["query"].tolist()[:10]

    return {
        "rising": _extract(related[artist].get("rising")),
        "top": _extract(related[artist].get("top")),
    }


async def get_related_queries(artist: str) -> dict[str, list[str]]:
    cache_key = f"related:{artist.lower()}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached
    try:
        await asyncio.sleep(8)
        result = await asyncio.to_thread(_related_queries_sync, artist)
    except Exception as e:
        logger.warning("Related queries failed for %s: %s", artist, e)
        result = {"rising": [], "top": []}
    cache_set(cache_key, result, ttl_seconds=14400)
    return result


# ── Benchmark comparison (pytrends) ──────────────────────────────────────────


@backoff.on_exception(
    backoff.expo,
    (ResponseError, Exception),
    max_tries=2,
    jitter=backoff.full_jitter,
    base=10,
)
def _benchmark_comparison_sync(artist: str) -> dict[str, list[dict]]:
    pt = _get_client()
    terms = [artist] + BENCHMARKS[:3]
    pt.build_payload(terms, cat=_MUSIC_CATEGORY, timeframe="today 3-m", geo="GB")
    df = pt.interest_over_time()
    if df.empty:
        return {}
    result: dict[str, list[dict]] = {}
    for col in df.columns:
        if col == "isPartial":
            continue
        col_rows: list[dict] = []
        for idx, row in df.iterrows():
            col_rows.append({"week": str(idx), "score": int(row[col])})  # type: ignore[arg-type]
        result[col] = col_rows
    return result


async def get_benchmark_comparison(artist: str) -> dict[str, list[dict]]:
    cache_key = f"benchmark:{artist.lower()}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached
    try:
        await asyncio.sleep(8)
        result = await asyncio.to_thread(_benchmark_comparison_sync, artist)
    except Exception as e:
        logger.warning("Benchmark comparison failed for %s: %s", artist, e)
        result = {}
    if result:
        cache_set(cache_key, result, ttl_seconds=21600)
    return result
