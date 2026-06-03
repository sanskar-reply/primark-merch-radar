"""
Seed script — pre-populates the SQLite cache with demo data.
Run before a demo to avoid live pytrends calls (which can 429 mid-presentation).

Usage: uv run python scripts/seed_cache.py
"""
import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from dotenv import load_dotenv

load_dotenv()

from src.cache import cache_set  # noqa: E402
from src.engine.discovery import run_discovery  # noqa: E402
from src.models.trend import DashboardResponse  # noqa: E402


async def main() -> None:
    print("Running full discovery pipeline to seed cache...")
    print("This will take 3-8 minutes due to pytrends rate limits.")
    print()

    result: DashboardResponse = await run_discovery()

    print("\n✓ Discovery complete!")
    print(f"  Trends found: {len(result.trends)}")
    print(f"  Clusters: {len(result.clusters)}")
    print(f"  Total signals discovered: {result.total_discovered}")
    print(f"  Music artists classified: {result.total_classified_music}")
    print()

    # Extend TTL to 24h for demo purposes
    cache_set("dashboard_snapshot", result.model_dump(), ttl_seconds=86400)
    print("✓ Cache seeded with 24-hour TTL — ready for demo")
    print()
    print("Top trends:")
    for trend in result.trends[:10]:
        flag = " ⚠" if trend.safety_advisory.flagged else ""
        print(f"  [{trend.recommendation.value:6}] {trend.name} (confidence: {trend.confidence:.2f}){flag}")


if __name__ == "__main__":
    asyncio.run(main())
