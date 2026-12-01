import json
import logging
from datetime import datetime, timezone

from src.cache import cache_get, cache_set
from src.engine import llm

logger = logging.getLogger(__name__)

# Region display names — no cultural preloading, just country identity for framing
_REGION_NAMES = {
    "GB": "United Kingdom",
    "IE": "Ireland",
    "ES": "Spain",
    "FR": "France",
    "PL": "Poland",
    "DE": "Germany",
    "IT": "Italy",
    "NL": "Netherlands",
    "US": "United States",
}

# Prompt languages per region — LLMs reason better about local culture in the local language
_REGION_LANGS = {
    "GB": "English",
    "IE": "English",
    "ES": "Spanish",
    "FR": "French",
    "PL": "Polish",
    "DE": "English",
    "IT": "English",
    "NL": "English",
    "US": "English",
}

# Region-language prompts for the regional oracle (no scene preloading)
_REGIONAL_PROMPT_TEMPLATES = {
    "English": (
        "You are a music and entertainment trend analyst for Primark, a global high-street retailer.\n\n"
        "Market: {country} ({geo})\n"
        "Target audience: 16–40 year olds (Gen Z and Millennials)\n\n"
        "{charts_section}"
        "{trends_section}\n\n"
        "From the above signals, identify music artists, acts, and music-driven moments "
        "with merchandise potential in this market RIGHT NOW.\n\n"
        "PRIORITISE:\n"
        "- Music artists charting, touring, or going viral this week\n"
        "- Music festivals or events generating fan excitement\n"
        "- A specific artist's tour aesthetic or visual identity fans are copying\n"
        "- K-pop, Afrobeats, or any genre with an active fan community here\n"
        "- Celebrity/artist moments driving outfit or merch conversation\n\n"
        "ALSO INCLUDE aesthetics or fashion moments IF they are directly tied to a specific "
        "artist, tour, album, or music event — not standalone fashion trends.\n\n"
        "EXCLUDE: general fashion trends with no music hook, sports, politics, food brands.\n\n"
        "Return JSON — names in English:\n"
        '[{{"name": "Canonical English Name", "geo": "{geo}", "type": "artist|aesthetic|event|fashion_moment|genre"}}]\n\n'
        "Return [] if nothing qualifies."
    ),
    "Spanish": (
        "Eres analista de tendencias musicales y de entretenimiento para Primark.\n\n"
        "Mercado: {country} ({geo})\n"
        "Público objetivo: personas de 16 a 40 años (Gen Z y Millennials)\n\n"
        "{charts_section}"
        "{trends_section}\n\n"
        "A partir de las señales anteriores, identifica artistas musicales, actos y momentos "
        "impulsados por la música con potencial de merchandising en este mercado AHORA MISMO.\n\n"
        "PRIORIZA:\n"
        "- Artistas musicales en charts, de gira o virales esta semana\n"
        "- Festivales o eventos de música que generan emoción entre los fans\n"
        "- La estética de gira o identidad visual de un artista específico que los fans están copiando\n"
        "- K-pop, reggaeton, urbano o cualquier género con comunidad de fans activa aquí\n"
        "- Momentos de celebridades/artistas que generan conversación sobre outfits o merch\n\n"
        "INCLUYE estéticas o momentos de moda SOLO SI están directamente ligados a un artista, "
        "gira, álbum o evento musical específico — no tendencias de moda independientes.\n\n"
        "EXCLUYE: tendencias de moda general sin vínculo musical, deportes, política, marcas de comida.\n\n"
        "Devuelve JSON con nombres en inglés:\n"
        '[{{"name": "Canonical English Name", "geo": "{geo}", "type": "artist|aesthetic|event|fashion_moment|genre"}}]\n\n'
        "Devuelve [] si nada califica."
    ),
    "French": (
        "Tu es analyste des tendances musicales et du divertissement pour Primark.\n\n"
        "Marché: {country} ({geo})\n"
        "Public cible: 16–40 ans (Gen Z et Millennials)\n\n"
        "{charts_section}"
        "{trends_section}\n\n"
        "À partir des signaux ci-dessus, identifie les artistes musicaux, actes et moments "
        "portés par la musique avec un potentiel merchandising dans ce marché EN CE MOMENT.\n\n"
        "PRIORITISE:\n"
        "- Artistes musicaux en charts, en tournée ou viraux cette semaine\n"
        "- Festivals ou événements musicaux générant de l'enthousiasme chez les fans\n"
        "- L'esthétique de tournée ou l'identité visuelle d'un artiste spécifique copiée par les fans\n"
        "- K-pop, rap français, afrotrap ou tout genre avec une communauté de fans active ici\n"
        "- Moments célébrités/artistes générant des conversations tenues ou merch\n\n"
        "INCLURE les esthétiques ou moments mode UNIQUEMENT s'ils sont directement liés à un artiste, "
        "tournée, album ou événement musical spécifique — pas les tendances mode générales.\n\n"
        "EXCLURE: tendances mode générales sans lien musical, sport, politique, marques alimentaires.\n\n"
        "Retourne JSON avec les noms en anglais:\n"
        '[{{"name": "Canonical English Name", "geo": "{geo}", "type": "artist|aesthetic|event|fashion_moment|genre"}}]\n\n'
        "Retourne [] si rien ne qualifie."
    ),
    "Polish": (
        "Jesteś analitykiem trendów muzycznych i rozrywkowych dla Primark.\n\n"
        "Rynek: {country} ({geo})\n"
        "Docelowa publiczność: osoby w wieku 16–40 lat (Gen Z i Millenialsi)\n\n"
        "{charts_section}"
        "{trends_section}\n\n"
        "Na podstawie powyższych sygnałów zidentyfikuj artystów muzycznych, wykonawców i momenty "
        "napędzane muzyką z potencjałem merczowym na tym rynku TERAZ.\n\n"
        "PRIORYTET:\n"
        "- Artyści muzyczni w chartach, na trasie lub wirusowi w tym tygodniu\n"
        "- Festiwale lub wydarzenia muzyczne wywołujące entuzjazm fanów\n"
        "- Estetyka trasy lub tożsamość wizualna konkretnego artysty kopiowana przez fanów\n"
        "- K-pop, polski rap, hip-hop lub dowolny gatunek z aktywną społecznością fanów tutaj\n"
        "- Momenty celebrytów/artystów generujące rozmowy o stylizacjach lub merchu\n\n"
        "UWZGLĘDNIJ estetyki lub momenty modowe TYLKO jeśli są bezpośrednio powiązane z konkretnym "
        "artystą, trasą, albumem lub wydarzeniem muzycznym — nie ogólne trendy modowe.\n\n"
        "WYKLUCZ: ogólne trendy modowe bez muzycznego powiązania, sport, politykę, marki spożywcze.\n\n"
        "Zwróć JSON z nazwami po angielsku:\n"
        '[{{"name": "Canonical English Name", "geo": "{geo}", "type": "artist|aesthetic|event|fashion_moment|genre"}}]\n\n'
        "Zwróć [] jeśli nic nie kwalifikuje."
    ),
}


async def extract_music_keywords(raw_posts: list[dict]) -> list[tuple[str, str]]:
    """
    RSS/X oracle — extracts anything with wearable merch potential from article text.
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

    prompt = (
        "You are a youth culture and fashion trend analyst for Primark, a UK high-street retailer.\n\n"
        "Analyse the articles/posts below and extract EVERYTHING with merchandise potential "
        "for 16–40 year olds (Gen Z and Millennials).\n\n"
        "INCLUDE:\n"
        "- Artists, acts, or bands with a strong visual identity or fan culture\n"
        "- Aesthetic / lifestyle trends tied to culture (e.g. 'brat summer', 'indie sleaze', 'blokecore')\n"
        "- Fashion moments going viral around an event, tour, or release\n"
        "- Festivals and events with strong visual/outfit buzz\n"
        "- Genre revivals or cultural movements with wearable appeal\n"
        "- Film/TV/gaming crossovers into streetwear or fan merch\n\n"
        "EXCLUDE:\n"
        "- Pure sports, politics, food brands, unrelated TV\n"
        "- Very established legacy acts unless a specific current moment drives them\n"
        "- Generic news with no cultural/merch angle\n\n"
        f"Posts/articles:\n{json.dumps(posts_for_llm, indent=2)}\n\n"
        "Return a JSON array of canonical English names, most culturally significant first:\n"
        '["Name 1", "Name 2", ...]\n\n'
        "Return 5–20 names. Mix of artists, events, and aesthetic trends."
    )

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
    regional_terms: list[tuple[str, str]],
    chart_signals: list[dict] | None = None,
) -> list[tuple[str, str]]:
    """
    Per-region oracle. Prompts in the region's language (no preloaded scene lists).
    Returns (canonical_english_name, geo) tuples.
    """
    if not regional_terms and not chart_signals:
        return []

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

    for geo in all_regions:
        terms = trends_by_region.get(geo, [])[:25]
        charts = charts_by_region.get(geo, [])[:20]

        if not terms and not charts:
            continue

        lang = _REGION_LANGS.get(geo, "English")
        country = _REGION_NAMES.get(geo, geo)
        template = _REGIONAL_PROMPT_TEMPLATES.get(lang, _REGIONAL_PROMPT_TEMPLATES["English"])

        charts_section = ""
        if charts:
            chart_lines = "\n".join(f"  #{c['chart_position']} {c['artist']} — {c.get('title', '')}" for c in charts)
            charts_section = f"Apple Music Top Charts ({geo}):\n{chart_lines}\n\n"

        trends_section = ""
        if terms:
            trends_section = f"Google Trends — trending searches in {geo} right now:\n"
            trends_section += "\n".join(f"  - {t}" for t in terms)

        prompt = template.format(
            country=country,
            geo=geo,
            charts_section=charts_section,
            trends_section=trends_section,
        )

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


async def web_search_oracle(regions: list[str]) -> list[tuple[str, str, str]]:
    """
    Live web research oracle. Two parallel Gemini calls with Google Search grounding:
      Call A — discovery: what's hot right now?
      Call B — validation + expansion: what was missed, what has staying power?

    Returns (name, geo, momentum_hint) tuples.
    Full structured results (with hashtags + search_keyword) available via
    web_search_oracle_full() for the preview endpoint.
    """
    results = await web_search_oracle_full(regions)
    return [(r["name"], r["geo"], r["momentum"]) for r in results]


async def web_search_oracle_full(
    regions: list[str],
) -> list[dict]:
    """
    Full oracle results including hashtags + search_keyword.
    Returns list of OracleCandidate-shaped dicts (without GT score — that's added later).
    Cached for 1 hour.
    """
    today = datetime.now(tz=timezone.utc).strftime("%Y-%m-%d")
    cache_key = f"web_oracle_full:{today}:{'_'.join(sorted(regions))}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    region_list = ", ".join(f"{r} ({_REGION_NAMES.get(r, r)})" for r in regions)
    approx_total = len(regions) * 6

    discovery_prompt = (
        f"Today is {today}. You are a music and entertainment trend analyst for Primark, "
        "a global high-street retailer targeting Gen Z and Millennials (16–40).\n\n"
        f"Search the web RIGHT NOW. Find what is generating genuine buzz in MUSIC and ENTERTAINMENT "
        f"across these markets: {region_list}.\n\n"
        "Look for:\n"
        "- Music artists with a new release, tour announcement, or viral moment THIS WEEK\n"
        "- Music festivals — list the KEY HEADLINING ARTISTS individually (e.g. 'Doja Cat at Primavera Sound'), not just the festival name\n"
        "- K-pop, J-pop, Afrobeats, Latin, or regional acts with active fan communities or upcoming shows\n"
        "- Celebrity personal news with major merch or fan-culture potential: weddings, pregnancies, engagements, feuds — name the celebrity\n"
        "- Artist × brand/IP collabs (e.g. a pop star collabing with Disney, a streetwear drop, a film soundtrack driving artist merch)\n"
        "- Tour aesthetics or stage visuals that fans are copying on TikTok/Instagram\n"
        "- Cultural moments where people are already buying or making fan merchandise\n\n"
        "EXCLUDE: general fashion trends with no music/celebrity hook, royal fashion, "
        "generic sports kits, food brands, politics, business news.\n\n"
        "Do NOT limit to English-speaking markets — include local artists and regional moments.\n\n"
        "For each item assess momentum:\n"
        '- "breaking": emerged this week\n'
        '- "rising": building for 2–4 weeks\n'
        '- "peaked": was hot, now plateauing\n\n'
        "Return JSON array only — names in English:\n"
        "[\n"
        "  {\n"
        '    "name": "Canonical English Name",\n'
        '    "geo": "XX",\n'
        '    "type": "artist|aesthetic|event|fashion_moment|genre",\n'
        '    "momentum": "breaking|rising|peaked",\n'
        '    "why": "1-sentence reason citing a specific signal (name the artist, event, or source)",\n'
        '    "hashtags": ["#tag1", "#tag2", "#tag3"],\n'
        '    "search_keyword": "search term for Google Trends"\n'
        "  }\n"
        "]\n\n"
        f"Return 5–8 items per market (approx {approx_total} total)."
    )

    validation_prompt_template = (
        f"Today is {today}. You are a music and entertainment trend analyst for Primark.\n\n"
        f"A colleague has identified these cultural signals across {region_list}:\n"
        "{prior_results}\n\n"
        "Your job has two parts:\n\n"
        "PART 1 — FILTER & REFINE: Review each item above. "
        "For items that are general fashion, royal news, sports kits, or have NO music/celebrity hook, "
        'return them with momentum set to "peaked" to deprioritise. '
        "For items that DO have a music hook but use a generic name, sharpen it. Examples:\n"
        "- 'Y2K Revival' → 'Sabrina Carpenter Y2K Aesthetic' if she is actively driving it\n"
        "- 'Festival Grunge' → 'Glastonbury 2026 Festival Fashion' if tied to a specific event\n"
        "- 'K-pop in Spain' → split into specific acts: 'TWICE This Is For Tour', 'ATEEZ at Music Bank'\n"
        '- "Princess Kate Corsage Trend", "England World Cup Kit", "Roland-Garros Celebrity Style" → mark "peaked" '
        "(fashion/sport, no music connection)\n\n"
        "PART 2 — GAPS: Search the web and add music/entertainment items the first analyst missed. Focus on:\n"
        "- Celebrity PERSONAL NEWS with massive fan-culture potential: engagements, weddings, pregnancies, "
        "major feuds or beef — fans make merch around these (e.g. 'Dua Lipa Wedding', 'Taylor Swift Pregnancy')\n"
        "- Artist × non-music IP or brand collabs with wearable appeal "
        "(e.g. 'Taylor Swift × Disney Toy Story', 'Billie Eilish × Nike drop')\n"
        "- Specific artists headlining festivals already mentioned — they deserve their own entry "
        "(e.g. if Primavera Sound is listed, also add 'Doja Cat at Primavera Sound 2026' separately)\n"
        "- K-pop or regional acts with tours or chart moments not yet captured\n"
        "- Local artists in each market with major announcements this week\n\n"
        "Return ONLY new or corrected items (do not repeat unchanged items).\n\n"
        "Return JSON array or [] if nothing to add/correct:\n"
        "[\n"
        "  {{\n"
        '    "name": "Canonical English Name",\n'
        '    "geo": "XX",\n'
        '    "type": "artist|aesthetic|event|fashion_moment|genre",\n'
        '    "momentum": "breaking|rising|peaked",\n'
        '    "why": "1-sentence reason naming the specific artist, album, tour, or event",\n'
        '    "hashtags": ["#tag1", "#tag2"],\n'
        '    "search_keyword": "artist or event name"\n'
        "  }}\n"
        "]"
    )

    valid_geos = set(regions)

    def _parse_oracle_items(raw: str, source_label: str) -> list[dict]:
        try:
            items: list[dict] = json.loads(raw)
        except Exception as e:
            logger.error("Web oracle %s JSON parse failed: %s", source_label, e)
            return []
        results = []
        for item in items:
            name = item.get("name", "").strip()
            geo = (item.get("geo") or "").upper().strip()
            if not name or geo not in valid_geos:
                continue
            entry = {
                "name": name,
                "geo": geo,
                "type": item.get("type", "artist"),
                "momentum": item.get("momentum", "rising"),
                "why": item.get("why", ""),
                "hashtags": item.get("hashtags") or [],
                "search_keyword": item.get("search_keyword") or name,
                "sources": [source_label],
            }
            if entry["why"]:
                logger.info(
                    "Web oracle [%s/%s/%s]: %s — %s",
                    geo,
                    entry["momentum"],
                    source_label,
                    name,
                    entry["why"],
                )
            results.append(entry)
        return results

    # Call A (discovery) — run immediately
    try:
        raw_a = llm.complete_with_search(discovery_prompt)
        call_a_items = _parse_oracle_items(raw_a, "discovery")
    except Exception as e:
        logger.error("Web oracle call A failed: %s", e)
        call_a_items = []

    # Call B (validation + expansion) — uses call A results as context
    call_b_items: list[dict] = []
    if call_a_items:
        prior_summary = json.dumps(
            [{"name": i["name"], "geo": i["geo"], "momentum": i["momentum"]} for i in call_a_items],
            indent=2,
        )
        validation_prompt = validation_prompt_template.format(prior_results=prior_summary)
        try:
            raw_b = llm.complete_with_search(validation_prompt)
            call_b_items = _parse_oracle_items(raw_b, "validation")
        except Exception as e:
            logger.error("Web oracle call B failed: %s", e)

    # Merge — call A first, call B additions only for names not already present
    seen_keys: set[str] = set()
    merged: list[dict] = []
    for item in call_a_items:
        key = item["name"].lower()
        if key not in seen_keys:
            seen_keys.add(key)
            merged.append(item)

    # Mark any call-A items that call B flagged as peaked
    call_b_peaked = {i["name"].lower() for i in call_b_items if i["momentum"] == "peaked"}
    for item in merged:
        if item["name"].lower() in call_b_peaked:
            item["momentum"] = "peaked"

    for item in call_b_items:
        key = item["name"].lower()
        if key not in seen_keys and item["momentum"] != "peaked":
            seen_keys.add(key)
            merged.append(item)

    logger.info(
        "Web oracle: %d from discovery, %d additions from validation, %d total",
        len(call_a_items),
        sum(1 for i in call_b_items if i["name"].lower() in seen_keys and i not in call_a_items),
        len(merged),
    )

    cache_set(cache_key, merged, ttl_seconds=3600)
    return merged
