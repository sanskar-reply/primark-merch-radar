import asyncio
import base64
import json
import logging
import os
import re

from src.cache import cache_get, cache_set
from src.engine import llm

logger = logging.getLogger(__name__)

_GEMINI_IMAGE_MODEL = os.getenv("GEMINI_IMAGE_MODEL", "gemini-3.1-flash-lite-image")


def _sanitize_svg(svg: str) -> str:
    """Strip any active script/event-handler/foreignObject vectors from LLM-generated SVGs."""
    if not svg:
        return ""
    cleaned = re.sub(r"<\s*(script|iframe|foreignObject)\b[^>]*>.*?<\s*/\s*\1\s*>", "", svg, flags=re.I | re.S)
    cleaned = re.sub(r"\son\w+\s*=\s*(\"[^\"]*\"|'[^']*'|[^\s>]+)", "", cleaned, flags=re.I)
    cleaned = re.sub(r"javascript\s*:", "", cleaned, flags=re.I)
    return cleaned.strip()


def _generate_garment_image(
    product_title: str,
    aesthetic: str,
    trend_name: str,
    demo_name: str,
) -> str | None:
    """
    Generate a photorealistic e-commerce flat-lay garment mockup using Gemini Image Gen.
    Returns a data URL ('data:image/png;base64,...') or None on error.
    """
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        return None
    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=api_key)
        prompt = (
            f"Clean studio e-commerce flat-lay product photography of a single fashion garment: {product_title}. "
            f"Aesthetic direction: {aesthetic}, inspired by {trend_name} for {demo_name} high-street retail (Primark). "
            "Centered garment neatly laid flat on a soft warm off-white (#F5F3F2) studio backdrop, "
            "crisp natural retail lighting, realistic fabric texture, stitching, and subtle graphic detailing. "
            "No human model, no mannequin, no text watermarks, no price tags."
        )
        response = client.models.generate_content(
            model=_GEMINI_IMAGE_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_modalities=["IMAGE"],
            ),
        )
        for cand in response.candidates or []:
            for part in (cand.content.parts if cand.content else []):
                inline = getattr(part, "inline_data", None)
                if inline and inline.data:
                    mime = inline.mime_type or "image/png"
                    raw_bytes = inline.data if isinstance(inline.data, bytes) else base64.b64decode(inline.data)
                    b64 = base64.b64encode(raw_bytes).decode("ascii")
                    logger.info("Studio garment image generated for %s (%s, %d bytes)", product_title, mime, len(raw_bytes))
                    return f"data:{mime};base64,{b64}"
    except Exception as e:
        logger.warning("Gemini garment image generation failed for %s: %s", product_title, e)
    return None

_DEMOGRAPHICS = {
    "gen_z": "Gen Z (15-25)",
    "millennial": "Millennials (26-40)",
}

# fmt: off
# Fallback SVGs ported verbatim from primark-trends-demo/backend/index.js
_FALLBACK_SVGS = {
    "track_jacket": '<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg"><rect width="200" height="200" rx="16" fill="#18181B" opacity="0.05"/><path d="M60 40 L140 40 L145 150 L55 150 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M60 40 L20 80 L35 110 L65 70 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M140 40 L180 80 L165 110 L135 70 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M80 40 L75 25 L125 25 L120 40 Z" fill="#18181B" stroke="#009BCB" stroke-width="2"/><path d="M35 55 L22 80 L32 90 L48 65" fill="none" stroke="#009BCB" stroke-width="3"/><path d="M165 55 L178 80 L168 90 L152 65" fill="none" stroke="#009BCB" stroke-width="3"/><line x1="100" y1="40" x2="100" y2="150" stroke="#009BCB" stroke-width="2" stroke-dasharray="2,2"/><rect x="55" y="150" width="90" height="10" rx="2" fill="#009BCB"/></svg>',  # noqa: E501
    "cargo_pants": '<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg"><rect width="200" height="200" rx="16" fill="#18181B" opacity="0.05"/><rect x="60" y="30" width="80" height="15" rx="3" fill="#18181B" stroke="#52525B" stroke-width="2"/><path d="M60 45 L50 170 L90 170 L100 80 L110 170 L150 170 L140 45 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><rect x="45" y="90" width="18" height="25" rx="2" fill="#18181B" stroke="#009BCB" stroke-width="2"/><rect x="137" y="90" width="18" height="25" rx="2" fill="#18181B" stroke="#009BCB" stroke-width="2"/><line x1="100" y1="45" x2="95" y2="65" stroke="#009BCB" stroke-width="2"/><line x1="100" y1="45" x2="105" y2="65" stroke="#009BCB" stroke-width="2"/></svg>',  # noqa: E501
    "trench_coat": '<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg"><rect width="200" height="200" rx="16" fill="#18181B" opacity="0.05"/><path d="M70 30 L130 30 L150 180 L50 180 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M70 30 L35 100 L50 110 L80 60" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M130 30 L165 100 L150 110 L120 60" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M70 30 L100 70 L85 85 L70 30 Z" fill="#18181B" stroke="#009BCB" stroke-width="1.5"/><path d="M130 30 L100 70 L115 85 L130 30 Z" fill="#18181B" stroke="#009BCB" stroke-width="1.5"/><rect x="58" y="100" width="84" height="12" fill="#18181B" stroke="#009BCB" stroke-width="2"/><circle cx="100" cy="106" r="4" fill="#009BCB"/></svg>',  # noqa: E501
    "linen_shirt": '<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg"><rect width="200" height="200" rx="16" fill="#18181B" opacity="0.05"/><path d="M65 35 L135 35 L140 145 L60 145 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M65 35 L35 70 L50 85 L70 60 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M135 35 L165 70 L150 85 L130 60 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M85 35 L75 25 L125 25 L115 35 Z" fill="#18181B" stroke="#009BCB" stroke-width="1.5"/><circle cx="100" cy="60" r="3" fill="#009BCB"/><circle cx="100" cy="85" r="3" fill="#009BCB"/><circle cx="100" cy="110" r="3" fill="#009BCB"/><circle cx="100" cy="135" r="3" fill="#009BCB"/><rect x="75" y="60" width="20" height="22" rx="2" fill="#18181B" stroke="#52525B" stroke-width="1.5"/></svg>',  # noqa: E501
    "pleated_skirt": '<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg"><rect width="200" height="200" rx="16" fill="#18181B" opacity="0.05"/><rect x="65" y="40" width="70" height="15" rx="3" fill="#18181B" stroke="#52525B" stroke-width="2"/><path d="M65 55 L40 150 L55 150 L72 55 L72 150 L87 150 L95 55 L95 150 L105 150 L105 55 L113 150 L128 150 L128 55 L145 150 L160 150 L135 55 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M130 50 C140 50 145 65 140 75" fill="none" stroke="#009BCB" stroke-width="2.5" stroke-linecap="round"/><path d="M130 50 C125 60 120 75 125 80" fill="none" stroke="#009BCB" stroke-width="2" stroke-linecap="round"/></svg>',  # noqa: E501
}

_FALLBACK_BY_DEMO = {
    "gen_z": ("Indie Sleaze Retro", "track jacket", "Vintage Colorblock Track Jacket", _FALLBACK_SVGS["track_jacket"]),  # noqa: E501
    "millennial": ("Linen Riviera Casual", "linen shirt", "Relaxed Fit Linen Button Down Shirt", _FALLBACK_SVGS["linen_shirt"]),  # noqa: E501
}
# fmt: on


def _system_prompt(geo: str, demo_name: str) -> str:
    return (
        f"You are a fast-fashion analyst for Primark in the {geo} market. "
        f"Analyze these trending music/culture signals popular among the {demo_name} demographic in this region. "
        "Extract the core fashion aesthetic and return:\n"
        '1. "aesthetic": A specific retail design concept '
        '(e.g. "Indie Sleaze Retro Sportswear", "Techno Club Minimalist").\n'
        '2. "search_keyword": A SINGLE, BROAD, standard fashion product keyword with high search volume '
        '(e.g., "track jacket", "trench coat", "cargo pants", "linen shirt", "fleece vest"). '
        "Do NOT output long, specific, or niche phrases — Google Trends needs a standard product term.\n"
        '3. "product_title": A commercial product silhouette name (e.g. "Vintage Colorblock Track Jacket").\n'
        '4. "product_svg": A clean, self-contained SVG string (viewBox="0 0 200 200", '
        'xmlns="http://www.w3.org/2000/svg") representing a high-fidelity minimalist flat-sketch design mockup '
        "of the fashion garment using colors that match the aesthetic. "
        "Must be standalone, valid XML, no markdown. Use #009BCB (Primark teal) for primary lines/accents."
    )


async def translate_trend_to_design(
    trend_name: str,
    cluster: str | None,
    summary: str,
    regions: list[str],
    demographic: str,  # "gen_z" | "millennial"
) -> dict:
    """
    Generate a DesignConcept dict for a trend + demographic.
    Returns {"aesthetic", "search_keyword", "product_title", "svg", "demographic"}.
    """
    demo_name = _DEMOGRAPHICS.get(demographic, "All Audiences")
    geo = regions[0] if regions else "GB"
    cache_key = f"design:{trend_name.lower().replace(' ', '_')}:{demographic}"

    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    context_phrases = [trend_name]
    if cluster:
        context_phrases.append(cluster)
    if summary:
        context_phrases.append(summary[:120])

    system = _system_prompt(geo, demo_name)
    prompt = (
        f"{system}\n\n"
        f"Trending music/culture signals to analyze:\n"
        + "\n".join(f"- {p}" for p in context_phrases)
        + "\n\nReturn JSON only: "
        '{"aesthetic": "...", "search_keyword": "...", "product_title": "...", "product_svg": "..."}'
    )

    try:
        raw = await asyncio.to_thread(llm.complete, prompt, fast=False)
        data = json.loads(raw)
        aesthetic = data.get("aesthetic", "")
        product_title = data.get("product_title", "")
        image_data_url = await asyncio.to_thread(
            _generate_garment_image, product_title or trend_name, aesthetic, trend_name, demo_name
        )
        result = {
            "aesthetic": aesthetic,
            "search_keyword": data.get("search_keyword", ""),
            "product_title": product_title,
            "svg": _sanitize_svg(data.get("product_svg", _FALLBACK_BY_DEMO[demographic][3])),
            "image_data_url": image_data_url,
            "demographic": demographic,
            "provenance": "ai",
        }
        cache_set(cache_key, result, ttl_seconds=86400)
        logger.info("Design generated for %s/%s: %s", trend_name, demographic, result["aesthetic"])
        return result
    except Exception as e:
        logger.error("Design translation failed for %s/%s: %s", trend_name, demographic, e)
        fallback = _FALLBACK_BY_DEMO.get(demographic, _FALLBACK_BY_DEMO["gen_z"])
        return {
            "aesthetic": fallback[0],
            "search_keyword": fallback[1],
            "product_title": fallback[2],
            "svg": fallback[3],
            "image_data_url": None,
            "demographic": demographic,
            "provenance": "fallback",
        }


async def translate_both_demographics(
    trend_name: str,
    cluster: str | None,
    summary: str,
    regions: list[str],
) -> tuple[dict, dict]:
    """Run Gen Z and Millennial design generation in parallel."""
    gen_z, millennial = await asyncio.gather(
        translate_trend_to_design(trend_name, cluster, summary, regions, "gen_z"),
        translate_trend_to_design(trend_name, cluster, summary, regions, "millennial"),
    )
    return gen_z, millennial
