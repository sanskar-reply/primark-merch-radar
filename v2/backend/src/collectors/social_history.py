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


def _bucket_engagement(items: list[dict], cutoff_weeks: int) -> tuple[dict[str, int], dict[str, int], dict[str, int]]:
    """Bucket Instagram likes and comments per week alongside post counts."""
    now = datetime.now(tz=timezone.utc)
    cutoff = now - timedelta(weeks=cutoff_weeks)
    likes: dict[str, int] = defaultdict(int)
    comments: dict[str, int] = defaultdict(int)
    counts: dict[str, int] = defaultdict(int)
    for item in items:
        ts = item.get("timestamp", "")
        if not ts:
            continue
        try:
            dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        except ValueError:
            continue
        if dt >= cutoff:
            w = _week_label(dt)
            counts[w] += 1
            likes[w] += item.get("likesCount", 0)
            comments[w] += item.get("commentsCount", 0)
    return dict(counts), dict(likes), dict(comments)


def fetch_instagram_history(trend_name: str, cutoff_weeks: int = 13) -> tuple[dict, dict | None]:
    """Returns (weekly_data, top_post_or_None).
    weekly_data keys: counts, likes, comments — each a {week_label: int} dict.
    """
    cache_key = f"v3_ig:{trend_name.lower()}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    token = os.getenv("APIFY_API_TOKEN")
    if not token:
        return {"counts": {}, "likes": {}, "comments": {}}, None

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
        counts, likes, comments = _bucket_engagement(items, cutoff_weeks)
        top_post = _pick_top_post(items)
        result: tuple[dict, dict | None] = ({"counts": counts, "likes": likes, "comments": comments}, top_post)
        cache_set(cache_key, result, ttl_seconds=_TTL)
        logger.info("Instagram history: %d posts for %s", sum(counts.values()), trend_name)
        return result
    except Exception as e:
        logger.warning("Instagram history failed for %s: %s", trend_name, e)
        return {"counts": {}, "likes": {}, "comments": {}}, None


def fetch_youtube_history(trend_name: str, cutoff_weeks: int = 13) -> dict[str, int]:
    """
    Search YouTube for videos mentioning the trend name across the last N weeks.
    Splits into 4-week windows and queries each separately (50 results/window) so
    results are distributed across the full period rather than clustering in the
    most recent week. Each window costs 100 quota units; 4 windows = 400 units.
    Cached 24h to protect quota.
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
    counts: dict[str, int] = defaultdict(int)

    try:
        youtube = build("youtube", "v3", developerKey=api_key)

        # Split into 4-week windows oldest-first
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
                logger.warning("YouTube window %d failed for %s: %s", i, trend_name, e)

        result = dict(counts)
        cache_set(cache_key, result, ttl_seconds=_TTL)
        logger.info(
            "YouTube history: %d videos across %d windows for %s",
            sum(result.values()),
            num_windows,
            trend_name,
        )
        return result
    except Exception as e:
        logger.warning("YouTube history failed for %s: %s", trend_name, e)
        return {}


_TIKTOK_ACTOR = "clockworks~tiktok-scraper"


def fetch_tiktok_history(trend_name: str, cutoff_weeks: int = 13) -> dict:
    """
    Search TikTok for videos tagged with trend_name via Apify's clockworks~tiktok-scraper.
    Returns {"counts": {week: int}, "views": {week: int}, "likes": {week: int}, "comments": {week: int}}.
    """
    cache_key = f"v3_tt:{trend_name.lower()}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    empty: dict = {"counts": {}, "views": {}, "likes": {}, "comments": {}}

    token = os.getenv("APIFY_API_TOKEN")
    if not token:
        return empty

    hashtag = trend_name.lower().replace(" ", "").replace("'", "").replace("-", "")

    try:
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

        now = datetime.now(tz=timezone.utc)
        cutoff = now - timedelta(weeks=cutoff_weeks)
        counts: dict[str, int] = defaultdict(int)
        views: dict[str, int] = defaultdict(int)
        likes: dict[str, int] = defaultdict(int)
        comments: dict[str, int] = defaultdict(int)

        for item in items:
            ts = item.get("createTimeISO") or ""
            if not ts:
                ct = item.get("createTime")
                if ct:
                    ts = datetime.fromtimestamp(int(ct), tz=timezone.utc).isoformat()
            if not ts:
                continue
            try:
                dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
                if dt >= cutoff:
                    w = _week_label(dt)
                    counts[w] += 1
                    views[w] += item.get("playCount", 0)
                    likes[w] += item.get("diggCount", 0)
                    comments[w] += item.get("commentCount", 0)
            except ValueError:
                pass

        result: dict = {
            "counts": dict(counts),
            "views": dict(views),
            "likes": dict(likes),
            "comments": dict(comments),
        }
        cache_set(cache_key, result, ttl_seconds=_TTL)
        logger.info("TikTok history: %d videos for %s", sum(counts.values()), trend_name)
        return result

    except Exception as e:
        logger.warning("TikTok history failed for %s: %s", trend_name, e)
        return empty


def build_social_history(
    ig: dict,
    yt: dict[str, int],
    tt: dict | None = None,
    cutoff_weeks: int = 13,
) -> list[dict]:
    """
    Merge per-source weekly counts and engagement into a full timeline with no gaps.
    ig: {"counts": {...}, "likes": {...}, "comments": {...}}
    tt: {"counts": {...}, "views": {...}, "likes": {...}, "comments": {...}}
    yt: {week: video_count}
    Returns list of dicts matching SocialWeekPoint fields.
    """
    weeks = _all_week_labels(cutoff_weeks)
    tt = tt or {}
    ig_counts = ig.get("counts", ig) if isinstance(ig, dict) else {}
    ig_likes = ig.get("likes", {})
    ig_comments = ig.get("comments", {})
    tt_counts = tt.get("counts", {})
    tt_views = tt.get("views", {})
    tt_likes = tt.get("likes", {})
    tt_comments = tt.get("comments", {})
    return [
        {
            "week": w,
            "instagram": ig_counts.get(w, 0),
            "instagram_likes": ig_likes.get(w, 0),
            "instagram_comments": ig_comments.get(w, 0),
            "tiktok": tt_counts.get(w, 0),
            "tiktok_views": tt_views.get(w, 0),
            "tiktok_likes": tt_likes.get(w, 0),
            "tiktok_comments": tt_comments.get(w, 0),
            "youtube": yt.get(w, 0),
        }
        for w in weeks
    ]
