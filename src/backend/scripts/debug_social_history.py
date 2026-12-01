"""
Debug script — tests the Instagram history collector for ONE trend.
Prints the raw first item so we can confirm the timestamp field name.
Run: uv run python scripts/debug_social_history.py
"""
import json
import os
import sys
import time

import httpx
from dotenv import load_dotenv

load_dotenv()

APIFY_BASE = "https://api.apify.com/v2"
INSTAGRAM_ACTOR = "apify~instagram-scraper"
POLL_INTERVAL = 5
MAX_WAIT = 90
TREND_NAME = "Charli XCX"  # change to test a different trend


def run_actor(token: str, actor_id: str, payload: dict) -> list[dict]:
    with httpx.Client(timeout=30) as client:
        run_resp = client.post(
            f"{APIFY_BASE}/acts/{actor_id}/runs",
            params={"token": token},
            json=payload,
        )
        run_resp.raise_for_status()
        run_id = run_resp.json()["data"]["id"]
        print(f"Run started: {run_id}")

        deadline = time.time() + MAX_WAIT
        status_resp = None
        while time.time() < deadline:
            time.sleep(POLL_INTERVAL)
            status_resp = client.get(
                f"{APIFY_BASE}/actor-runs/{run_id}",
                params={"token": token},
            )
            status_resp.raise_for_status()
            status = status_resp.json()["data"]["status"]
            print(f"  status: {status}")
            if status == "SUCCEEDED":
                break
            if status in ("FAILED", "ABORTED", "TIMED-OUT"):
                print(f"FAILED with status: {status}")
                return []

        if not status_resp:
            return []

        dataset_id = status_resp.json()["data"]["defaultDatasetId"]
        items_resp = client.get(
            f"{APIFY_BASE}/datasets/{dataset_id}/items",
            params={"token": token, "format": "json"},
        )
        items_resp.raise_for_status()
        return items_resp.json()


def main() -> None:
    token = os.getenv("APIFY_API_TOKEN")
    if not token:
        print("ERROR: APIFY_API_TOKEN not set")
        sys.exit(1)

    hashtag = TREND_NAME.lower().replace(" ", "").replace("'", "").replace("-", "")
    tag_url = f"https://www.instagram.com/explore/tags/{hashtag}/"
    print(f"Searching Instagram for hashtag URL: {tag_url}")

    items = run_actor(token, INSTAGRAM_ACTOR, {
        "directUrls": [tag_url],
        "resultsType": "posts",
        "resultsLimit": 50,
    })

    print(f"\nGot {len(items)} items")
    if not items:
        print("No items returned — actor may have returned empty results for this hashtag")
        return

    print("\n--- First item keys ---")
    print(list(items[0].keys()))

    print("\n--- First item (timestamp-related fields) ---")
    first = items[0]
    for key, val in first.items():
        if any(t in key.lower() for t in ("time", "date", "at", "created", "taken", "published")):
            print(f"  {key}: {val!r}")

    # Bucket by week
    from collections import defaultdict
    from datetime import datetime, timedelta, timezone
    counts: dict[str, int] = defaultdict(int)
    now = datetime.now(tz=timezone.utc)
    cutoff = now - timedelta(weeks=13)
    for item in items:
        ts = item.get("timestamp", "")
        if not ts:
            continue
        try:
            dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        except ValueError:
            continue
        if dt < cutoff:
            continue
        monday = dt - timedelta(days=dt.weekday())
        week = monday.strftime("%Y-%m-%d")
        counts[week] += 1

    print(f"\n--- Weekly buckets ({len(counts)} weeks with data) ---")
    for w in sorted(counts):
        print(f"  {w}: {counts[w]} posts")


if __name__ == "__main__":
    main()
