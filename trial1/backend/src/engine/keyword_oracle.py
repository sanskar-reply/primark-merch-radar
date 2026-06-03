import json
import logging

from src.cache import cache_get, cache_set
from src.engine import llm

logger = logging.getLogger(__name__)

# Prompt language and cultural context injected per region so the LLM
# thinks in the right cultural frame and isn't anglophone-biased.
_REGION_CONFIG = {
    "GB": {
        "language": "English",
        "prompt_lang": "English",
        "cultural_context": (
            "UK music market. Key scenes: UK drill, grime, indie, UK pop, Afrobeats UK crossover. "
            "Key festivals: Glastonbury, Reading/Leeds, Wireless, BST Hyde Park, Parklife, "
            "Mighty Hoopla, All Points East. Charts influenced by streaming + Radio 1."
        ),
    },
    "ES": {
        "language": "Spanish",
        "prompt_lang": "Spanish",
        "cultural_context": (
            "Mercado musical español. Escenas clave: reggaeton español, trap español, flamenco pop, "
            "electrónica Barcelona. Festivales: Primavera Sound, Mad Cool, BBK Live, Arenal Sound, "
            "FIB Benicàssim. Artistas locales relevantes: C. Tangana, Rosalía, Bad Gyal, Quevedo, "
            "Bizarrap. Influencia latinoamericana fuerte."
        ),
    },
    "FR": {
        "language": "French",
        "prompt_lang": "French",
        "cultural_context": (
            "Marché musical français. Scènes clés: rap français, variété française, électro, afrotrap. "
            "Festivals: Hellfest, Rock en Seine, Lollapalooza Paris, La Route du Rock, Francofolies. "
            "Artistes locaux pertinents: PNL, Jul, SCH, Aya Nakamura, Angèle, Pomme, Stromae. "
            "Influence belge et africaine francophone forte."
        ),
    },
    "PL": {
        "language": "Polish",
        "prompt_lang": "Polish",
        "cultural_context": (
            "Polski rynek muzyczny. Kluczowe sceny: polski rap/hip-hop, pop, indie, alternatywna. "
            "Festiwale: Opener Festival (Gdynia), OFF Festival (Katowice), Męskie Granie, Pol'and'Rock, "
            "Unsound (Kraków), Orange Warsaw Festival. "
            "Ważni artyści: Sanah, Dawid Podsiadło, Taco Hemingway, Quebonafide, Mata, "
            "Brodka, PRO8L3M, Young Leosia, Daria Zawiałow. "
            "Eurowizja zawsze istotna dla polskiej publiczności."
        ),
    },
}

_REGION_NAMES = {k: v["language"] for k, v in _REGION_CONFIG.items()}


async def extract_music_keywords(raw_posts: list[dict]) -> list[tuple[str, str]]:
    """
    English RSS oracle — only used when GB is in scope.
    Returns (canonical_name, "GB") tuples.
    """
    if not raw_posts:
        return []

    cache_key = f"keyword_oracle:{hash(str([p['text'][:40] for p in raw_posts[:10]]))}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    posts_for_llm = [
        {
            "text": p["text"][:280],
            "likes": p.get("like_count", 0),
        }
        for p in sorted(raw_posts, key=lambda x: x.get("like_count", 0), reverse=True)[:40]
    ]

    cfg = _REGION_CONFIG["GB"]
    prompt = f"""You are a music and youth culture trend analyst for a UK high-street retailer (Primark).
Cultural context: {cfg["cultural_context"]}

Analyse the articles/posts below and extract EVERYTHING with merchandise potential.

INCLUDE:
- Music artists, bands, DJs, producers gaining momentum right now
- Music festivals and events — extract the festival name even if the article is only about its lineup
- Aesthetic / lifestyle trends tied to music culture (e.g. "brat summer", "indie sleaze", "blokecore")
- Fashion moments going viral around a music event
- Genre revivals or cultural movements (e.g. "UK garage revival", "Afrobeats crossover")
- Cultural crossover moments with clear merch demand (artist x brand, tour drops)

EXCLUDE:
- Pure sports, politics, food brands, unrelated TV
- Very established legacy acts (The Beatles, Elvis) unless a specific current moment drives them
- Generic news with no cultural/merch angle

Posts/articles:
{json.dumps(posts_for_llm, indent=2)}

Return a JSON array of canonical English names, most culturally significant first:
["Name 1", "Name 2", ...]

Return 5–20 names. Mix of artists, festivals, and aesthetic trends."""

    try:
        raw = llm.complete(prompt, fast=True)
        names: list[str] = json.loads(raw)
        keywords: list[tuple[str, str]] = [(name, "GB") for name in names]
        logger.info("RSS oracle extracted %d trends (GB)", len(keywords))
        cache_set(cache_key, keywords, ttl_seconds=3600)
        return keywords
    except Exception as e:
        logger.error("RSS keyword oracle failed: %s", e)
        return []


async def extract_regional_keywords(
    regional_terms: list[tuple[str, str]],  # (local_language_term, geo)
    chart_signals: list[dict] | None = None,  # {"artist": str, "geo": str, "chart_position": int}
) -> list[tuple[str, str]]:
    """
    Per-region oracle. Processes each region independently with:
    - Local-language prompt so the LLM reasons in the right cultural frame
    - Cultural context (festivals, scenes, known artists) to anchor recognition
    - Apple Music chart signals as ground truth for what's actually charting
    - Google Trends terms to surface emerging/trending items

    Returns (canonical_english_name, geo) tuples.
    All names returned in English regardless of source language.
    """
    if not regional_terms and not chart_signals:
        return []

    # Group inputs by region
    trends_by_region: dict[str, list[str]] = {}
    for term, geo in regional_terms:
        trends_by_region.setdefault(geo, []).append(term)

    charts_by_region: dict[str, list[dict]] = {}
    for signal in chart_signals or []:
        geo = signal.get("geo", "GB")
        charts_by_region.setdefault(geo, []).append(signal)

    all_regions = sorted(set(trends_by_region.keys()) | set(charts_by_region.keys()))
    if not all_regions:
        return []

    chart_hash = hash(str(chart_signals[:10] if chart_signals else []))
    cache_key = f"regional_oracle:{hash(str(regional_terms[:20]))}{chart_hash}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    all_keywords: list[tuple[str, str]] = []

    # Run each region as a separate LLM call so prompts are in the right language
    # and cultural context is tight rather than diluted across regions
    for geo in all_regions:
        cfg = _REGION_CONFIG.get(geo, _REGION_CONFIG["GB"])
        terms = trends_by_region.get(geo, [])[:25]
        charts = charts_by_region.get(geo, [])[:20]

        if not terms and not charts:
            continue

        lang = cfg["prompt_lang"]
        context = cfg["cultural_context"]

        charts_section = ""
        if charts:
            chart_lines = "\n".join(f"  #{c['chart_position']} {c['artist']} — {c.get('title', '')}" for c in charts)
            charts_section = f"\nApple Music Top Charts ({geo}):\n{chart_lines}\n"

        trends_section = ""
        if terms:
            trends_section = f"\nGoogle Trends — trending searches in {geo} right now:\n"
            trends_section += "\n".join(f"  - {t}" for t in terms)

        # Prompt written in the region's language
        if lang == "English":
            prompt = f"""You are a music and youth culture trend analyst for Primark, a UK high-street retailer.
Cultural context for this market: {context}
{charts_section}{trends_section}

From the above signals, identify music/culture trends with merchandise potential for Primark.

INCLUDE: artists charting or trending, festivals, aesthetic movements, genre moments, cultural crossovers.
EXCLUDE: sports, politics, food brands, unrelated TV, news with no merch angle.

IMPORTANT: Prioritise trends that are genuinely relevant to THIS market ({geo}), not just global exports.
For chart artists, include them if they have cultural moment / merch potential, not just because they chart.

Return JSON — each item must include the geo code:
[{{"name": "Canonical English Name", "geo": "{geo}", "type": "artist|festival|aesthetic|genre"}}]

Return [] if nothing qualifies."""

        elif lang == "Spanish":
            prompt = f"""Eres un analista de tendencias musicales y culturales para Primark.
Contexto cultural de este mercado: {context}
{charts_section}{trends_section}

De las señales anteriores, identifica tendencias de música/cultura con potencial de mercancía para Primark.

INCLUIR: artistas en charts o tendencia, festivales, movimientos estéticos, momentos de género, cruces culturales.
EXCLUIR: deportes, política, marcas de comida, TV no relacionada.

IMPORTANTE: Prioriza tendencias genuinamente relevantes para este mercado ({geo}).

Devuelve JSON con nombres en inglés:
[{{"name": "Canonical English Name", "geo": "{geo}", "type": "artist|festival|aesthetic|genre"}}]

Devuelve [] si nada califica."""

        elif lang == "French":
            prompt = f"""Tu es un analyste des tendances musicales et culturelles pour Primark.
Contexte culturel de ce marché: {context}
{charts_section}{trends_section}

Parmi les signaux ci-dessus, identifie les tendances musique/culture avec potentiel merchandising pour Primark.

INCLURE: artistes en charts ou tendance, festivals, mouvements esthétiques, moments de genre, croisements culturels.
EXCLURE: sport, politique, marques alimentaires, TV sans rapport.

IMPORTANT: Privilégie les tendances vraiment pertinentes pour ce marché ({geo}).

Retourne JSON avec les noms en anglais:
[{{"name": "Canonical English Name", "geo": "{geo}", "type": "artist|festival|aesthetic|genre"}}]

Retourne [] si rien ne qualifie."""

        else:  # Polish
            prompt = f"""Jesteś analitykiem trendów muzycznych i kulturowych dla Primark.
Kontekst kulturowy tego rynku: {context}
{charts_section}{trends_section}

Na podstawie powyższych sygnałów, zidentyfikuj trendy muzyczno-kulturowe z potencjałem merczowym dla Primark.

UWZGLĘDNIJ: artystów w chartach lub na topie, festiwale, ruchy estetyczne, momenty gatunkowe, crossovery kulturowe.
WYKLUCZ: sport, politykę, marki spożywcze, niezwiązane seriale TV.

WAŻNE: Priorytetyzuj trendy naprawdę istotne dla tego rynku ({geo}) — polscy artyści, polskie festiwale.

Zwróć JSON z nazwami po angielsku:
[{{"name": "Canonical English Name", "geo": "{geo}", "type": "artist|festival|aesthetic|genre"}}]

Zwróć [] jeśli nic nie kwalifikuje."""

        try:
            raw = llm.complete(prompt, fast=True)
            items: list[dict] = json.loads(raw)
            region_keywords = [(item["name"], item["geo"]) for item in items if item.get("name") and item.get("geo")]
            logger.info("Regional oracle (%s): %d trends", geo, len(region_keywords))
            all_keywords.extend(region_keywords)
        except Exception as e:
            logger.error("Regional oracle failed for %s: %s", geo, e)

    cache_set(cache_key, all_keywords, ttl_seconds=3600)
    return all_keywords
