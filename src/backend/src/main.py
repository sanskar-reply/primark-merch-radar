import asyncio
import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

load_dotenv()

from src.api.compare import router as compare_router  # noqa: E402 — must load after dotenv
from src.api.research import router as research_router  # noqa: E402
from src.api.submit import router as submit_router  # noqa: E402
from src.api.trends import router  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s — %(message)s")
logger = logging.getLogger(__name__)


def _snapshot_is_stale(snapshot: dict | None, max_age_hours: int = 6) -> bool:
    if not snapshot or not snapshot.get("refreshed_at"):
        return True
    try:
        ts = datetime.fromisoformat(str(snapshot["refreshed_at"]).replace("Z", "+00:00"))
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        return (datetime.now(tz=timezone.utc) - ts) > timedelta(hours=max_age_hours)
    except Exception:
        return True


@asynccontextmanager
async def lifespan(app: FastAPI):
    from src.cache import cache_clear_expired, cache_get
    from src.engine.discovery import run_discovery

    cache_clear_expired()
    snapshot = cache_get("dashboard_snapshot")
    auto_warm = os.getenv("AUTO_WARM_ON_STARTUP", "true").lower() in ("true", "1", "yes")
    is_testing = os.getenv("TESTING", "").lower() in ("true", "1", "yes")

    if snapshot is not None and not _snapshot_is_stale(snapshot):
        logger.info("Warm dashboard snapshot found in cache — ready to serve immediately")
    elif auto_warm and not is_testing:
        logger.info("Cache missing or stale (>6h) — auto-warming dashboard in background")
        asyncio.create_task(run_discovery())
    else:
        logger.info("No cached data found — POST /api/refresh to start discovery")
    yield


_disable_docs = os.getenv("DISABLE_DOCS", "false").lower() in ("true", "1", "yes")

app = FastAPI(
    title="Primark Watch.it · Trend Radar API",
    description="Cultural trend discovery, grounded evidence, and buy signal API",
    version="1.0.0",
    lifespan=lifespan,
    docs_url=None if _disable_docs else "/docs",
    redoc_url=None,
    openapi_url=None if _disable_docs else "/openapi.json",
)

allowed_origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")
app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
app.include_router(research_router)
app.include_router(submit_router)
app.include_router(compare_router)
