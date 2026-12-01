import asyncio
import logging
from datetime import datetime

from fastapi import APIRouter, Query

from src.engine.keyword_oracle import web_search_oracle_full
from src.models.trend import OracleCandidate, OraclePreviewResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/research", tags=["research"])

_VALID_REGIONS = {"GB", "ES", "FR", "PL"}
_GT_THRESHOLD = 5  # below this → deprioritise as peaked


async def _google_trends_score(keyword: str, geo: str) -> int | None:
    """
    Check 7-day Google Trends interest for `keyword` in `geo`.
    Returns 0-100 score, or None on error.
    """
    try:
        from pytrends.request import TrendReq

        pt = await asyncio.to_thread(TrendReq, hl="en-US", tz=0, timeout=(10, 25))
        await asyncio.to_thread(
            pt.build_payload,
            [keyword[:100]],
            cat=0,
            timeframe="now 7-d",
            geo=geo,
        )
        df = await asyncio.to_thread(pt.interest_over_time)
        if df is None or df.empty:
            return None
        col = df.columns[0]
        max_val: int = df[col].max()  # type: ignore[assignment]
        return int(max_val)
    except Exception as e:
        logger.debug("GT score failed for %s/%s: %s", keyword, geo, e)
        return None


@router.post("/preview", response_model=OraclePreviewResponse)
async def preview_discovery(
    regions: list[str] = Query(default=["GB", "ES", "FR", "PL"]),
) -> OraclePreviewResponse:
    """
    Run the oracle layer only (Gemini search + Google Trends validation).
    No Apify, YouTube, or Instagram calls. Use this to validate research direction
    before committing to a full discovery run.
    """
    clean_regions = [r.upper() for r in regions if r.upper() in _VALID_REGIONS]
    if not clean_regions:
        clean_regions = ["GB"]

    generated_at = datetime.utcnow().isoformat()

    logger.info("Research preview: running oracle for regions %s", clean_regions)
    raw_candidates = await web_search_oracle_full(clean_regions)
    logger.info("Oracle returned %d candidates", len(raw_candidates))

    # Google Trends validation — run in parallel, one per candidate
    async def _validate(item: dict) -> dict:
        score = await _google_trends_score(item["search_keyword"], item["geo"])
        item = dict(item)
        if score is not None and score < _GT_THRESHOLD:
            # Keep but deprioritise — GT can lag on very new things
            item["momentum"] = "peaked"
        item["google_trends_score"] = score
        return item

    validated = await asyncio.gather(*[_validate(c) for c in raw_candidates])

    candidates = [
        OracleCandidate(
            name=c["name"],
            geo=c["geo"],
            type=c.get("type", "artist"),
            momentum=c.get("momentum", "rising"),
            why=c.get("why", ""),
            hashtags=c.get("hashtags") or [],
            search_keyword=c.get("search_keyword") or c["name"],
            google_trends_score=c.get("google_trends_score"),
            sources=c.get("sources") or [],
        )
        for c in validated
    ]

    # Sort: breaking first, then rising, then peaked; within tier by GT score desc
    _momentum_order = {"breaking": 0, "rising": 1, "peaked": 2}
    candidates.sort(
        key=lambda c: (
            _momentum_order.get(c.momentum, 1),
            -(c.google_trends_score or 0),
        )
    )

    logger.info(
        "Preview complete: %d candidates (%d breaking, %d rising, %d peaked)",
        len(candidates),
        sum(1 for c in candidates if c.momentum == "breaking"),
        sum(1 for c in candidates if c.momentum == "rising"),
        sum(1 for c in candidates if c.momentum == "peaked"),
    )

    return OraclePreviewResponse(
        generated_at=generated_at,
        regions=clean_regions,
        candidates=candidates,
        total_candidates=len(candidates),
    )
