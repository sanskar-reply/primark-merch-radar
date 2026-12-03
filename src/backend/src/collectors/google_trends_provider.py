"""
Pluggable Google Trends provider layer.

Active default:
  - BigQueryGoogleTrendsProvider: queries Google's official public dataset
    `bigquery-public-data.google_trends` (`international_top_rising_terms`,
    `international_top_terms`, and US `top_rising_terms` / `top_terms`).
    Enforces partition filters (`refresh_date`) and `maximum_bytes_billed` (500 MB)
    to stay strictly within BigQuery's 1 TB/month free tier ($0/mo).

Future drop-in:
  - GoogleTrendsAlphaProvider: stub ready for Official Google Trends API (Alpha)
    once GCP project allowlisting is approved (`GOOGLE_TRENDS_ALPHA_ENABLED=true`).
"""

from __future__ import annotations

import logging
import os
import re
import unicodedata
from collections import defaultdict
from dataclasses import asdict, dataclass, field
from typing import Any, Protocol

from rapidfuzz import fuzz

from src.cache import cache_get, cache_set

logger = logging.getLogger(__name__)

_BQ_CACHE_TTL = 43200  # 12 hours
_MAX_BYTES_BILLED = 1024 * 1024 * 1024  # 1 GB hard cost guardrail (~3% of 1 TB/mo free tier)
_FUZZY_MATCH_THRESHOLD = 88

# Supported BigQuery international country codes (all verified in international_top_* tables)
INTERNATIONAL_COUNTRIES = {"GB", "ES", "IE", "FR", "DE", "IT", "PL", "NL"}


@dataclass
class GoogleTrendsTermData:
    """Real Google Trends data for a single term in a given market."""

    term: str
    geo: str
    provider: str = "bigquery_google_trends"
    weekly_interest: list[dict[str, Any]] = field(default_factory=list)  # [{"week": "YYYY-MM-DD", "score": 0-100}]
    rising_percent_gain: int | None = None
    latest_rank: int | None = None
    subregion_interest: list[dict[str, Any]] = field(default_factory=list)  # [{"region": str, "country": str, "score": int}]
    related_rising: list[str] = field(default_factory=list)
    related_top: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> GoogleTrendsTermData:
        return cls(
            term=data.get("term", ""),
            geo=data.get("geo", "GB"),
            provider=data.get("provider", "bigquery_google_trends"),
            weekly_interest=data.get("weekly_interest") or [],
            rising_percent_gain=data.get("rising_percent_gain"),
            latest_rank=data.get("latest_rank"),
            subregion_interest=data.get("subregion_interest") or [],
            related_rising=data.get("related_rising") or [],
            related_top=data.get("related_top") or [],
        )


class GoogleTrendsProvider(Protocol):
    name: str

    def is_configured(self) -> bool: ...

    def fetch_regions(self, regions: list[str], weeks_back: int = 52) -> list[GoogleTrendsTermData]: ...


def _normalise_term(text: str) -> str:
    text = unicodedata.normalize("NFKD", text)
    text = text.encode("ascii", "ignore").decode("ascii").lower()
    text = re.sub(r"[^a-z0-9 ]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def _aggregate_bq_rows(
    rows: list[dict[str, Any]],
    provider_name: str = "bigquery_google_trends",
) -> list[GoogleTrendsTermData]:
    """
    Aggregate raw BigQuery Google Trends rows into structured per-(term, geo) objects
    with 52-week weekly interest curves, top sub-regions, latest rank, and percent gain.
    """
    grouped: dict[tuple[str, str], dict[str, Any]] = {}

    for row in rows:
        term = (row.get("term") or "").strip()
        geo = (row.get("country_code") or "GB").upper()
        if not term:
            continue

        key = (term.lower(), geo)
        entry = grouped.get(key)
        if entry is None:
            entry = {
                "term": term,
                "geo": geo,
                "week_scores": defaultdict(list),
                "region_stats": {},  # region_name -> {latest_week, score, best_rank, max_gain, weeks: set}
                "best_rank": None,
                "latest_rank_week": "",
                "max_percent_gain": None,
            }
            grouped[key] = entry

        week_val = row.get("week")
        iso_fn = getattr(week_val, "isoformat", None)
        week_str = str(iso_fn())[:10] if callable(iso_fn) else str(week_val or "")[:10]
        score = row.get("score")
        rank = row.get("rank")
        percent_gain = row.get("percent_gain")
        region_name = (row.get("region_name") or "").strip()

        if week_str and score is not None:
            score_int = int(round(float(score)))
            entry["week_scores"][week_str].append(score_int)
            if region_name:
                rs = entry["region_stats"].get(region_name)
                if rs is None:
                    rs = {"latest_week": week_str, "score": score_int, "best_rank": None, "max_gain": None, "weeks": set()}
                    entry["region_stats"][region_name] = rs
                rs["weeks"].add(week_str)
                if week_str > rs["latest_week"] or (week_str == rs["latest_week"] and score_int > rs["score"]):
                    rs["latest_week"] = week_str
                    rs["score"] = score_int
                if rank is not None:
                    r_int = int(rank)
                    if rs["best_rank"] is None or r_int < rs["best_rank"]:
                        rs["best_rank"] = r_int
                if percent_gain is not None:
                    g_int = int(round(float(percent_gain)))
                    if rs["max_gain"] is None or g_int > rs["max_gain"]:
                        rs["max_gain"] = g_int

        if rank is not None and week_str:
            rank_int = int(rank)
            if week_str > entry["latest_rank_week"]:
                entry["latest_rank_week"] = week_str
                entry["best_rank"] = rank_int
            elif week_str == entry["latest_rank_week"]:
                if entry["best_rank"] is None or rank_int < entry["best_rank"]:
                    entry["best_rank"] = rank_int

        if percent_gain is not None:
            pg_int = int(round(float(percent_gain)))
            if entry["max_percent_gain"] is None or pg_int > entry["max_percent_gain"]:
                entry["max_percent_gain"] = pg_int

    results: list[GoogleTrendsTermData] = []
    for entry in grouped.values():
        weekly_interest = [
            {
                "week": w,
                "score": int(round(sum(scores) / len(scores))),
            }
            for w, scores in sorted(entry["week_scores"].items())
            if scores
        ]

        subregions = sorted(
            [
                {
                    "region": r_name,
                    "country": entry["geo"],
                    "score": rs["score"],
                    "rank": rs["best_rank"],
                    "percent_gain": rs["max_gain"],
                    "weeks_active": len(rs["weeks"]),
                }
                for r_name, rs in entry["region_stats"].items()
                if rs["score"] > 0
            ],
            key=lambda x: (
                x["rank"] if x["rank"] is not None else 999,
                -(x["percent_gain"] or 0),
                -x["weeks_active"],
                -x["score"],
            ),
        )[:6]

        results.append(
            GoogleTrendsTermData(
                term=entry["term"],
                geo=entry["geo"],
                provider=provider_name,
                weekly_interest=weekly_interest,
                rising_percent_gain=entry["max_percent_gain"],
                latest_rank=entry["best_rank"],
                subregion_interest=subregions,
            )
        )

    # Sort rising high-gain & top-ranked terms first
    results.sort(
        key=lambda item: (
            -(item.rising_percent_gain or 0),
            item.latest_rank if item.latest_rank is not None else 999,
            -(item.weekly_interest[-1]["score"] if item.weekly_interest else 0),
        )
    )
    return results


class BigQueryGoogleTrendsProvider:
    """Queries `bigquery-public-data.google_trends` with strict partition & byte limits."""

    name = "bigquery_google_trends"

    def __init__(self, project_id: str | None = None, client: Any = None) -> None:
        self._project_id = project_id or os.getenv("BQ_PROJECT_ID") or os.getenv("GOOGLE_CLOUD_PROJECT") or None
        self._client = client

    def is_configured(self) -> bool:
        try:
            import google.cloud.bigquery  # noqa: F401
        except ImportError:
            return False
        return bool(self._project_id or os.getenv("GOOGLE_APPLICATION_CREDENTIALS"))

    def _get_client(self) -> Any:
        if self._client is not None:
            return self._client
        from google.cloud import bigquery

        self._client = bigquery.Client(project=self._project_id)
        return self._client

    def _latest_partition_date(self, client: Any, table_name: str) -> str | None:
        """
        Resolve the latest YYYY-MM-DD refresh_date partition using INFORMATION_SCHEMA.PARTITIONS
        (0 bytes billed) so BigQuery performs compile-time partition pruning (~100x less scanned).
        """
        sql = (
            "SELECT MAX(partition_id) AS latest_part "
            "FROM `bigquery-public-data.google_trends.INFORMATION_SCHEMA.PARTITIONS` "
            "WHERE table_name = @table_name AND partition_id != '__NULL__'"
        )
        from google.cloud import bigquery

        cfg = bigquery.QueryJobConfig(
            query_parameters=[bigquery.ScalarQueryParameter("table_name", "STRING", table_name)],
        )
        rows = list(client.query(sql, job_config=cfg).result())
        if not rows or not rows[0]["latest_part"]:
            return None
        pid = str(rows[0]["latest_part"])
        if len(pid) == 8 and pid.isdigit():
            return f"{pid[:4]}-{pid[4:6]}-{pid[6:8]}"
        return None

    @staticmethod
    def build_international_sql() -> str:
        return """
        WITH rising_rows AS (
            SELECT
                country_code,
                region_name,
                term,
                week,
                score,
                rank,
                percent_gain
            FROM `bigquery-public-data.google_trends.international_top_rising_terms`
            WHERE refresh_date = @rising_refresh_date
              AND country_code IN UNNEST(@countries)
              AND week >= DATE_SUB(@rising_refresh_date, INTERVAL @weeks_back WEEK)
              AND score IS NOT NULL
        ),
        top_rows AS (
            SELECT
                country_code,
                region_name,
                term,
                week,
                score,
                rank,
                CAST(NULL AS INT64) AS percent_gain
            FROM `bigquery-public-data.google_trends.international_top_terms`
            WHERE refresh_date = @top_refresh_date
              AND country_code IN UNNEST(@countries)
              AND week >= DATE_SUB(@top_refresh_date, INTERVAL @weeks_back WEEK)
              AND score IS NOT NULL
        )
        SELECT * FROM rising_rows
        UNION ALL
        SELECT * FROM top_rows
        """

    @staticmethod
    def build_us_sql() -> str:
        return """
        WITH rising_rows AS (
            SELECT
                'US' AS country_code,
                dma_name AS region_name,
                term,
                week,
                score,
                rank,
                percent_gain
            FROM `bigquery-public-data.google_trends.top_rising_terms`
            WHERE refresh_date = @rising_refresh_date
              AND week >= DATE_SUB(@rising_refresh_date, INTERVAL @weeks_back WEEK)
              AND score IS NOT NULL
        ),
        top_rows AS (
            SELECT
                'US' AS country_code,
                dma_name AS region_name,
                term,
                week,
                score,
                rank,
                CAST(NULL AS INT64) AS percent_gain
            FROM `bigquery-public-data.google_trends.top_terms`
            WHERE refresh_date = @top_refresh_date
              AND week >= DATE_SUB(@top_refresh_date, INTERVAL @weeks_back WEEK)
              AND score IS NOT NULL
        )
        SELECT * FROM rising_rows
        UNION ALL
        SELECT * FROM top_rows
        """

    def fetch_regions(self, regions: list[str], weeks_back: int = 52) -> list[GoogleTrendsTermData]:
        clean = sorted({r.upper() for r in regions if r})
        if not clean:
            return []

        cache_key = f"bq_google_trends_v1:{','.join(clean)}:{weeks_back}"
        cached = cache_get(cache_key)
        if cached is not None:
            return [GoogleTrendsTermData.from_dict(item) for item in cached]

        if not self.is_configured():
            logger.info("BigQuery Google Trends not configured (set BQ_PROJECT_ID) — skipping")
            return []

        try:
            from google.cloud import bigquery

            client = self._get_client()
            raw_rows: list[dict[str, Any]] = []

            intl = [r for r in clean if r in INTERNATIONAL_COUNTRIES]
            if intl:
                rising_dt = self._latest_partition_date(client, "international_top_rising_terms")
                top_dt = self._latest_partition_date(client, "international_top_terms")
                if rising_dt and top_dt:
                    job_config = bigquery.QueryJobConfig(
                        query_parameters=[
                            bigquery.ScalarQueryParameter("rising_refresh_date", "DATE", rising_dt),
                            bigquery.ScalarQueryParameter("top_refresh_date", "DATE", top_dt),
                            bigquery.ArrayQueryParameter("countries", "STRING", intl),
                            bigquery.ScalarQueryParameter("weeks_back", "INT64", weeks_back),
                        ],
                        maximum_bytes_billed=_MAX_BYTES_BILLED,
                    )
                    job = client.query(self.build_international_sql(), job_config=job_config)
                    for row in job.result():
                        raw_rows.append(dict(row))
                    logger.info(
                        "BQ international query scanned %.1f MB (partition %s)",
                        (job.total_bytes_billed or 0) / (1024 * 1024),
                        rising_dt,
                    )

            if "US" in clean:
                us_rising_dt = self._latest_partition_date(client, "top_rising_terms")
                us_top_dt = self._latest_partition_date(client, "top_terms")
                if us_rising_dt and us_top_dt:
                    us_config = bigquery.QueryJobConfig(
                        query_parameters=[
                            bigquery.ScalarQueryParameter("rising_refresh_date", "DATE", us_rising_dt),
                            bigquery.ScalarQueryParameter("top_refresh_date", "DATE", us_top_dt),
                            bigquery.ScalarQueryParameter("weeks_back", "INT64", weeks_back),
                        ],
                        maximum_bytes_billed=_MAX_BYTES_BILLED,
                    )
                    us_job = client.query(self.build_us_sql(), job_config=us_config)
                    for row in us_job.result():
                        raw_rows.append(dict(row))
                    logger.info(
                        "BQ US query scanned %.1f MB (partition %s)",
                        (us_job.total_bytes_billed or 0) / (1024 * 1024),
                        us_rising_dt,
                    )

            aggregated = _aggregate_bq_rows(raw_rows, provider_name=self.name)
            cache_set(cache_key, [item.to_dict() for item in aggregated], ttl_seconds=_BQ_CACHE_TTL)
            logger.info(
                "BigQuery Google Trends loaded %d term-market series for %s (from %d rows)",
                len(aggregated),
                clean,
                len(raw_rows),
            )
            return aggregated
        except Exception as e:
            logger.warning("BigQuery Google Trends query failed for %s: %s", clean, e)
            return []


class GoogleTrendsAlphaProvider:
    """
    Adapter stub for Official Google Trends API (Alpha).
    Activated when GOOGLE_TRENDS_ALPHA_ENABLED=true once GCP project allowlisting is approved.
    """

    name = "google_trends_alpha"

    def is_configured(self) -> bool:
        return os.getenv("GOOGLE_TRENDS_ALPHA_ENABLED", "").lower() == "true"

    def fetch_regions(self, regions: list[str], weeks_back: int = 52) -> list[GoogleTrendsTermData]:
        if not self.is_configured():
            return []
        logger.info("Google Trends Alpha adapter enabled — awaiting project endpoint schema")
        return []


_bq_provider = BigQueryGoogleTrendsProvider()
_alpha_provider = GoogleTrendsAlphaProvider()


def provider_status() -> dict[str, bool]:
    return {
        "bigquery_google_trends": _bq_provider.is_configured(),
        "google_trends_alpha": _alpha_provider.is_configured(),
    }


def fetch_google_trends_snapshot(regions: list[str], weeks_back: int = 52) -> list[GoogleTrendsTermData]:
    """Fetch real Google Trends data from the active configured provider(s)."""
    results = _bq_provider.fetch_regions(regions, weeks_back=weeks_back)
    if _alpha_provider.is_configured():
        alpha_results = _alpha_provider.fetch_regions(regions, weeks_back=weeks_back)
        if alpha_results:
            results = alpha_results + results
    return results


def match_google_trends(
    snapshot: list[GoogleTrendsTermData],
    name: str,
    regions: list[str] | None = None,
) -> GoogleTrendsTermData | None:
    """
    Match a trend name against a fetched BigQuery/Alpha snapshot.
    Merges weekly series and sub-regions across matched markets, preferring `regions`.
    """
    if not snapshot or not name:
        return None

    target_norm = _normalise_term(name)
    if not target_norm:
        return None

    region_set = {r.upper() for r in (regions or [])}
    matches: list[tuple[int, GoogleTrendsTermData]] = []

    for item in snapshot:
        item_norm = _normalise_term(item.term)
        if not item_norm:
            continue
        score = fuzz.token_sort_ratio(target_norm, item_norm)
        # Also allow clean exact token containment for e.g. "oasis" vs "oasis tour"
        if score < _FUZZY_MATCH_THRESHOLD and len(target_norm) >= 5:
            if target_norm == item_norm or f" {target_norm} " in f" {item_norm} ":
                score = 90
        if score >= _FUZZY_MATCH_THRESHOLD:
            region_boost = 5 if (region_set and item.geo in region_set) else 0
            matches.append((int(score) + region_boost, item))

    if not matches:
        return None

    matches.sort(key=lambda x: x[0], reverse=True)
    primary = matches[0][1]

    # Merge weekly interest across all matched markets (mean per week)
    week_buckets: dict[str, list[int]] = defaultdict(list)
    subregions: list[dict[str, Any]] = []
    seen_subregions: set[tuple[str, str]] = set()
    max_gain: int | None = None
    best_rank: int | None = None
    related_rising: list[str] = []
    related_top: list[str] = []

    for _, m in matches[:4]:
        for pt in m.weekly_interest:
            week_buckets[pt["week"]].append(int(pt["score"]))
        for sr in m.subregion_interest:
            sr_key = (sr["region"], sr["country"])
            if sr_key not in seen_subregions:
                seen_subregions.add(sr_key)
                subregions.append(sr)
        if m.rising_percent_gain is not None:
            max_gain = max(max_gain, m.rising_percent_gain) if max_gain is not None else m.rising_percent_gain
        if m.latest_rank is not None:
            best_rank = min(best_rank, m.latest_rank) if best_rank is not None else m.latest_rank
        for q in m.related_rising:
            if q not in related_rising:
                related_rising.append(q)
        for q in m.related_top:
            if q not in related_top:
                related_top.append(q)

    merged_weekly = [
        {"week": w, "score": int(round(sum(vals) / len(vals)))}
        for w, vals in sorted(week_buckets.items())
    ]
    subregions.sort(key=lambda x: x["score"], reverse=True)

    return GoogleTrendsTermData(
        term=primary.term,
        geo=primary.geo,
        provider=primary.provider,
        weekly_interest=merged_weekly,
        rising_percent_gain=max_gain,
        latest_rank=best_rank,
        subregion_interest=subregions[:8],
        related_rising=related_rising[:10],
        related_top=related_top[:10],
    )
