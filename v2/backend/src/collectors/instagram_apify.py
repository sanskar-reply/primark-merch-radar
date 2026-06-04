import logging
import os
import time

import httpx

from src.cache import cache_get, cache_set

logger = logging.getLogger(__name__)

_ACTOR_ID = "apify~instagram-scraper"
_APIFY_BASE = "https://api.apify.com/v2"
_POLL_INTERVAL = 5
_MAX_WAIT = 120

_MUSIC_HASHTAGS = [
    "newmusic",
    "ukmusic",
    "newartist",
    "musictrending",
    "viralmusic",
    "ukrap",
    "alternativemusic",
    "indiemusic",
]


def get_trending_instagram_music(hashtags: list[str] | None = None) -> list[dict]:
    # apify~instagram-scraper returns 403 on this account's free tier — disabled.
    # The per-trend backfill in social_history.py uses the same actor but with a
    # different token scope and works fine; this discovery-phase call does not.
    return []

    tags = hashtags or _MUSIC_HASHTAGS
    cache_key = f"instagram_trending:{','.join(sorted(tags))}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    token = os.getenv("APIFY_API_TOKEN")
    if not token:
        logger.warning("APIFY_API_TOKEN not set — skipping Instagram collector")
        return []

    try:
        tag_urls = [f"https://www.instagram.com/explore/tags/{t}/" for t in tags]
        with httpx.Client(timeout=30) as client:
            run_resp = client.post(
                f"{_APIFY_BASE}/acts/{_ACTOR_ID}/runs",
                params={"token": token},
                json={
                    "directUrls": tag_urls,
                    "resultsType": "posts",
                    "resultsLimit": 20,
                },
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
                    logger.warning("Instagram Apify run %s ended with status %s", run_id, status)
                    return []

            if status_resp is None:
                return []

            dataset_id = status_resp.json()["data"]["defaultDatasetId"]
            items_resp = client.get(
                f"{_APIFY_BASE}/datasets/{dataset_id}/items",
                params={"token": token, "format": "json"},
            )
            items_resp.raise_for_status()
            items = items_resp.json()

        results = []
        for item in items:
            owner = item.get("ownerUsername", "")
            if not owner:
                continue
            results.append(
                {
                    "artist": owner,
                    "likes_count": item.get("likesCount", 0),
                    "comments_count": item.get("commentsCount", 0),
                    "hashtags": item.get("hashtags", []),
                    "timestamp": item.get("timestamp", ""),
                }
            )

        cache_set(cache_key, results, ttl_seconds=3600)
        return results

    except Exception as e:
        logger.error("Instagram Apify collector failed: %s", e)
        return []
