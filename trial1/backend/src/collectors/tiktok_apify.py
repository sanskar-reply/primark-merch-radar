import logging
import os
import re
import time

import httpx

from src.cache import cache_get, cache_set

logger = logging.getLogger(__name__)

_ACTOR_ID = "clockworks~free-tiktok-scraper"
_APIFY_BASE = "https://api.apify.com/v2"
_POLL_INTERVAL = 5
_MAX_WAIT = 120

_STRIP_PATTERNS = [
    r"\s*[-–—]\s*.+$",
    r"[\(\[].*?[\)\]]",
    r"\bofficial\b",
    r"\bmusic\b",
    r"#\w+",  # hashtags
]


def _normalise_artist(raw: str) -> str:
    name = raw.strip()
    for pattern in _STRIP_PATTERNS:
        name = re.sub(pattern, "", name, flags=re.IGNORECASE)
    return name.strip()


def get_trending_tiktok_music(country: str = "GB") -> list[dict]:
    # clockworks~free-tiktok-scraper consistently returns FAILED on this account.
    # Re-enable by removing this early return once a working actor is confirmed.
    # return []

    cache_key = f"tiktok_trending:{country}"  # noqa: F841 — unreachable, kept for reference
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    token = os.getenv("APIFY_API_TOKEN")
    if not token:
        logger.warning("APIFY_API_TOKEN not set — skipping TikTok collector")
        return []

    try:
        with httpx.Client(timeout=30) as client:
            # Start actor run
            run_resp = client.post(
                f"{_APIFY_BASE}/acts/{_ACTOR_ID}/runs",
                params={"token": token},
                json={
                    "type": "TRENDING",
                    "maxItems": 30,
                    "country": country,
                },
            )
            run_resp.raise_for_status()
            run_id = run_resp.json()["data"]["id"]

            # Poll until finished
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
                    logger.warning("TikTok Apify run %s ended with status %s", run_id, status)
                    return []

            if status_resp is None:
                return []

            # Fetch results
            dataset_id = status_resp.json()["data"]["defaultDatasetId"]
            items_resp = client.get(
                f"{_APIFY_BASE}/datasets/{dataset_id}/items",
                params={"token": token, "format": "json"},
            )
            items_resp.raise_for_status()
            items = items_resp.json()

        results = []
        for item in items:
            author = item.get("authorMeta", {}).get("name") or item.get("authorName", "")
            artist = _normalise_artist(author)
            if not artist:
                continue
            results.append(
                {
                    "artist": artist,
                    "play_count": item.get("playCount", 0),
                    "digg_count": item.get("diggCount", 0),
                    "share_count": item.get("shareCount", 0),
                    "text": item.get("text", ""),
                }
            )

        cache_set(cache_key, results, ttl_seconds=3600)
        return results

    except Exception as e:
        logger.error("TikTok Apify collector failed: %s", e)
        return []


def search_tiktok_for_artist(artist: str) -> list[dict]:
    """
    Targeted TikTok search for a specific artist keyword from the oracle.
    Searches by hashtag/keyword rather than trending category.
    """
    cache_key = f"tiktok_search:{artist.lower()}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    token = os.getenv("APIFY_API_TOKEN")
    if not token:
        return []

    try:
        with httpx.Client(timeout=30) as client:
            run_resp = client.post(
                f"{_APIFY_BASE}/acts/{_ACTOR_ID}/runs",
                params={"token": token},
                json={
                    "type": "SEARCH",
                    "keyword": artist,
                    "maxItems": 10,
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
                if status_resp.json()["data"]["status"] == "SUCCEEDED":
                    break
                if status_resp.json()["data"]["status"] in ("FAILED", "ABORTED", "TIMED-OUT"):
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

        total_plays = sum(item.get("playCount", 0) for item in items)
        result = [{"artist": artist, "play_count": total_plays, "source": "search"}]
        cache_set(cache_key, result, ttl_seconds=14400)
        return result

    except Exception as e:
        logger.warning("TikTok artist search failed for %s: %s", artist, e)
        return []
