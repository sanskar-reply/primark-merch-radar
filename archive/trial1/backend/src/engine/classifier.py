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
    top_merged = merged[:50]  # send top 50 for classification

    # Classify in batches of 25 to avoid truncating output tokens
    _CLASSIFY_BATCH = 25
    classified_names: list[str] = []
    for batch_start in range(0, len(top_merged), _CLASSIFY_BATCH):
        batch = top_merged[batch_start : batch_start + _CLASSIFY_BATCH]
        names_for_llm = [name for name, _, _, _ in batch]

        prompt = f"""You are a music and youth culture trend analyst for a UK high-street retailer.

From the list below, identify items that are relevant to music culture and would drive merchandise demand.
Include:
- Music artists, bands, DJs, and musical acts
- Music festivals and events (e.g. Glastonbury, Coachella, Reading Festival)
- Music-adjacent lifestyle trends with clear merch potential (e.g. "cottagecore", "brat summer", "hyperpop aesthetic")
- Cultural moments tied to music (e.g. a viral tour, a genre resurgence)

Exclude: pure sports, politics, unrelated TV shows, food brands, general news with no music/lifestyle angle.

For each item identified, return its properly capitalised canonical name.

Input list: {json.dumps(names_for_llm)}

Return a JSON array of canonical names only (no explanations):
["Name 1", "Name 2", ...]

If no items qualify, return: []"""

        try:
            raw = llm.complete(prompt, fast=True)
            classified_names.extend(json.loads(raw))
        except Exception as e:
            logger.error("LLM classification batch failed: %s", e)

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

    result: dict[str, dict[str, list[str]]] = {}
    _CHUNK = 10

    for i in range(0, len(names), _CHUNK):
        chunk = names[i : i + _CHUNK]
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

        try:
            raw = llm.complete(prompt, fast=True)
            data = json.loads(raw)
            for entry in data.get("trends", []):
                key = entry.get("name", "").lower()
                if key:
                    result[key] = {
                        "rising": entry.get("rising", []),
                        "top": entry.get("top", []),
                    }
        except Exception as e:
            logger.warning("Related queries chunk %d failed: %s", i // _CHUNK, e)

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
