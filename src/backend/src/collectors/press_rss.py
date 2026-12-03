import logging
import xml.etree.ElementTree as ET

import httpx

from src.cache import cache_get, cache_set

logger = logging.getLogger(__name__)

# Free music, culture, and youth lifestyle RSS feeds — no auth, no rate limits
_FEEDS = [
    "https://www.nme.com/feed",  # UK music & pop culture news
    "https://www.billboard.com/feed/",  # Global charts + trends (K-pop, Latin, pop crossovers)
    "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml",  # BBC arts & entertainment
    "https://consequence.net/feed/",  # Indie, film, and festival coverage
    "https://www.dazeddigital.com/rss",  # Youth culture + fashion
    "https://i-d.vice.com/en_uk/rss",  # i-D fashion/music crossover
    "https://www.thefader.com/rss",  # Music + street culture
]


def _fetch_rss(url: str, client: httpx.Client) -> list[dict]:
    try:
        resp = client.get(url, timeout=10, follow_redirects=True)
        resp.raise_for_status()
        root = ET.fromstring(resp.text)
        items = []
        for item in root.iter("item"):
            title = item.findtext("title") or ""
            desc = item.findtext("description") or ""
            text = f"{title}. {desc}".strip(". ")
            if text:
                items.append({"text": text[:400]})
        return items
    except Exception as e:
        logger.debug("RSS feed %s failed: %s", url, e)
        return []


def get_press_rss_articles(max_items: int = 50) -> list[dict]:
    """
    Pulls recent music, fashion, and entertainment news from editorial RSS feeds
    to feed into the keyword oracle.
    """
    cache_key = "music_news_rss"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    results: list[dict] = []
    with httpx.Client(timeout=15) as client:
        for feed_url in _FEEDS:
            items = _fetch_rss(feed_url, client)
            results.extend(items)
            if len(results) >= max_items:
                break

    results = results[:max_items]
    logger.info("Press RSS collected %d articles", len(results))
    cache_set(cache_key, results, ttl_seconds=3600)
    return results
