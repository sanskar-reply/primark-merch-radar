import logging
import os
import re

from googleapiclient.discovery import build

from src.cache import cache_get, cache_set

logger = logging.getLogger(__name__)

_MUSIC_CATEGORY_ID = "10"
_STRIP_PATTERNS = [
    r"\s*[-–—]\s*.+$",  # strip everything after " - "
    r"\s*[\(\[].*?[\)\]]",  # strip (Official Video), [MV], etc.
    r"\bVEVO\b",
    r"\bOfficial\b",
    r"\bMusic\b",
    r"\bRecords\b",
    r"\bTV\b",
]


def _normalise_artist(raw: str) -> str:
    name = raw.strip()
    for pattern in _STRIP_PATTERNS:
        name = re.sub(pattern, "", name, flags=re.IGNORECASE)
    return name.strip()


def _extract_artist_from_title(title: str) -> str:
    # "Artist - Song Title ..."  → "Artist"
    match = re.match(r"^(.+?)\s*[-–—]\s*", title)
    if match:
        return match.group(1).strip()
    return title.strip()


def get_trending_music_videos(region_code: str = "GB", max_results: int = 25) -> list[dict]:
    cache_key = f"youtube_trending:{region_code}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    api_key = os.getenv("YOUTUBE_API_KEY")
    if not api_key:
        logger.warning("YOUTUBE_API_KEY not set — skipping YouTube collector")
        return []

    try:
        youtube = build("youtube", "v3", developerKey=api_key)
        response = (
            youtube.videos()
            .list(
                part="snippet,statistics",
                chart="mostPopular",
                videoCategoryId=_MUSIC_CATEGORY_ID,
                regionCode=region_code,
                maxResults=max_results,
            )
            .execute()
        )

        results = []
        for item in response.get("items", []):
            snippet = item.get("snippet", {})
            stats = item.get("statistics", {})
            channel = _normalise_artist(snippet.get("channelTitle", ""))
            title_artist = _extract_artist_from_title(snippet.get("title", ""))
            # Prefer channel-derived name but fall back to title if channel is generic
            artist = channel if len(channel) > 2 else title_artist
            results.append(
                {
                    "artist": artist,
                    "channel": channel,
                    "title": snippet.get("title", ""),
                    "view_count": int(stats.get("viewCount", 0)),
                    "like_count": int(stats.get("likeCount", 0)),
                    "published_at": snippet.get("publishedAt", ""),
                }
            )

        cache_set(cache_key, results, ttl_seconds=7200)
        return results

    except Exception as e:
        logger.error("YouTube collector failed: %s", e)
        return []


def search_youtube_for_artist(artist: str, region_code: str = "GB") -> list[dict]:
    """
    Targeted search for a specific artist on YouTube.
    Uses search.list (costs 100 units) so only called for oracle-provided keywords,
    not in bulk. Results cached aggressively to protect quota.
    """
    cache_key = f"youtube_search:{artist.lower()}:{region_code}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    api_key = os.getenv("YOUTUBE_API_KEY")
    if not api_key:
        return []

    try:
        youtube = build("youtube", "v3", developerKey=api_key)
        search_resp = (
            youtube.search()
            .list(
                part="snippet",
                q=f"{artist} official music video",
                type="video",
                videoCategoryId=_MUSIC_CATEGORY_ID,
                regionCode=region_code,
                order="viewCount",
                maxResults=5,
            )
            .execute()
        )
        video_ids = [i["id"]["videoId"] for i in search_resp.get("items", [])]
        if not video_ids:
            return []

        stats_resp = youtube.videos().list(part="statistics", id=",".join(video_ids)).execute()
        total_views = sum(int(i.get("statistics", {}).get("viewCount", 0)) for i in stats_resp.get("items", []))
        result = [{"artist": artist, "view_count": total_views, "source": "search"}]
        cache_set(cache_key, result, ttl_seconds=14400)
        return result

    except Exception as e:
        logger.warning("YouTube artist search failed for %s: %s", artist, e)
        return []
