from fastapi import APIRouter, Query

from src.engine.market_compare import (
    PRIMARK_MARKET_PROFILES,
    compare_markets,
    proactive_cross_market_plays,
)

router = APIRouter(prefix="/api/compare", tags=["compare"])


@router.get("/proactive")
async def get_proactive_plays(limit: int = Query(default=6, ge=1, le=12)) -> dict:
    """
    Proactively surface the highest-revenue commercial spillover plays across all 8 Primark markets
    (noise-filtered — tells buyers what matters more, where, and why automatically).
    """
    return await proactive_cross_market_plays(limit=limit)


@router.get("/markets")
async def get_market_comparison(
    source: str = Query(default="ES"),
    target: str = Query(default="GB"),
) -> dict:
    """
    Compare real BigQuery Google Trends spillover from `source` market into `target` market,
    weighted by Primark store footprint, GDP/capita, and population, with Gemini commercial briefs.
    """
    src = source.upper() if source.upper() in PRIMARK_MARKET_PROFILES else "ES"
    tgt = target.upper() if target.upper() in PRIMARK_MARKET_PROFILES else "GB"
    return await compare_markets(source_geo=src, target_geo=tgt)
