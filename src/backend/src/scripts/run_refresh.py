"""
Standalone Cloud Run Job entrypoint for scheduled background discovery.
Run locally or via Cloud Run Job (`primark-watch-it-refresh-job`):
  uv run python -m src.scripts.run_refresh

No HTTP endpoint or OIDC header required — triggered via native GCP IAM.
"""

import asyncio
import logging

from dotenv import load_dotenv

load_dotenv()

from src.cache import _upload_to_gcs_now  # noqa: E402
from src.engine.discovery import run_discovery  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s — %(message)s")
logger = logging.getLogger(__name__)


async def main() -> None:
    logger.info("Cloud Run Job: starting scheduled Watch.it discovery across all markets")
    resp = await run_discovery(region=None, dry_run=False, demographic="all", days=90)
    _upload_to_gcs_now()
    logger.info(
        "Cloud Run Job complete: %d trends persisted & synced to GCS",
        len(resp.trends),
    )


if __name__ == "__main__":
    asyncio.run(main())
