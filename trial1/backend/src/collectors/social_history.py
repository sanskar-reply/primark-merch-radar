"""
Fetches weekly historical post/video counts for a trend across Instagram, TikTok,
and YouTube, broken down by source so the chart can show a stacked view.

Cache keys use the prefix v2_ — this busts entries from the old broken format
that returned 0 counts for all weeks.
"""

import logging
import os
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone

import httpx
from googleapiclient.discovery import build

from src.cache import cache_get, cache_set

logger = logging.getLogger(__name__)

_APIFY_BASE = "https://api.apify.com/v2"
_INSTAGRAM_ACTOR = "apify~instagram-scraper"
_POLL_INTERVAL = 5
_MAX_WAIT = 90
_TTL = 86400  # 24 hours


def _week_label(dt: datetime) -> str:
    """ISO week start (Monday) as YYYY-MM-DD."""
    monday = dt - timedelta(days=dt.weekday())
    return monday.strftime("%Y-%m-%d")


def _all_week_labels(cutoff_weeks: int) -> list[str]:
    """Return all week-start labels from N weeks ago to now, oldest first."""
    now = datetime.now(tz=timezone.utc)
    return [_week_label(now - timedelta(weeks=cutoff_weeks - 1 - i)) for i in range(cutoff_weeks)]


def _bucket_timestamps(timestamps: list[str], cutoff_weeks: int) -> dict[str, int]:
    now = datetime.now(tz=timezone.utc)
    cutoff = now - timedelta(weeks=cutoff_weeks)
    counts: dict[str, int] = defaultdict(int)
    for ts in timestamps:
        if not ts:
            continue
        try:
            dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        except ValueError:
            continue
        if dt >= cutoff:
            counts[_week_label(dt)] += 1
    return counts


def _run_apify_actor(token: str, actor_id: str, payload: dict) -> list[dict]:
    with httpx.Client(timeout=30) as client:
        run_resp = client.post(
            f"{_APIFY_BASE}/acts/{actor_id}/runs",
            params={"token": token},
            json=payload,
        )
        run_resp.raise_for_status()
        run_id = run_resp.json()["data"]["id"]

        deadline = time.time() + _MAX_WAIT
        status_resp = None
        while time.time() < deadline:
            time.sleep(_POLL_INTERVAL)
            status_resp = client.get(
                f"{_APIFY_BASE}/actor-runs/{run_id}",
                params={"token": token},
            )
            status_resp.raise_for_status()
            status = status_resp.json()["data"]["status"]
            if status == "SUCCEEDED":
                break
            if status in ("FAILED", "ABORTED", "TIMED-OUT"):
                logger.warning("Apify actor %s run %s: %s", actor_id, run_id, status)
                return []

        if not status_resp:
            return []

        dataset_id = status_resp.json()["data"]["defaultDatasetId"]
        items_resp = client.get(
            f"{_APIFY_BASE}/datasets/{dataset_id}/items",
            params={"token": token, "format": "json"},
        )
        items_resp.raise_for_status()
        return items_resp.json()


def _pick_top_post(items: list[dict]) -> dict | None:
    valid = [i for i in items if i.get("url") and not i.get("error")]
    if not valid:
        return None
    top = max(valid, key=lambda i: i.get("likesCount", 0))
    images = top.get("images") or []
    return {
        "url": top.get("url", ""),
        "image_url": images[0] if images else top.get("displayUrl"),
        "caption": (top.get("caption") or "")[:200],
        "likes_count": top.get("likesCount", 0),
        "source": "instagram",
    }


def fetch_instagram_history(trend_name: str, cutoff_weeks: int = 13) -> tuple[dict[str, int], dict | None]:
    """Returns (weekly_counts, top_post_or_None)."""
    cache_key = f"v2_ig:{trend_name.lower()}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    token = os.getenv("APIFY_API_TOKEN")
    if not token:
        return {}, None

    hashtag = trend_name.lower().replace(" ", "").replace("'", "").replace("-", "")
    tag_url = f"https://www.instagram.com/explore/tags/{hashtag}/"

    try:
        items = _run_apify_actor(
            token,
            _INSTAGRAM_ACTOR,
            {
                "directUrls": [tag_url],
                "resultsType": "posts",
                "resultsLimit": 150,
            },
        )
        timestamps = [item.get("timestamp", "") for item in items]
        weekly = _bucket_timestamps(timestamps, cutoff_weeks)
        top_post = _pick_top_post(items)
        result: tuple[dict[str, int], dict | None] = (weekly, top_post)
        cache_set(cache_key, result, ttl_seconds=_TTL)
        logger.info("Instagram history: %d posts for %s", sum(weekly.values()), trend_name)
        return result
    except Exception as e:
        logger.warning("Instagram history failed for %s: %s", trend_name, e)
        return {}, None


def fetch_youtube_history(trend_name: str, cutoff_weeks: int = 13) -> dict[str, int]:
    """
    Search YouTube for videos mentioning the trend name published in the last N weeks.
    Uses search.list (100 units, 50 results) — cached 24h to protect quota.
    Returns {week_label: video_count}.
    """
    cache_key = f"v2_yt:{trend_name.lower()}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    api_key = os.getenv("YOUTUBE_API_KEY")
    if not api_key:
        return {}

    now = datetime.now(tz=timezone.utc)
    published_after = (now - timedelta(weeks=cutoff_weeks)).strftime("%Y-%m-%dT00:00:00Z")

    try:
        youtube = build("youtube", "v3", developerKey=api_key)
        resp = (
            youtube.search()
            .list(
                part="snippet",
                q=trend_name,
                type="video",
                publishedAfter=published_after,
                order="date",
                maxResults=50,
            )
            .execute()
        )

        counts: dict[str, int] = defaultdict(int)
        for item in resp.get("items", []):
            published_at = item.get("snippet", {}).get("publishedAt", "")
            if published_at:
                try:
                    dt = datetime.fromisoformat(published_at.replace("Z", "+00:00"))
                    counts[_week_label(dt)] += 1
                except ValueError:
                    pass

        result = dict(counts)
        cache_set(cache_key, result, ttl_seconds=_TTL)
        logger.info("YouTube history: %d videos for %s", sum(result.values()), trend_name)
        return result
    except Exception as e:
        logger.warning("YouTube history failed for %s: %s", trend_name, e)
        return {}


_TIKTOK_ACTOR = "clockworks~tiktok-scraper"


def fetch_tiktok_history(trend_name: str, cutoff_weeks: int = 13) -> dict[str, int]:
    """
    Search TikTok for videos tagged with trend_name via Apify's clockworks~tiktok-scraper.
    Returns {week_label: video_count}.

    Uses the hashtag search type — posts must have the hashtag in the caption.
    Falls back to empty dict if APIFY_API_TOKEN is unset or the run fails.
    """
    cache_key = f"v2_tt:{trend_name.lower()}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    token = os.getenv("APIFY_API_TOKEN")
    if not token:
        return {}

    hashtag = trend_name.lower().replace(" ", "").replace("'", "").replace("-", "")

    try:
        # 135 results = ~$0.50 minimum charge per run anyway; enough for weekly bucketing
        items = _run_apify_actor(
            token,
            _TIKTOK_ACTOR,
            {
                "hashtags": [hashtag],
                "resultsPerPage": 135,
                "maxResults": 135,
                "shouldDownloadVideos": False,
                "shouldDownloadCovers": False,
            },
        )

        counts: dict[str, int] = defaultdict(int)
        for item in items:
            ts = item.get("createTimeISO") or ""
            if not ts:
                ct = item.get("createTime")
                if ct:
                    ts = datetime.fromtimestamp(int(ct), tz=timezone.utc).isoformat()
            if ts:
                try:
                    dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
                    cutoff = datetime.now(tz=dt.tzinfo) - timedelta(weeks=cutoff_weeks)
                    if dt >= cutoff:
                        counts[_week_label(dt)] += 1
                except ValueError:
                    pass

        result = dict(counts)
        cache_set(cache_key, result, ttl_seconds=_TTL)
        logger.info("TikTok history: %d videos for %s", sum(result.values()), trend_name)
        return result

    except Exception as e:
        logger.warning("TikTok history failed for %s: %s", trend_name, e)
        return {}


def build_social_history(
    ig: dict[str, int],
    yt: dict[str, int],
    tt: dict[str, int] | None = None,
    cutoff_weeks: int = 13,
) -> list[dict]:
    """
    Merge per-source weekly counts into a full timeline with no gaps.
    Returns [{"week": "YYYY-MM-DD", "instagram": int, "tiktok": int, "youtube": int}].
    """
    weeks = _all_week_labels(cutoff_weeks)
    tt = tt or {}
    return [
        {
            "week": w,
            "instagram": ig.get(w, 0),
            "tiktok": tt.get(w, 0),
            "youtube": yt.get(w, 0),
        }
        for w in weeks
    ]
