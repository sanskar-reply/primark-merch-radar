import logging
import os
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

load_dotenv()

from src.api.research import router as research_router  # noqa: E402 — must load after dotenv
from src.api.submit import router as submit_router  # noqa: E402
from src.api.trends import router  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s — %(message)s")
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    from src.cache import cache_clear_expired, cache_get

    cache_clear_expired()
    if cache_get("dashboard_snapshot") is not None:
        logger.info("Existing dashboard snapshot found in cache — ready to serve")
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
