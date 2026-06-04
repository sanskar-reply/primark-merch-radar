"""
Generates a Tech Pack from a DesignConcept.
Logic ported from primark-trends-demo/backend/index.js:getVendorActionPlan().
Deterministic — no LLM call needed.
"""

from datetime import datetime


def generate_tech_pack(design: dict, trend_name: str) -> dict:
    """
    Build a TechPack dict from a DesignConcept dict.
    Input: {"aesthetic", "search_keyword", "product_title", "svg", "demographic"}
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
            f'Retail aesthetic blueprint translated from dynamic social streams: "{product_title}". '
            "Designed for immediate open procurement bidding to meet validated seasonal search spikes."
        ),
        "materials": [
            "100% Recycled Polyester (180 GSM) for primary panels",
            "Polyester-Cotton blend knit trims (200 GSM)",
            "Satin ribbon embellishments",
        ],
        "colorways": ["Slate Black / Core Charcoal", "Cobalt Blue / Pearl White"],
        "specifications": [
            {
                "part": "Main Silhouette",
                "description": f"Unisex oversized comfort block tailored for {aesthetic} aesthetics",
            },
            {
                "part": "Panel stitching",
                "description": "Reinforced overlock double seams for structural integrity",
            },
            {
                "part": "Embellishment",
                "description": "Adjustable side ties or ribbon threading per design directive",
            },
        ],
        "manufacturing_lead_time": "14 Days",
        "target_cost_usd": 4.85,
        "suggested_retail_gbp": 18.00,
        "demographic": demographic,
    }
