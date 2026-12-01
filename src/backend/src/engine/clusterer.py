import json
import logging
import re

from src.engine import llm
from src.models.trend import Trend, TrendCluster

logger = logging.getLogger(__name__)

# Known scene taxonomy — rule-based first pass
SCENE_LOOKUP: dict[str, str] = {
    # K-Pop
    "blackpink": "K-Pop Wave",
    "bts": "K-Pop Wave",
    "newjeans": "K-Pop Wave",
    "stray kids": "K-Pop Wave",
    "twice": "K-Pop Wave",
    "aespa": "K-Pop Wave",
    "seventeen": "K-Pop Wave",
    "enhypen": "K-Pop Wave",
    "txt": "K-Pop Wave",
    "ive": "K-Pop Wave",
    # UK Drill / Grime
    "central cee": "UK Drill",
    "dave": "UK Drill",
    "stormzy": "UK Drill",
    "headie one": "UK Drill",
    "j hus": "UK Drill",
    "skepta": "UK Drill",
    "little simz": "UK Drill",
    # Afrobeats
    "burna boy": "Afrobeats",
    "wizkid": "Afrobeats",
    "asake": "Afrobeats",
    "ayra starr": "Afrobeats",
    "rema": "Afrobeats",
    "fireboy dml": "Afrobeats",
    # Pop
    "taylor swift": "Global Pop",
    "sabrina carpenter": "Global Pop",
    "olivia rodrigo": "Global Pop",
    "billie eilish": "Global Pop",
    "dua lipa": "Global Pop",
    "charli xcx": "Global Pop",
    "chappell roan": "Global Pop",
}


def _normalise_for_lookup(name: str) -> str:
    return re.sub(r"[^a-z0-9 ]", "", name.lower()).strip()


def apply_rule_based_clustering(trends: list[Trend]) -> list[Trend]:
    updated: list[Trend] = []
    for trend in trends:
        key = _normalise_for_lookup(trend.name)
        cluster = SCENE_LOOKUP.get(key)
        updated.append(trend.model_copy(update={"cluster": cluster}))
    return updated


async def cluster_unknown_trends(trends: list[Trend]) -> list[TrendCluster]:
    untagged = [t for t in trends if t.cluster is None]
    if not untagged:
        return []

    artist_names = [t.name for t in untagged]

    intro = "You are a music industry analyst. Group these trending music artists into named cultural scenes or waves."
    prompt = f"""{intro}

Rules:
- Maximum 6 groups
- Only group artists that genuinely belong together culturally/genre-wise
- Some artists may be standalone (do not force-group them)
- Group names should be descriptive and buyer-friendly (e.g. "Latin Pop Wave", "Indie Revival", "UK R&B")

Artists: {json.dumps(artist_names)}

Return JSON only:
{{"clusters": [{{"name": "Scene Name", "artists": ["artist1", "artist2"], "description": "brief explanation"}}]}}"""

    try:
        raw = llm.complete(prompt, fast=True)
        data = json.loads(raw)

        clusters: list[TrendCluster] = []
        artist_to_cluster: dict[str, str] = {}
        for cluster_data in data.get("clusters", []):
            cluster_name = cluster_data["name"]
            for artist in cluster_data.get("artists", []):
                artist_to_cluster[artist.lower()] = cluster_name

        # Assign cluster names back to trends and build TrendCluster objects
        cluster_trends: dict[str, list[str]] = {}
        cluster_descs: dict[str, str] = {}
        for cluster_data in data.get("clusters", []):
            cluster_name = cluster_data["name"]
            cluster_descs[cluster_name] = cluster_data.get("description", "")
            for trend in untagged:
                if trend.name.lower() in [a.lower() for a in cluster_data.get("artists", [])]:
                    cluster_trends.setdefault(cluster_name, []).append(trend.id)

        for name, trend_ids in cluster_trends.items():
            clusters.append(
                TrendCluster(
                    id=name.lower().replace(" ", "_"),
                    name=name,
                    trend_ids=trend_ids,
                    description=cluster_descs.get(name, ""),
                )
            )

        return clusters

    except Exception as e:
        logger.error("LLM clustering failed: %s", e)
        return []


def build_all_clusters(trends: list[Trend], ai_clusters: list[TrendCluster]) -> list[TrendCluster]:
    """Build TrendCluster list from rule-based assigned clusters + AI clusters."""
    rule_cluster_map: dict[str, list[str]] = {}
    for trend in trends:
        if trend.cluster is not None:
            rule_cluster_map.setdefault(trend.cluster, []).append(trend.id)

    result: list[TrendCluster] = []
    for name, trend_ids in rule_cluster_map.items():
        result.append(
            TrendCluster(
                id=name.lower().replace(" ", "_"),
                name=name,
                trend_ids=trend_ids,
                description="",
            )
        )
    result.extend(ai_clusters)
    return result
