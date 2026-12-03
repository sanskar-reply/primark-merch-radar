import asyncio
import logging
from datetime import datetime

from fastapi import APIRouter, Query

from src.collectors.google_trends import get_trends_snapshot, lookup_trend_history
from src.engine.discovery import ALL_SUPPORTED_REGIONS, CORE_REGIONS
from src.engine.keyword_oracle import web_search_oracle_full
from src.models.trend import OracleCandidate, OraclePreviewResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/research", tags=["research"])

_VALID_REGIONS = set(ALL_SUPPORTED_REGIONS)


@router.post("/preview", response_model=OraclePreviewResponse)
async def preview_discovery(
    regions: list[str] = Query(default=CORE_REGIONS),
) -> OraclePreviewResponse:
    """
    Run the research oracle + official BigQuery Google Trends validation
    (replaces broken pytrends scraping — zero 429 rate limits).
    """
    clean_regions = [r.upper() for r in regions if r.upper() in _VALID_REGIONS]
    if not clean_regions:
        clean_regions = ["GB"]

    generated_at = datetime.utcnow().isoformat()
    logger.info("Research preview: running oracle + BigQuery GT validation for %s", clean_regions)

    raw_candidates, bq_snapshot = await asyncio.gather(
        web_search_oracle_full(clean_regions),
        get_trends_snapshot(clean_regions, weeks_back=13),
    )

    candidates: list[OracleCandidate] = []
    for c in raw_candidates:
        kw = c.get("search_keyword") or c["name"]
        gt_match = lookup_trend_history(bq_snapshot, kw, [c["geo"]])
        gt_score: int | None = None
        if gt_match and gt_match.weekly_interest:
            gt_score = max(int(p["score"]) for p in gt_match.weekly_interest[-4:])

        sources = list(c.get("sources") or [])
        if gt_match and "bigquery_google_trends" not in sources:
            sources.append("bigquery_google_trends")

        candidates.append(
            OracleCandidate(
                name=c["name"],
                geo=c["geo"],
                type=c.get("type", "artist"),
                momentum=c.get("momentum", "rising"),
                why=c.get("why", ""),
                hashtags=c.get("hashtags") or [],
                search_keyword=kw,
                google_trends_score=gt_score,
                sources=sources,
            )
        )

    _momentum_order = {"breaking": 0, "rising": 1, "peaked": 2}
    candidates.sort(
        key=lambda c: (
            _momentum_order.get(c.momentum, 1),
            -(c.google_trends_score or 0),
        )
    )

    return OraclePreviewResponse(
        generated_at=generated_at,
        regions=clean_regions,
        candidates=candidates,
        total_candidates=len(candidates),
    )
