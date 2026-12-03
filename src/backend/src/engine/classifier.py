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
    TrendSource.X: 3,  # editorial press / web oracle signal
    TrendSource.INSTAGRAM: 2,
    TrendSource.TIKTOK: 2,
}
_FUZZY_MERGE_THRESHOLD = 85
_VALID_VERTICALS = {"Music", "Sport × Culture", "Film & Gaming", "Aesthetics"}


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
    max_results: int = 24,
    demographic: str = "all",
) -> list[tuple[str, str, list[TrendSource], list[str], str]]:
    """
    Deduplicate and classify commercial Primark merch candidates across all 4 verticals.
    Returns list of (canonical_display_name, slug, sources, regions, vertical).
    """
    if not raw_signals:
        return []

    merged = _merge_signals(raw_signals)

    oracle_items = [g for g in merged if TrendSource.X in g[1]]
    non_oracle = [g for g in merged if TrendSource.X not in g[1]]
    filler_slots = max(0, 65 - len(oracle_items))
    top_merged = oracle_items + non_oracle[:filler_slots]

    _CLASSIFY_BATCH = 25
    batches = [top_merged[i : i + _CLASSIFY_BATCH] for i in range(0, len(top_merged), _CLASSIFY_BATCH)]

    demo_context = {
        "all": "Gen Z (15–25), Millennials (26–40), and Kids & Family",
        "gen_z": "Gen Z (15–25)",
        "millennial": "Millennials (26–40)",
        "kids_family": "Kids & Family (ages 4–14 & parents)",
    }.get(demographic, "Gen Z, Millennials, and Kids & Family")

    async def _classify_one_batch(batch: list) -> list[dict[str, str]]:
        names_for_llm = [name for name, _, _, _ in batch]
        prompt = (
            f"You are a buying and licensing trend analyst for Primark, targeting {demo_context}.\n\n"
            "From the list below, select items with genuine licensed or fashion-inspired merchandise potential "
            "and assign each to ONE of Primark's 4 verticals:\n"
            '- "Music": artists, bands, DJs, K-pop/Latin/local acts, tours, music festivals\n'
            '- "Sport × Culture": iconic athletes & sport-streetwear crossovers (e.g. F1 paddock, football/tennis icons, blokecore)\n'
            '- "Film & Gaming": films, TV series, anime, video games, family/kids franchises with fan apparel demand\n'
            '- "Aesthetics": wearable youth/lifestyle fashion movements (e.g. gorpcore, indie sleaze, Y2K, cottagecore)\n\n'
            "EXCLUDE: food brands, politicians, generic news, raw sports match fixtures ('Team A vs Team B'), "
            "unlicensable celebrity tabloid gossip (weddings, pregnancies, divorces).\n\n"
            f"Input list: {json.dumps(names_for_llm)}\n\n"
            "Return a JSON array of objects only:\n"
            '[{"name": "Canonical English Name", "vertical": "Music|Sport × Culture|Film & Gaming|Aesthetics"}]\n\n'
            "If no items qualify, return: []"
        )
        try:
            raw = await asyncio.to_thread(llm.complete, prompt, fast=True)
            parsed = json.loads(raw)
            out: list[dict[str, str]] = []
            for item in parsed:
                if isinstance(item, dict) and item.get("name"):
                    vert = item.get("vertical", "Music")
                    if vert not in _VALID_VERTICALS:
                        vert = "Music"
                    out.append({"name": str(item["name"]).strip(), "vertical": vert})
                elif isinstance(item, str) and item.strip():
                    out.append({"name": item.strip(), "vertical": "Music"})
            return out
        except Exception as e:
            logger.error("LLM classification batch failed: %s", e)
            return []

    batch_results = await asyncio.gather(*[_classify_one_batch(b) for b in batches])
    classified_items: list[dict[str, str]] = [item for sub in batch_results for item in sub]

    # Balance candidates across markets so no single country starves the UK/EU dropdowns
    max_per_primary_region = max(4, max_results // 4)
    region_counts: dict[str, int] = {}
    results: list[tuple[str, str, list[TrendSource], list[str], str]] = []
    overflow: list[tuple[str, str, list[TrendSource], list[str], str]] = []

    for canonical, sources, _, regions in top_merged:
        matched_item = next(
            (
                item
                for item in classified_items
                if item["name"].lower() == canonical
                or fuzz.token_sort_ratio(canonical, item["name"].lower()) >= _FUZZY_MERGE_THRESHOLD
            ),
            None,
        )
        if matched_item:
            display_name = matched_item["name"]
            vertical = matched_item["vertical"]
            slug = re.sub(r"[^a-z0-9]+", "_", canonical).strip("_")
            primary_geo = regions[0] if regions else "GB"
            entry = (display_name, slug, sources, regions, vertical)
            if region_counts.get(primary_geo, 0) < max_per_primary_region:
                results.append(entry)
                region_counts[primary_geo] = region_counts.get(primary_geo, 0) + 1
            else:
                overflow.append(entry)
            if len(results) >= max_results:
                break

    if len(results) < max_results and overflow:
        results.extend(overflow[: max_results - len(results)])

    if not results:
        logger.warning("Classification returned no results — falling back to top merged")
        return [
            (name.title(), re.sub(r"[^a-z0-9]+", "_", name).strip("_"), sources, regions, "Music")
            for name, sources, _, regions in top_merged[:max_results]
        ]

    return results


async def generate_summaries(trends_data: list[dict]) -> dict[str, str]:
    """
    Batch generate data-grounded 2-sentence buyer summaries for all trends.
    Cites real BigQuery Google Trends metrics & YouTube 13w velocity where available.
    Returns {trend_id: summary_text}.
    """
    if not trends_data:
        return {}

    trends_summary_input = [
        {
            "id": t["id"],
            "name": t["name"],
            "vertical": t.get("vertical", "Music"),
            "recommendation": t["recommendation"],
            "data_completeness": t.get("data_completeness", "insufficient"),
            "slope_4w": round(t["slope_4w"], 1),
            "google_trends_percent_gain": t.get("google_trends_percent_gain"),
            "google_trends_rank": t.get("google_trends_rank"),
            "top_subregions": t.get("top_subregions", [])[:3],
            "youtube_13w_videos": t.get("youtube_13w_videos", 0),
            "cluster": t["cluster"],
            "regions": t.get("regions", []),
        }
        for t in trends_data
    ]

    prompt = f"""You are a commercial buying analyst for Primark (UK/EU/US high-street retailer with a 2-week idea-to-shop production pipeline).

Write a concise, plain-English 2-sentence buyer brief for each trend below.
- Sentence 1: Explain the commercial momentum in plain buyer language (e.g. "Search interest jumped +2,900% in Germany" or "Strong 13-week YouTube momentum across the UK"). NEVER use data-science jargon like "slope" or "4-week slope". If `data_completeness` is "insufficient", note that historical velocity is still emerging.
- Sentence 2: Recommend concrete Primark 2-week drop items (e.g. graphic tees, hoodies, accessories, kidswear, homeware).

Trends: {json.dumps(trends_summary_input, indent=2)}

Return JSON only:
{{"summaries": [{{"id": "trend_id", "summary": "2-sentence grounded buyer summary"}}]}}"""

    try:
        raw = await asyncio.to_thread(llm.complete, prompt, fast=False)
        data = json.loads(raw)
        return {s["id"]: s["summary"] for s in data.get("summaries", [])}
    except Exception as e:
        logger.error("Summary generation failed: %s", e)
        return {t["id"]: "" for t in trends_data}
