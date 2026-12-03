"""
Unified 4-vertical Primark Watch.it discovery oracle:
  - Music
  - Sport × Culture
  - Film & Gaming
  - Aesthetics

Wires `demographic` (all | gen_z | millennial | kids_family) and `days` (7 | 30 | 90)
directly into the prompts and removes unlicensable tabloid personal gossip.
"""

import asyncio
import json
import logging
from datetime import datetime, timezone

from src.cache import cache_get, cache_set
from src.engine import llm

logger = logging.getLogger(__name__)

_REGION_NAMES = {
    "GB": "United Kingdom",
    "IE": "Ireland",
    "ES": "Spain",
    "FR": "France",
    "DE": "Germany",
    "US": "United States",
    "IT": "Italy",
    "PL": "Poland",
    "NL": "Netherlands",
}

_REGION_LANGS = {
    "GB": "English",
    "IE": "English",
    "US": "English",
    "ES": "Spanish",
    "FR": "French",
    "DE": "German",
    "IT": "Italian",
    "PL": "Polish",
    "NL": "English",
}

_DEMOGRAPHIC_LABELS = {
    "all": "All Primark shoppers (Gen Z 15–25, Millennials 26–40, and Kids & Family)",
    "gen_z": "Gen Z (ages 15–25: streetwear, graphic tees, viral artists, anime/gaming, youth aesthetics)",
    "millennial": "Millennials (ages 26–40: nostalgia revivals, heritage bands, prestige TV/film, elevated sport-lifestyle)",
    "kids_family": "Kids & Family (ages 4–14 & parents: animated films, family gaming franchises, Minecraft/Roblox, Disney/Pixar/Nintendo/Sanrio characters)",
}


def _demographic_guidance(demographic: str) -> str:
    return _DEMOGRAPHIC_LABELS.get(demographic, _DEMOGRAPHIC_LABELS["all"])


def _build_regional_prompt(
    geo: str,
    charts_section: str,
    trends_section: str,
    demographic: str = "all",
    days: int = 90,
) -> str:
    country = _REGION_NAMES.get(geo, geo)
    lang = _REGION_LANGS.get(geo, "English")
    demo_desc = _demographic_guidance(demographic)
    lang_note = f"Analyse local {lang} terms accurately, and return canonical display names in English." if lang != "English" else "Return canonical display names in English."

    return (
        f"You are a commercial buying and licensing trend analyst for Primark in {country} ({geo}).\n"
        f"Target shopper segment: {demo_desc}.\n"
        f"Time horizon: signals gaining traction over the past {days} days.\n\n"
        f"{charts_section}"
        f"{trends_section}\n\n"
        "From the real market signals above, identify licensable or fashion-inspired trends with genuine "
        "Primark apparel, accessories, or homeware demand across our 4 core verticals:\n"
        "- Music: charting/touring artists, bands, K-pop/Latin/local acts, music festivals with strong outfit identity\n"
        "- Sport × Culture: iconic athletes, F1 paddock, football/tennis streetwear crossovers, blokecore\n"
        "- Film & Gaming: films, TV series, anime, video games, or family franchises driving fan apparel\n"
        "- Aesthetics: wearable fashion/lifestyle movements (e.g. gorpcore, indie sleaze, Y2K, cottagecore)\n\n"
        "EXCLUDE: raw match scores/fixtures ('Team A vs Team B'), politicians, unlicensable celebrity tabloid gossip "
        "(weddings, pregnancies, divorces), financial/crypto news, generic groceries, weather.\n\n"
        f"{lang_note}\n"
        "Return JSON array only:\n"
        '[{"name": "Canonical English Name", "geo": "' + geo + '", '
        '"vertical": "Music|Sport × Culture|Film & Gaming|Aesthetics", '
        '"type": "artist|aesthetic|event|franchise|athlete"}]\n\n'
        "Return [] if nothing qualifies."
    )


async def extract_music_keywords(
    raw_posts: list[dict],
    demographic: str = "all",
    days: int = 90,
) -> list[tuple[str, str]]:
    """
    Editorial press RSS oracle — extracts commercially wearable trends across all 4 Primark verticals.
    Returns (canonical_name, "GB") tuples.
    """
    if not raw_posts:
        return []

    cache_key = f"keyword_oracle_v2:{demographic}:{days}:{hash(str([p['text'][:40] for p in raw_posts[:10]]))}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    posts_for_llm = [{"text": p["text"][:280]} for p in raw_posts[:40]]
    demo_desc = _demographic_guidance(demographic)

    prompt = (
        "You are a buying and licensing trend analyst for Primark (UK & EU high-street retailer).\n"
        f"Target shopper segment: {demo_desc}.\n"
        f"Focus on commercial trends building over the past {days} days.\n\n"
        "Analyse the editorial press headlines below and extract subjects with genuine licensed or "
        "fashion-inspired merchandise potential across all 4 verticals:\n"
        "- Music: artists, bands, tours, festivals with strong fan culture\n"
        "- Sport × Culture: iconic athletes & sport-streetwear crossovers\n"
        "- Film & Gaming: films, TV series, anime, gaming franchises with fan merch appeal\n"
        "- Aesthetics: wearable youth/lifestyle movements\n\n"
        "EXCLUDE: politics, generic news, unlicensable celebrity personal gossip (weddings/pregnancies/feuds), "
        "raw sports match fixtures, food brands.\n\n"
        f"Articles:\n{json.dumps(posts_for_llm, indent=2)}\n\n"
        "Return a JSON array of canonical English names, most commercially relevant first:\n"
        '["Name 1", "Name 2", ...]\n\n'
        "Return 5–18 names."
    )

    try:
        raw = llm.complete(prompt, fast=True)
        names: list[str] = json.loads(raw)
        keywords: list[tuple[str, str]] = [(name, "GB") for name in names if isinstance(name, str) and name.strip()]
        logger.info("Press RSS oracle extracted %d trends (GB)", len(keywords))
        cache_set(cache_key, keywords, ttl_seconds=3600)
        return keywords
    except Exception as e:
        logger.error("Press RSS keyword oracle failed: %s", e)
        return []


async def extract_regional_keywords(
    regional_terms: list[tuple[str, str]],
    chart_signals: list[dict] | None = None,
    demographic: str = "all",
    days: int = 90,
) -> list[tuple[str, str]]:
    """
    Per-region oracle over real BigQuery Google Trends + RSS + Apple Music charts.
    Returns (canonical_english_name, geo) tuples.
    """
    if not regional_terms and not chart_signals:
        return []

    trends_by_region: dict[str, list[str]] = {}
    for term, geo in regional_terms:
        trends_by_region.setdefault(geo.upper(), []).append(term)

    charts_by_region: dict[str, list[dict]] = {}
    for signal in chart_signals or []:
        geo = signal.get("geo", "GB").upper()
        charts_by_region.setdefault(geo, []).append(signal)

    all_regions = sorted(set(trends_by_region.keys()) | set(charts_by_region.keys()))
    if not all_regions:
        return []

    chart_hash = hash(str(chart_signals[:10] if chart_signals else []))
    cache_key = f"regional_oracle_v2:{demographic}:{days}:{hash(str(regional_terms[:25]))}:{chart_hash}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    async def _run_region(geo: str) -> list[tuple[str, str]]:
        seen_terms: set[str] = set()
        terms: list[str] = []
        for t in trends_by_region.get(geo, []):
            tl = t.lower()
            if tl not in seen_terms:
                seen_terms.add(tl)
                terms.append(t)
            if len(terms) >= 35:
                break

        charts = charts_by_region.get(geo, [])[:20]
        if not terms and not charts:
            return []

        charts_section = ""
        if charts:
            chart_lines = "\n".join(f"  #{c['chart_position']} {c['artist']} — {c.get('title', '')}" for c in charts)
            charts_section = f"Apple Music Top Charts ({geo}):\n{chart_lines}\n\n"

        trends_section = ""
        if terms:
            trends_section = f"Google Trends — real rising & top searches in {geo}:\n"
            trends_section += "\n".join(f"  - {t}" for t in terms)

        prompt = _build_regional_prompt(
            geo=geo,
            charts_section=charts_section,
            trends_section=trends_section,
            demographic=demographic,
            days=days,
        )

        try:
            raw = await asyncio.to_thread(llm.complete, prompt, fast=True)
            items: list[dict] = json.loads(raw)
            region_keywords = [
                (item["name"].strip(), item.get("geo", geo).upper())
                for item in items
                if isinstance(item, dict) and item.get("name")
            ]
            logger.info("Regional oracle (%s): %d trends", geo, len(region_keywords))
            return region_keywords
        except Exception as e:
            logger.error("Regional oracle failed for %s: %s", geo, e)
            return []

    region_batches = await asyncio.gather(*[_run_region(geo) for geo in all_regions])
    all_keywords: list[tuple[str, str]] = [kw for batch in region_batches for kw in batch]

    cache_set(cache_key, all_keywords, ttl_seconds=3600)
    return all_keywords


async def web_search_oracle_full(
    regions: list[str],
    demographic: str = "all",
    days: int = 90,
) -> list[dict]:
    """
    Live web research oracle using Gemini with Google Search grounding.
    Covers all 4 Primark verticals and honours demographic + time horizon.
    Cached for 1 hour.
    """
    today = datetime.now(tz=timezone.utc).strftime("%Y-%m-%d")
    clean_regions = sorted({r.upper() for r in regions})
    cache_key = f"web_oracle_v2:{today}:{demographic}:{days}:{'_'.join(clean_regions)}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    region_list = ", ".join(f"{r} ({_REGION_NAMES.get(r, r)})" for r in clean_regions)
    demo_desc = _demographic_guidance(demographic)
    approx_total = min(len(clean_regions) * 5, 30)

    discovery_prompt = (
        f"Today is {today}. You are a commercial buying and licensing trend analyst for Primark.\n"
        f"Target shopper segment: {demo_desc}.\n"
        f"Markets: {region_list}.\n"
        f"Lookback window: momentum over the last {days} days.\n\n"
        "Search the web RIGHT NOW for commercially viable, licensable or fashion-inspired trends "
        "across Primark's 4 core verticals:\n"
        "1. Music: touring/charting artists, K-pop/Latin/local acts, headline festival acts with visual merch identity\n"
        "2. Sport × Culture: iconic athletes, F1 paddock, football/tennis streetwear crossovers, blokecore\n"
        "3. Film & Gaming: major upcoming/current film, TV, anime, or gaming franchises with fan apparel demand\n"
        "4. Aesthetics: wearable fashion/lifestyle movements gaining mainstream high-street traction\n\n"
        "EXCLUDE: politics, generic news, unlicensable celebrity personal tabloid gossip "
        "(weddings, pregnancies, divorces, feuds), raw sports match fixtures, food brands.\n\n"
        "Do NOT limit to English-speaking markets — include local artists and regional cultural moments.\n\n"
        "Return JSON array only — names in English:\n"
        "[\n"
        "  {\n"
        '    "name": "Canonical English Name",\n'
        '    "geo": "XX",\n'
        '    "vertical": "Music|Sport × Culture|Film & Gaming|Aesthetics",\n'
        '    "type": "artist|aesthetic|event|franchise|athlete",\n'
        '    "momentum": "breaking|rising|peaked",\n'
        '    "why": "1-sentence commercial reason citing a specific release, tour, drop, or cultural signal",\n'
        '    "hashtags": ["#tag1", "#tag2"],\n'
        '    "search_keyword": "clean search term for Google Trends"\n'
        "  }\n"
        "]\n\n"
        f"Return approx {approx_total} items balanced across the requested markets and verticals."
    )

    valid_geos = set(clean_regions)

    def _parse_oracle_items(raw: str, source_label: str) -> list[dict]:
        try:
            items: list[dict] = json.loads(raw)
        except Exception as e:
            logger.error("Web search oracle %s JSON parse failed: %s", source_label, e)
            return []
        parsed: list[dict] = []
        for item in items:
            if not isinstance(item, dict):
                continue
            name = (item.get("name") or "").strip()
            geo = (item.get("geo") or clean_regions[0]).strip().upper()
            if not name:
                continue
            if geo not in valid_geos:
                geo = clean_regions[0]
            momentum = (item.get("momentum") or "rising").strip().lower()
            if momentum not in ("breaking", "rising", "peaked"):
                momentum = "rising"
            vertical = (item.get("vertical") or "Music").strip()
            if vertical not in ("Music", "Sport × Culture", "Film & Gaming", "Aesthetics"):
                vertical = "Music"
            parsed.append(
                {
                    "name": name,
                    "geo": geo,
                    "vertical": vertical,
                    "type": (item.get("type") or "artist").strip().lower(),
                    "momentum": momentum,
                    "why": (item.get("why") or "").strip(),
                    "hashtags": [h.strip() for h in (item.get("hashtags") or []) if isinstance(h, str) and h.strip()],
                    "search_keyword": (item.get("search_keyword") or name).strip(),
                    "sources": [source_label],
                }
            )
        return parsed

    try:
        raw_discovery = await asyncio.to_thread(llm.complete_with_search, discovery_prompt)
    except Exception as e:
        logger.error("Web search oracle failed: %s", e)
        return []

    results = _parse_oracle_items(raw_discovery, "web_search")
    logger.info("Web search oracle returned %d candidates across %s", len(results), clean_regions)
    cache_set(cache_key, results, ttl_seconds=3600)
    return results
