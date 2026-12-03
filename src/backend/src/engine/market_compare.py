"""
Cross-Market Commercial Opportunity Analysis (e.g., Spain -> UK/England).

Combines 100% real BigQuery Google Trends 52-week curves & sub-region scores
with transparent, publicly sourced Primark store footprint + macro-economic
factors (GDP per capita & population), then feeds the structured comparison
into Gemini (`GEMINI_SMART_MODEL`) for a grounded commercial buying brief.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Any

from rapidfuzz import fuzz

from src.cache import cache_get, cache_set
from src.collectors.google_trends import get_trends_snapshot
from src.collectors.google_trends_provider import GoogleTrendsTermData
from src.engine import llm

logger = logging.getLogger(__name__)

_COMPARE_CACHE_TTL = 21600  # 6 hours

# Publicly reported ABF/Primark store footprint + IMF/World Bank macro indicators
PRIMARK_MARKET_PROFILES: dict[str, dict[str, Any]] = {
    "GB": {
        "code": "GB",
        "name": "United Kingdom",
        "stores": 195,
        "population_m": 68.3,
        "gdp_per_capita_usd": 51000,
        "flagships": ["London Oxford Street", "London Stratford", "Manchester", "Birmingham"],
    },
    "ES": {
        "code": "ES",
        "name": "Spain",
        "stores": 65,
        "population_m": 48.6,
        "gdp_per_capita_usd": 34000,
        "flagships": ["Madrid Gran Vía", "Barcelona Plaza Cataluña", "Valencia"],
    },
    "IE": {
        "code": "IE",
        "name": "Ireland (Penneys)",
        "stores": 38,
        "population_m": 5.3,
        "gdp_per_capita_usd": 106000,
        "flagships": ["Dublin Mary Street", "Dublin O'Connell Street", "Cork"],
    },
    "FR": {
        "code": "FR",
        "name": "France",
        "stores": 28,
        "population_m": 68.2,
        "gdp_per_capita_usd": 46000,
        "flagships": ["Paris Créteil", "Lyon Part-Dieu", "Marseille"],
    },
    "DE": {
        "code": "DE",
        "name": "Germany",
        "stores": 28,
        "population_m": 84.4,
        "gdp_per_capita_usd": 54000,
        "flagships": ["Berlin Alexanderplatz", "Frankfurt Zeil", "Cologne"],
    },
    "US": {
        "code": "US",
        "name": "United States",
        "stores": 29,
        "population_m": 335.0,
        "gdp_per_capita_usd": 85000,
        "flagships": ["Brooklyn City Point", "Boston Downtown Crossing", "Chicago State St"],
    },
    "IT": {
        "code": "IT",
        "name": "Italy",
        "stores": 18,
        "population_m": 58.9,
        "gdp_per_capita_usd": 39000,
        "flagships": ["Milan Via Torino", "Rome Maximo", "Venice"],
    },
    "PL": {
        "code": "PL",
        "name": "Poland",
        "stores": 7,
        "population_m": 36.7,
        "gdp_per_capita_usd": 23000,
        "flagships": ["Warsaw Galeria Młociny", "Kraków", "Poznań"],
    },
}


def compute_commercial_multiplier(source_geo: str, target_geo: str) -> dict[str, Any]:
    """
    Transparent composite commercial multiplier from source market -> target market:
      50% Primark Store Footprint ratio
      30% GDP per Capita (purchasing power) ratio
      20% Population (addressable consumer base) ratio
    """
    src = PRIMARK_MARKET_PROFILES.get(source_geo.upper(), PRIMARK_MARKET_PROFILES["ES"])
    tgt = PRIMARK_MARKET_PROFILES.get(target_geo.upper(), PRIMARK_MARKET_PROFILES["GB"])

    store_ratio = tgt["stores"] / max(src["stores"], 1)
    gdp_ratio = tgt["gdp_per_capita_usd"] / max(src["gdp_per_capita_usd"], 1)
    pop_ratio = tgt["population_m"] / max(src["population_m"], 0.1)

    composite = round(0.50 * store_ratio + 0.30 * gdp_ratio + 0.20 * pop_ratio, 2)
    return {
        "source": src,
        "target": tgt,
        "store_ratio": round(store_ratio, 2),
        "gdp_ratio": round(gdp_ratio, 2),
        "population_ratio": round(pop_ratio, 2),
        "composite_multiplier": composite,
        "formula": "0.50 × Store Footprint Ratio + 0.30 × GDP/Capita Ratio + 0.20 × Population Ratio",
    }


def _find_target_match(term: str, target_items: list[GoogleTrendsTermData]) -> GoogleTrendsTermData | None:
    term_l = term.lower().strip()
    best: tuple[int, GoogleTrendsTermData] | None = None
    for item in target_items:
        score = int(fuzz.token_sort_ratio(term_l, item.term.lower().strip()))
        if score >= 85 and (best is None or score > best[0]):
            best = (score, item)
    return best[1] if best else None


def score_spillover_candidates(
    source_items: list[GoogleTrendsTermData],
    target_items: list[GoogleTrendsTermData],
    source_geo: str,
    target_geo: str,
    limit: int = 8,
) -> list[dict[str, Any]]:
    """
    Deterministic spillover scoring over real BigQuery Google Trends data:
    Surfaces terms with high velocity/rank in `source_geo` that have untapped
    commercial headroom in `target_geo`, weighted by the composite commercial multiplier.
    """
    mult_info = compute_commercial_multiplier(source_geo, target_geo)
    multiplier = mult_info["composite_multiplier"]

    candidates: list[dict[str, Any]] = []
    for src in source_items:
        src_latest = src.weekly_interest[-1]["score"] if src.weekly_interest else 0
        if src_latest <= 0 and not src.rising_percent_gain:
            continue

        tgt = _find_target_match(src.term, target_items)
        tgt_latest = tgt.weekly_interest[-1]["score"] if (tgt and tgt.weekly_interest) else 0

        # Headroom: 1.0 when not yet saturated in target; lower when target already >= source
        headroom = max(0.15, (100 - tgt_latest) / 100.0)
        gain_factor = min((src.rising_percent_gain or 100) / 250.0, 2.5)
        source_strength = (src_latest / 100.0) * 0.6 + gain_factor * 0.4

        opportunity_score = round(min(99.0, source_strength * headroom * multiplier * 35.0), 1)

        # Merge 13-week curves for dual-market chart
        src_map = {p["week"]: int(p["score"]) for p in src.weekly_interest[-13:]}
        tgt_map = {p["week"]: int(p["score"]) for p in (tgt.weekly_interest[-13:] if tgt else [])}
        all_weeks = sorted(set(src_map.keys()) | set(tgt_map.keys()))
        dual_series = [
            {
                "week": w,
                "source_score": src_map.get(w, 0),
                "target_score": tgt_map.get(w, 0),
            }
            for w in all_weeks
        ]

        candidates.append(
            {
                "term": src.term,
                "source_geo": source_geo.upper(),
                "target_geo": target_geo.upper(),
                "source_score": src_latest,
                "source_rank": src.latest_rank,
                "source_percent_gain": src.rising_percent_gain,
                "source_subregions": src.subregion_interest[:3],
                "target_score": tgt_latest,
                "target_rank": tgt.latest_rank if tgt else None,
                "target_subregions": tgt.subregion_interest[:3] if tgt else [],
                "opportunity_score": opportunity_score,
                "commercial_multiplier": multiplier,
                "dual_series": dual_series,
                "spillover_verdict": "HIGH_OPPORTUNITY" if opportunity_score >= 60 else "MONITOR",
                "commercial_brief": "",
                "flagship_rollout": "",
            }
        )

    candidates.sort(key=lambda c: (-c["opportunity_score"], -(c["source_percent_gain"] or 0)))
    return candidates[:limit]


async def _enrich_with_gemini_briefs(
    candidates: list[dict[str, Any]],
    multiplier_info: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """
    Feed each play's OWN real BigQuery cross-market metrics + Primark store/GDP/population
    profile into Gemini for plain-English buyer spillover & flagship rollout advice.
    """
    if not candidates:
        return []

    compact = []
    for c in candidates:
        prof = c.get("market_profile") or multiplier_info or compute_commercial_multiplier(c["source_geo"], c["target_geo"])
        src = prof["source"]
        tgt = prof["target"]
        compact.append(
            {
                "term": c["term"],
                "leading_market": f"{src['name']} ({src['stores']} stores, GDP/cap ${src['gdp_per_capita_usd']:,})",
                "target_market": f"{tgt['name']} ({tgt['stores']} stores, GDP/cap ${tgt['gdp_per_capita_usd']:,})",
                "target_flagships": tgt["flagships"],
                "google_search_surge_pct": c.get("source_percent_gain"),
                "leading_rank": c.get("source_rank"),
                "target_current_index_0_to_100": c["target_score"],
                "revenue_impact_multiplier": prof["composite_multiplier"],
            }
        )

    prompt = (
        "You are a Senior Merchandising Strategist for Primark (2-week idea-to-shop apparel pipeline).\n"
        "For each cross-market opportunity below:\n"
        "1. Judge if it is genuinely wearable/licensable for Primark ('HIGH_OPPORTUNITY', 'MONITOR', or 'LOCAL_ONLY' — "
        "mark media publishers like 'nme', news outlets, sports fixtures, or non-merch terms as 'LOCAL_ONLY').\n"
        "2. Write a plain-English 2-sentence buyer rationale using ONLY the exact leading_market and target_market shown "
        "for that item. NEVER confuse countries, and NEVER use internal jargon like 'source score', 'target score', "
        "'opportunity index', or 'composite multiplier'. Explain clearly why stocking the target market's flagships makes commercial sense.\n"
        "3. Recommend specific flagship stores from target_flagships for a fast 2-week test drop.\n\n"
        f"Opportunities: {json.dumps(compact, indent=2)}\n\n"
        'Return JSON only: {"analyses": [{"term": "...", "verdict": "HIGH_OPPORTUNITY|MONITOR|LOCAL_ONLY", '
        '"commercial_brief": "...", "flagship_rollout": "..."}]}'
    )

    try:
        raw = await asyncio.to_thread(llm.complete, prompt, fast=False)
        parsed = json.loads(raw)
        by_term = {a["term"].lower(): a for a in parsed.get("analyses", []) if isinstance(a, dict) and a.get("term")}
        enriched: list[dict[str, Any]] = []
        for c in candidates:
            a = by_term.get(c["term"].lower())
            if a:
                verdict = a.get("verdict", c["spillover_verdict"])
                if verdict in ("HIGH_OPPORTUNITY", "MONITOR", "LOCAL_ONLY"):
                    c["spillover_verdict"] = verdict
                c["commercial_brief"] = a.get("commercial_brief", "")
                c["flagship_rollout"] = a.get("flagship_rollout", "")
            enriched.append(c)
        order = {"HIGH_OPPORTUNITY": 0, "MONITOR": 1, "LOCAL_ONLY": 2}
        enriched.sort(key=lambda x: (order.get(x["spillover_verdict"], 1), -x["opportunity_score"]))
        return enriched
    except Exception as e:
        logger.warning("Gemini cross-market brief failed: %s", e)
        return candidates


_FIXTURE_RE = re.compile(r"\b(vs\.?|v\.|fc|united|city|town|athletic|real sociedad|bayern|dortmund|chelsea|arsenal|palace|ipswich|coventry|newcastle|man utd)\b|\s[–-]\s", re.IGNORECASE)


def filter_obvious_noise(items: list[GoogleTrendsTermData]) -> list[GoogleTrendsTermData]:
    """Deterministically drop obvious sports match fixtures and single-word noise before LLM scoring."""
    clean: list[GoogleTrendsTermData] = []
    for item in items:
        t = item.term.strip()
        if len(t) < 3 or _FIXTURE_RE.search(t):
            continue
        clean.append(item)
    return clean


async def filter_commercial_merch_terms(items: list[GoogleTrendsTermData]) -> list[GoogleTrendsTermData]:
    """
    Pre-filter raw BigQuery Google Trends terms through Gemini BEFORE spillover scoring
    so sports fixtures, random news, and non-wearable searches (e.g. 'plotz', 'parcells')
    never clutter the buyer's Cross-Market Plays view.
    """
    pre_filtered = filter_obvious_noise(items)
    if not pre_filtered:
        return []

    unique_terms = list(dict.fromkeys(i.term for i in pre_filtered))[:60]
    cache_key = f"commercial_merch_filter_v1:{hash(tuple(unique_terms))}"
    cached = cache_get(cache_key)
    if cached is not None:
        allowed_set = set(cached)
        return [i for i in pre_filtered if i.term.lower() in allowed_set]

    prompt = (
        "You are a Primark Licensing & Merchandising Buyer (2-week idea-to-shop apparel pipeline).\n"
        "From the Google Trends search terms below, keep ONLY subjects with genuine wearable apparel, "
        "accessories, homeware, or licensed fan-merch potential (Music artists/bands/tours, Film/TV/Gaming/Anime IPs, "
        "Iconic Sport-Fashion athletes/events, Wearable youth aesthetics).\n\n"
        "STRICTLY REJECT: football/sports match fixtures, random news headlines, politicians, deceased actors/obituaries "
        "(unless iconic pop-culture IP), weather, stock/finance, local retail/delivery typos, generic utilities.\n\n"
        f"Terms: {json.dumps(unique_terms)}\n\n"
        'Return JSON array of ONLY the approved terms verbatim: ["Term 1", ...]'
    )
    try:
        raw = await asyncio.to_thread(llm.complete, prompt, fast=True)
        approved = [str(x).strip().lower() for x in json.loads(raw) if isinstance(x, str)]
        cache_set(cache_key, approved, ttl_seconds=43200)
        allowed_set = set(approved)
        return [i for i in pre_filtered if i.term.lower() in allowed_set]
    except Exception as e:
        logger.warning("Commercial merch pre-filter failed: %s", e)
        return pre_filtered


async def compare_markets(source_geo: str = "ES", target_geo: str = "GB") -> dict[str, Any]:
    src_code = source_geo.upper()
    tgt_code = target_geo.upper()
    cache_key = f"market_compare_v2:{src_code}:{tgt_code}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    multiplier_info = compute_commercial_multiplier(src_code, tgt_code)
    snapshot = await get_trends_snapshot([src_code, tgt_code], weeks_back=13)
    src_raw = [item for item in snapshot if item.geo == src_code]
    tgt_items = [item for item in snapshot if item.geo == tgt_code]

    # Pre-filter source terms to commercial Primark merch candidates BEFORE scoring
    src_items = await filter_commercial_merch_terms(src_raw)
    candidates = score_spillover_candidates(src_items, tgt_items, src_code, tgt_code, limit=6)
    analyzed = await _enrich_with_gemini_briefs(candidates, multiplier_info)
    # Hide LOCAL_ONLY non-merch items from the buyer view
    commercial = [c for c in analyzed if c.get("spillover_verdict") != "LOCAL_ONLY"]

    result = {
        "source_geo": src_code,
        "target_geo": tgt_code,
        "market_profile": multiplier_info,
        "opportunities": commercial,
        "total_source_terms": len(src_items),
        "total_target_terms": len(tgt_items),
    }
    cache_set(cache_key, result, ttl_seconds=_COMPARE_CACHE_TTL)
    return result


async def proactive_cross_market_plays(limit: int = 6) -> dict[str, Any]:
    """
    Proactively scan all 8 Primark markets and surface the highest-revenue commercial
    spillover plays — telling buyers automatically WHAT matters more, WHERE, and WHY
    without forcing them to manually pick two countries.
    """
    cache_key = f"proactive_plays_v2:{limit}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    all_geos = list(PRIMARK_MARKET_PROFILES.keys())
    snapshot = await get_trends_snapshot(all_geos, weeks_back=13)
    commercial_snapshot = await filter_commercial_merch_terms(snapshot)

    by_geo: dict[str, list[GoogleTrendsTermData]] = {g: [] for g in all_geos}
    for item in commercial_snapshot:
        if item.geo in by_geo:
            by_geo[item.geo].append(item)

    # High-value revenue corridors: EU/US leading signals -> UK (195 stores) & Core EU flagships
    corridors = [
        ("ES", "GB"),
        ("IT", "GB"),
        ("US", "GB"),
        ("FR", "GB"),
        ("DE", "GB"),
        ("GB", "ES"),
        ("US", "ES"),
    ]

    all_plays: list[dict[str, Any]] = []
    seen_terms: set[str] = set()
    for src_g, tgt_g in corridors:
        if not by_geo.get(src_g):
            continue
        mult = compute_commercial_multiplier(src_g, tgt_g)
        cands = score_spillover_candidates(by_geo[src_g], by_geo.get(tgt_g, []), src_g, tgt_g, limit=3)
        for c in cands:
            tl = c["term"].lower()
            if tl in seen_terms:
                continue
            seen_terms.add(tl)
            src_prof = mult["source"]
            tgt_prof = mult["target"]
            c["where_breaking"] = (
                f"Surging in {src_prof['name']}"
                + (f" (+{c['source_percent_gain']:,}%)" if c.get("source_percent_gain") else "")
                + (f", Rank #{c['source_rank']}" if c.get("source_rank") else "")
            )
            c["where_to_stock_first"] = f"{tgt_prof['name']} — {', '.join(tgt_prof['flagships'][:2])}"
            c["why_it_matters_here"] = (
                f"{tgt_prof['name']} has {tgt_prof['stores']} stores vs {src_prof['stores']} in {src_prof['name']} "
                f"({mult['store_ratio']}× footprint, {mult['gdp_ratio']}× GDP/capita = {mult['composite_multiplier']}× commercial impact). "
                f"Early 2-week drop captures margin before target market saturates (current target index: {c['target_score']}/100)."
            )
            c["market_profile"] = mult
            all_plays.append(c)

    all_plays.sort(key=lambda x: (-x["opportunity_score"], -(x.get("source_percent_gain") or 0)))
    top_plays = all_plays[:limit]

    # Enrich top proactive plays using each play's own source/target market profile
    if top_plays:
        top_plays = await _enrich_with_gemini_briefs(top_plays, None)
        top_plays = [p for p in top_plays if p.get("spillover_verdict") != "LOCAL_ONLY"]

    res = {
        "plays": top_plays,
        "markets_scanned": len(all_geos),
        "commercial_signals_evaluated": len(commercial_snapshot),
    }
    cache_set(cache_key, res, ttl_seconds=_COMPARE_CACHE_TTL)
    return res
