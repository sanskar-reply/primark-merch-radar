"""
Apple Music "Most Played" charts — public RSS feed, no auth, no rate limits.
Returns the top 50 songs per country with artist names.
URL: https://rss.applemarketingtools.com/api/v2/{cc}/music/most-played/50/songs.json
"""

import logging

import httpx

from src.cache import cache_get, cache_set

logger = logging.getLogger(__name__)

_BASE = "https://rss.marketingtools.apple.com/api/v2/{cc}/music/most-played/50/songs.json"

# Apple Music uses lowercase ISO 3166-1 alpha-2 codes
_GEO_TO_CC = {
    "GB": "gb",
    "IE": "ie",
    "ES": "es",
    "FR": "fr",
    "PL": "pl",
    "DE": "de",
    "IT": "it",
    "NL": "nl",
    "US": "us",
}


def get_charts(geo: str = "GB") -> list[dict]:
    """
    Returns list of {"artist": str, "title": str, "chart_position": int}
    for the top 50 most-played songs in the given region.
    """
    cc = _GEO_TO_CC.get(geo.upper(), geo.lower())
    cache_key = f"apple_charts:{cc}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    url = _BASE.format(cc=cc)
    try:
        resp = httpx.get(url, timeout=15, follow_redirects=True)
        resp.raise_for_status()
        feed = resp.json().get("feed", {})
        results = feed.get("results", [])

        charts = []
        for i, item in enumerate(results, 1):
            artist = item.get("artistName", "").strip()
            title = item.get("name", "").strip()
            if artist:
                charts.append(
                    {
                        "artist": artist,
                        "title": title,
                        "chart_position": i,
                        "geo": geo.upper(),
                    }
                )

        logger.info("Apple Music charts fetched %d tracks for %s", len(charts), geo)
        cache_set(cache_key, charts, ttl_seconds=3600)
        return charts

    except Exception as e:
        logger.warning("Apple Music charts failed for %s: %s", geo, e)
        return []
