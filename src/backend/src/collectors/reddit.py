import logging
import os

import praw

from src.cache import cache_get, cache_set

logger = logging.getLogger(__name__)

_SUBREDDITS = [
    ("Music", 25, 25),
    ("popheads", 25, 15),
    ("hiphopheads", 15, 10),
    ("uk_music", 10, 10),
]
_MIN_SCORE = 50


def _build_reddit() -> praw.Reddit | None:
    client_id = os.getenv("REDDIT_CLIENT_ID")
    client_secret = os.getenv("REDDIT_CLIENT_SECRET")
    if not client_id or not client_secret:
        logger.warning("Reddit credentials not set — skipping Reddit collector")
        return None
    return praw.Reddit(
        client_id=client_id,
        client_secret=client_secret,
        user_agent="primark-trend-radar/0.1 (by /u/trendradar_bot)",
    )


def get_trending_music_posts() -> list[dict]:
    cache_key = "reddit_trending"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    reddit = _build_reddit()
    if reddit is None:
        return []

    posts: list[dict] = []
    for subreddit_name, hot_limit, rising_limit in _SUBREDDITS:
        try:
            sub = reddit.subreddit(subreddit_name)
            for post in sub.hot(limit=hot_limit):
                if post.score >= _MIN_SCORE:
                    posts.append(
                        {
                            "title": post.title,
                            "score": post.score,
                            "subreddit": subreddit_name,
                            "url": post.url,
                        }
                    )
            for post in sub.rising(limit=rising_limit):
                if post.score >= _MIN_SCORE:
                    posts.append(
                        {
                            "title": post.title,
                            "score": post.score,
                            "subreddit": subreddit_name,
                            "url": post.url,
                        }
                    )
        except Exception as e:
            logger.warning("Reddit collector failed for r/%s: %s", subreddit_name, e)

    cache_set(cache_key, posts, ttl_seconds=1800)
    return posts
