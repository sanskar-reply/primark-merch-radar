"""
Generates a manufacturing-ready Tech Pack from a DesignConcept using Gemini AI,
with a clean deterministic fallback if the LLM call fails.
"""

import asyncio
import json
import logging
from datetime import datetime

from src.cache import cache_get, cache_set
from src.engine import llm

logger = logging.getLogger(__name__)

_DEMO_LABELS = {
    "gen_z": "Gen Z (15-25)",
    "millennial": "Millennials (26-40)",
}


def generate_tech_pack(design: dict, trend_name: str) -> dict:
    """
    Deterministic fallback TechPack dict from a DesignConcept dict.
    Used only if live Gemini generation fails.
    """
    aesthetic = design.get("aesthetic", "TREND")
    product_title = design.get("product_title", trend_name)
    demographic = design.get("demographic", "gen_z")

    slug = "".join(c for c in aesthetic.upper()[:4] if c.isalpha()) or "TRND"
    year = datetime.utcnow().year

    return {
        "sku": f"PK-{slug}-{year}-09",
        "name": product_title,
        "designer_notes": (
            f'Retail aesthetic blueprint translated from social signals: "{product_title}". '
            "Designed for rapid open-procurement bidding to meet validated seasonal demand."
        ),
        "materials": [
            "100% Recycled Polyester (180 GSM) for primary panels",
            "Polyester-Cotton blend knit trims (200 GSM)",
            "Contrast piping / drawcord hardware",
        ],
        "colorways": ["Slate Black / Core Charcoal", "Cobalt Blue / Pearl White"],
        "specifications": [
            {
                "part": "Main Silhouette",
                "description": f"Unisex relaxed block tailored for {aesthetic} aesthetics",
            },
            {
                "part": "Panel stitching",
                "description": "Reinforced overlock double seams for durability",
            },
            {
                "part": "Finish & Trim",
                "description": "Branded woven neck label and heat-transfer graphic placement",
            },
        ],
        "manufacturing_lead_time": "14 Days",
        "target_cost_usd": 4.85,
        "suggested_retail_gbp": 18.00,
        "demographic": demographic,
        "provenance": "fallback",
    }


async def generate_tech_pack_ai(
    design: dict,
    trend_name: str,
    regions: list[str] | None = None,
) -> dict:
    """
    Generate a tailored, Primark-calibrated Tech Pack via Gemini structured JSON.
    Cached per trend + demographic for 24h. Falls back to deterministic template on error.
    """
    aesthetic = design.get("aesthetic", "TREND")
    product_title = design.get("product_title", trend_name)
    search_keyword = design.get("search_keyword", "")
    demographic = design.get("demographic", "gen_z")
    demo_label = _DEMO_LABELS.get(demographic, demographic)
    market = ", ".join(regions or ["GB"])

    slug_key = "".join(c if c.isalnum() else "_" for c in trend_name.lower()).strip("_")
    cache_key = f"ai_tech_pack:{slug_key}:{demographic}"
    cached = cache_get(cache_key)
    if cached is not None:
        return cached

    sku_prefix = "".join(c for c in aesthetic.upper()[:4] if c.isalpha()) or "TRND"
    year = datetime.utcnow().year
    demo_code = "GZ" if demographic == "gen_z" else "ML"

    prompt = (
        "You are a Senior Garment Technologist & Sourcing Buyer at Primark (high-volume UK/EU value fashion retailer).\n"
        f"Create a realistic, supplier-ready manufacturing Tech Pack for this licensed/inspired garment:\n"
        f"- Cultural Trend / Artist: {trend_name}\n"
        f"- Target Demographic: {demo_label}\n"
        f"- Target Markets: {market}\n"
        f"- Aesthetic Concept: {aesthetic}\n"
        f"- Garment Title: {product_title}\n"
        f"- Base Product Category: {search_keyword}\n\n"
        "Requirements:\n"
        "- Materials must match the exact garment type (e.g., heavy brushed cotton fleece for hoodies, "
        "crinkled nylon for track jackets, enzyme-washed cotton jersey for graphic tees, linen-viscose for shirts) with GSM weights.\n"
        "- Colorways should be 3 specific, commercial colour combinations fitting the trend aesthetic.\n"
        "- Specifications should have 4 concrete construction/print/trim callouts (part + description).\n"
        "- Target FOB cost (USD) and Suggested Retail Price (GBP) must be realistic for Primark's value positioning "
        "(e.g., tees $2.80–$4.20 / £10–£14, hoodies/jackets $5.50–$9.50 / £18–£28).\n"
        "- Lead time realistic for Primark fast-track sourcing (e.g. '14 Days' to '28 Days').\n\n"
        "Return JSON only with this exact schema:\n"
        "{\n"
        f'  "sku": "PK-{sku_prefix}-{demo_code}-{year}",\n'
        f'  "name": "{product_title}",\n'
        '  "designer_notes": "2 concise sentences tying the trend visual language to commercial Primark wearability.",\n'
        '  "materials": ["material 1 with GSM", "material 2", "material 3"],\n'
        '  "colorways": ["Colorway 1", "Colorway 2", "Colorway 3"],\n'
        '  "specifications": [\n'
        '    {"part": "Fit & Block", "description": "..."},\n'
        '    {"part": "Construction", "description": "..."},\n'
        '    {"part": "Print / Graphic", "description": "..."},\n'
        '    {"part": "Trims & Labelling", "description": "..."}\n'
        "  ],\n"
        '  "manufacturing_lead_time": "21 Days",\n'
        '  "target_cost_usd": 4.90,\n'
        '  "suggested_retail_gbp": 16.00\n'
        "}"
    )

    try:
        raw = await asyncio.to_thread(llm.complete, prompt, fast=False)
        data = json.loads(raw)
        result = {
            "sku": str(data.get("sku") or f"PK-{sku_prefix}-{demo_code}-{year}"),
            "name": str(data.get("name") or product_title),
            "designer_notes": str(data.get("designer_notes") or ""),
            "materials": list(data.get("materials") or [])[:5],
            "colorways": list(data.get("colorways") or [])[:4],
            "specifications": [
                {"part": str(s.get("part", "")), "description": str(s.get("description", ""))}
                for s in (data.get("specifications") or [])
                if isinstance(s, dict)
            ][:5],
            "manufacturing_lead_time": str(data.get("manufacturing_lead_time") or "21 Days"),
            "target_cost_usd": float(data.get("target_cost_usd") or 4.85),
            "suggested_retail_gbp": float(data.get("suggested_retail_gbp") or 18.00),
            "demographic": demographic,
            "provenance": "ai",
        }
        cache_set(cache_key, result, ttl_seconds=86400)
        logger.info("AI Tech Pack generated for %s/%s: %s", trend_name, demographic, result["sku"])
        return result
    except Exception as e:
        logger.error("AI Tech Pack generation failed for %s/%s: %s", trend_name, demographic, e)
        return generate_tech_pack(design, trend_name)
