import json
import logging

from src.engine import llm
from src.models.trend import SafetyAdvisory, Trend

logger = logging.getLogger(__name__)


async def apply_safety_filter(trends: list[Trend]) -> list[Trend]:
    if not trends:
        return trends

    artist_list = [t.name for t in trends]

    prompt = f"""You are a content reviewer for Primark, a family-friendly all-ages high-street retailer.

Review each item below for appropriateness as licensed merchandise in a retail context.
Items may be music artists, festivals, events, or lifestyle/aesthetic trends.

Flag an item if it is associated with: explicit/graphic content, significant recent controversy (past 12 months),
adult themes, drug or alcohol glorification, or content clearly inappropriate for children or families.

Do NOT flag items simply for being edgy, alternative, hip-hop, or having mature undertones.
Only flag genuinely problematic cases where Primark would face reputational risk.

Items to review: {json.dumps(artist_list)}

Return a JSON array only, no other text:
[{{"artist": "name", "flag": true/false, "reason": "one sentence explanation or null"}}]"""

    try:
        raw = llm.complete(prompt, fast=True)
        results: list[dict] = json.loads(raw)

        safety_map = {r["artist"].lower(): r for r in results}
        updated: list[Trend] = []
        for trend in trends:
            match = safety_map.get(trend.name.lower())
            if match and match.get("flag"):
                updated.append(
                    trend.model_copy(
                        update={"safety_advisory": SafetyAdvisory(flagged=True, reason=match.get("reason"))}
                    )
                )
            else:
                updated.append(trend)
        return updated

    except Exception as e:
        logger.error("Safety filter failed: %s", e)
        return trends
