"""
Fetches 13-week historical YouTube video counts for a trend using YouTube Data API v3.
All dead Apify Instagram/TikTok scraping has been removed — zero third-party scrapers.
"""

import logging
import os
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from googleapiclient.discovery import build

from src.cache import cache_get, cache_set

logger = logging.getLogger(__name__)

_TTL = 86400  # 24 hours — protects YouTube 10,000 units/day free quota


def _week_label(dt: datetime) -> str:
    """Sunday week start as YYYY-MM-DD (matches BigQuery Google Trends weekly buckets)."""
    days_since_sunday = (dt.weekday() + 1) % 7
    sunday = dt - timedelta(days=days_since_sunday)
    return sunday.strftime("%Y-%m-%d")


def _all_week_labels(cutoff_weeks: int) -> list[str]:
    """Return all Sunday week-start labels from N weeks ago to now, oldest first."""
    now = datetime.now(tz=timezone.utc)
    return [_week_label(now - timedelta(weeks=cutoff_weeks - 1 - i)) for i in range(cutoff_weeks)]


def is_youtube_history_cached(trend_name: str) -> bool:
    cached = cache_get(f"v2_yt:{trend_name.lower()}")
    return isinstance(cached, dict) and sum(cached.values()) > 0


def fetch_youtube_history(trend_name: str, cutoff_weeks: int = 13) -> dict[str, int]:
    """
    Search YouTube for videos mentioning the trend name across the last N weeks.
    Splits into 4-week windows and queries each separately (50 results/window) so
    results are distributed across the full period rather than clustering in the
    most recent week. Each window costs 100 quota units; 4 windows = 400 units.
    Cached 24h on success; failed/quota-exceeded responses are NEVER negative-cached.
    Returns {week_label: video_count}.
    """
    cache_key = f"v2_yt:{trend_name.lower()}"
    cached = cache_get(cache_key)
    if isinstance(cached, dict) and sum(cached.values()) > 0:
        return cached

    api_key = os.getenv("YOUTUBE_API_KEY")
    if not api_key:
        return {}

    now = datetime.now(tz=timezone.utc)
    counts: dict[str, int] = defaultdict(int)
    failed_windows = 0

    try:
        youtube = build("youtube", "v3", developerKey=api_key)

        window_weeks = 4
        num_windows = (cutoff_weeks + window_weeks - 1) // window_weeks
        for i in range(num_windows):
            window_end = now - timedelta(weeks=i * window_weeks)
            window_start = now - timedelta(weeks=(i + 1) * window_weeks)
            after = window_start.strftime("%Y-%m-%dT00:00:00Z")
            before = window_end.strftime("%Y-%m-%dT23:59:59Z")

            try:
                resp = (
                    youtube.search()
                    .list(
                        part="snippet",
                        q=trend_name,
                        type="video",
                        publishedAfter=after,
                        publishedBefore=before,
                        order="relevance",
                        maxResults=50,
                    )
                    .execute()
                )
                for item in resp.get("items", []):
                    published_at = item.get("snippet", {}).get("publishedAt", "")
                    if published_at:
                        try:
                            dt = datetime.fromisoformat(published_at.replace("Z", "+00:00"))
                            counts[_week_label(dt)] += 1
                        except ValueError:
                            pass
            except Exception as e:
                failed_windows += 1
                logger.warning("YouTube window %d failed for %s: %s", i, trend_name, e)
                err_lower = str(e).lower()
                if "quotaexceeded" in err_lower or "quota exceeded" in err_lower or "ratelimitexceeded" in err_lower:
                    break

        result = dict(counts)
        total = sum(result.values())
        if total > 0:
            cache_set(cache_key, result, ttl_seconds=_TTL)
        elif failed_windows > 0:
            logger.info(
                "Skipping cache for %s — %d YouTube window(s) failed (avoiding 24h negative cache)",
                trend_name,
                failed_windows,
            )
        logger.info(
            "YouTube history: %d videos across %d windows (%d failed) for %s",
            total,
            num_windows,
            failed_windows,
            trend_name,
        )
        return result
    except Exception as e:
        logger.warning("YouTube history failed for %s: %s", trend_name, e)
        return {}


def build_social_history(
    yt: dict[str, int],
    cutoff_weeks: int = 13,
) -> list[dict]:
    """
    Build a gap-free 13-week timeline from real YouTube video counts.
    Returns list of dicts matching SocialWeekPoint fields.
    """
    weeks = _all_week_labels(cutoff_weeks)
    return [
        {
            "week": w,
            "instagram": 0,
            "instagram_likes": 0,
            "instagram_comments": 0,
            "tiktok": 0,
            "tiktok_views": 0,
            "tiktok_likes": 0,
            "tiktok_comments": 0,
            "youtube": yt.get(w, 0),
        }
        for w in weeks
    ]
