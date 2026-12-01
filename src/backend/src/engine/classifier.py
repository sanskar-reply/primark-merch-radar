import asyncio
import json
import logging
import re
import unicodedata

from rapidfuzz import fuzz

from src.engine import llm
from src.models.trend import RawSignal, TrendSource

logger = logging.getLogger(__name__)

_CONFIDENCE_WEIGHTS = {
    TrendSource.GOOGLE: 3,
    TrendSource.YOUTUBE: 2,
    TrendSource.X: 3,  # oracle-derived — high weight as it's curated by the LLM
    TrendSource.INSTAGRAM: 2,
    TrendSource.TIKTOK: 2,
}
_FUZZY_MERGE_THRESHOLD = 85


def _normalise(text: str) -> str:
    text = unicodedata.normalize("NFKD", text)
    text = text.encode("ascii", "ignore").decode("ascii")
    text = text.lower()
    text = re.sub(r"[^a-z0-9 ]", "", text)
    noise = [
        "official",
        "vevo",
        "music",
        "mv",
        "lyrics",
        "ft",
        "feat",
        "records",
        "entertainment",
        "tv",
        "hd",
        "4k",
    ]
    for word in noise:
        text = re.sub(rf"\b{word}\b", "", text)
    return text.strip()


def _merge_signals(
    signals: list[RawSignal],
) -> list[tuple[str, list[TrendSource], int, list[str]]]:
    """Deduplicate signals by fuzzy name matching. Returns (canonical_name, sources, confidence, regions)."""
    groups: list[tuple[str, list[TrendSource], int, list[str]]] = []

    for signal in signals:
        normalised = _normalise(signal.raw_text)
        if not normalised:
            continue

        matched = False
        for i, (canonical, sources, conf, regions) in enumerate(groups):
            if fuzz.token_sort_ratio(normalised, canonical) >= _FUZZY_MERGE_THRESHOLD:
                if signal.source not in sources:
                    sources.append(signal.source)
                if signal.geo and signal.geo not in regions:
                    regions.append(signal.geo)
                weight = _CONFIDENCE_WEIGHTS.get(signal.source, 1)
                groups[i] = (canonical, sources, conf + weight, regions)
                matched = True
                break

        if not matched:
            weight = _CONFIDENCE_WEIGHTS.get(signal.source, 1)
            groups.append((normalised, [signal.source], weight, [signal.geo] if signal.geo else []))

    return sorted(groups, key=lambda x: x[2], reverse=True)


async def classify_music_artists(
    raw_signals: list[RawSignal],
    max_results: int = 20,
) -> list[tuple[str, str, list[TrendSource], list[str]]]:
    """
    Returns list of (canonical_display_name, slug, sources, regions) for music/culture trends only.
    """
    if not raw_signals:
        return []

    # First deduplicate
    merged = _merge_signals(raw_signals)

    # Oracle items (TrendSource.X) are curated by the LLM and must always reach
    # the classifier — they have only one signal so score low vs. multi-region
    # Google Trends terms, but they represent the highest-quality candidates.
    oracle_items = [g for g in merged if TrendSource.X in g[1]]
    non_oracle = [g for g in merged if TrendSource.X not in g[1]]
    filler_slots = max(0, 60 - len(oracle_items))
    top_merged = oracle_items + non_oracle[:filler_slots]

    # Classify in batches of 25 in parallel (asyncio.to_thread) for ~3x faster Refresh
    _CLASSIFY_BATCH = 25
    batches = [
        top_merged[i : i + _CLASSIFY_BATCH]
        for i in range(0, len(top_merged), _CLASSIFY_BATCH)
    ]

    async def _classify_one_batch(batch: list) -> list[str]:
        names_for_llm = [name for name, _, _, _ in batch]
        prompt = (
            "You are a trend analyst for Primark, a UK high-street retailer targeting 16–40 year olds.\n\n"
            "From the list below, identify items that would resonate as licensed or inspired merchandise "
            "at a mainstream high-street retailer — things Gen Z and Millennials would wear or buy.\n\n"
            "INCLUDE:\n"
            "- Music artists, bands, DJs, and musical acts with a fan following\n"
            "- Aesthetic or lifestyle movements with clear wearability "
            '(e.g. "brat summer", "gorpcore", "indie sleaze", "Y2K revival", "blokecore")\n'
            "- Festivals, concerts, or cultural events with strong visual/outfit identity\n"
            "- K-pop, J-pop, or global acts with active fan communities\n"
            "- Film, TV, anime, or gaming moments crossing into streetwear or fan culture\n"
            "- Sport × culture crossovers with streetwear appeal (e.g. Jude Bellingham, F1 paddock)\n"
            "- Cultural moments where people are already making or buying fan merchandise\n\n"
            "EXCLUDE: food brands, politicians, generic news, pure sports match fixtures "
            "with no fashion angle, unrelated TV with no merch demand.\n\n"
            "For each item identified, return its properly capitalised canonical name.\n\n"
            f"Input list: {json.dumps(names_for_llm)}\n\n"
            "Return a JSON array of canonical names only (no explanations):\n"
            '["Name 1", "Name 2", ...]\n\n'
            "If no items qualify, return: []"
        )
        try:
            raw = await asyncio.to_thread(llm.complete, prompt, fast=True)
            return json.loads(raw)
        except Exception as e:
            logger.error("LLM classification batch failed: %s", e)
            return []

    batch_results = await asyncio.gather(*[_classify_one_batch(b) for b in batches])
    classified_names: list[str] = [n for sub in batch_results for n in sub]

    classified_lower = {n.lower() for n in classified_names}

    results: list[tuple[str, str, list[TrendSource], list[str]]] = []
    for canonical, sources, _, regions in top_merged:
        if canonical in classified_lower or any(
            fuzz.token_sort_ratio(canonical, c.lower()) >= _FUZZY_MERGE_THRESHOLD for c in classified_lower
        ):
            display_name = next(
                (n for n in classified_names if n.lower() == canonical),
                canonical.title(),
            )
            slug = re.sub(r"[^a-z0-9]+", "_", canonical).strip("_")
            results.append((display_name, slug, sources, regions))
            if len(results) >= max_results:
                break

    if not results:
        logger.warning("Classification returned no results — falling back to top merged")
        return [
            (name.title(), re.sub(r"[^a-z0-9]+", "_", name).strip("_"), sources, regions)
            for name, sources, _, regions in top_merged[:max_results]
        ]

    return results


async def generate_related_queries_batch(
    names: list[str],
) -> dict[str, dict[str, list[str]]]:
    """
    Batch-generate related search queries for a list of trend names.
    Processes in chunks of 10 to avoid output token truncation.
    Returns {name_lower: {"rising": [...], "top": [...]}}
    """
    if not names:
        return {}

    _CHUNK = 10
    chunks = [names[i : i + _CHUNK] for i in range(0, len(names), _CHUNK)]

    async def _run_chunk(idx: int, chunk: list[str]) -> dict[str, dict[str, list[str]]]:
        prompt = f"""You are a trend analyst for a UK high-street retailer.
For each music/culture trend below, list the top search queries people associate with it.

Return JSON in this exact format:
{{
  "trends": [
    {{
      "name": "Exact Name",
      "rising": ["query rising in interest", ...],
      "top": ["most searched related query", ...]
    }}
  ]
}}

Each trend should have 3-6 rising queries and 3-6 top queries.
Rising queries: things people are newly searching (merch, tour dates, collabs, aesthetics).
Top queries: the most common/established searches for this trend.

Trends: {json.dumps(chunk)}"""
        out: dict[str, dict[str, list[str]]] = {}
        try:
            raw = await asyncio.to_thread(llm.complete, prompt, fast=True)
            data = json.loads(raw)
            for entry in data.get("trends", []):
                key = entry.get("name", "").lower()
                if key:
                    out[key] = {
                        "rising": entry.get("rising", []),
                        "top": entry.get("top", []),
                    }
        except Exception as e:
            logger.warning("Related queries chunk %d failed: %s", idx, e)
        return out

    chunk_maps = await asyncio.gather(*[_run_chunk(i, c) for i, c in enumerate(chunks)])
    result: dict[str, dict[str, list[str]]] = {}
    for m in chunk_maps:
        result.update(m)

    return result


async def generate_summaries(trends_data: list[dict]) -> dict[str, str]:
    """
    Batch generate one-paragraph summaries for all trends.
    Returns {trend_id: summary_text}.
    """
    if not trends_data:
        return {}

    trends_summary_input = [
        {
            "id": t["id"],
            "name": t["name"],
            "recommendation": t["recommendation"],
            "slope_4w": round(t["slope_4w"], 1),
            "related_queries_rising": t["related_queries_rising"][:5],
            "cluster": t["cluster"],
        }
        for t in trends_data
    ]

    prompt = f"""You are a trend analyst for Primark, a UK high-street retailer.

Write a brief 2-sentence buyer-focused summary for each trend below.
Trends may be artists, festivals, or aesthetic/lifestyle movements.
Focus on: what the trend represents, what merch/product opportunities exist, and the trajectory direction.
Be specific and actionable. Avoid generic phrases.

Trends: {json.dumps(trends_summary_input, indent=2)}

Return JSON only:
{{"summaries": [{{"id": "trend_id", "summary": "2-sentence summary"}}]}}"""

    try:
        raw = llm.complete(prompt, fast=False)
        data = json.loads(raw)
        return {s["id"]: s["summary"] for s in data.get("summaries", [])}

    except Exception as e:
        logger.error("Summary generation failed: %s", e)
        return {t["id"]: "" for t in trends_data}
