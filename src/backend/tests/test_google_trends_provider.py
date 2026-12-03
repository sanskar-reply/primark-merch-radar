from datetime import date

from src.collectors.google_trends_provider import (
    BigQueryGoogleTrendsProvider,
    _aggregate_bq_rows,
    match_google_trends,
)


def test_bq_sql_has_partition_and_week_guards():
    intl_sql = BigQueryGoogleTrendsProvider.build_international_sql()
    assert "refresh_date" in intl_sql
    assert "international_top_rising_terms" in intl_sql
    assert "international_top_terms" in intl_sql
    assert "@countries" in intl_sql
    assert "@weeks_back" in intl_sql

    us_sql = BigQueryGoogleTrendsProvider.build_us_sql()
    assert "refresh_date" in us_sql
    assert "top_rising_terms" in us_sql
    assert "top_terms" in us_sql


def test_aggregate_bq_rows_builds_weekly_curve_and_subregions():
    rows = [
        {
            "country_code": "GB",
            "region_name": "England",
            "term": "Oasis",
            "week": date(2026, 10, 5),
            "score": 40,
            "rank": 5,
            "percent_gain": 350,
        },
        {
            "country_code": "GB",
            "region_name": "Scotland",
            "term": "Oasis",
            "week": date(2026, 10, 5),
            "score": 60,
            "rank": 4,
            "percent_gain": 350,
        },
        {
            "country_code": "GB",
            "region_name": "England",
            "term": "Oasis",
            "week": date(2026, 10, 12),
            "score": 92,
            "rank": 2,
            "percent_gain": 480,
        },
        {
            "country_code": "GB",
            "region_name": "Wales",
            "term": "Oasis",
            "week": date(2026, 10, 12),
            "score": 78,
            "rank": 3,
            "percent_gain": 420,
        },
    ]

    aggregated = _aggregate_bq_rows(rows)
    assert len(aggregated) == 1
    oasis = aggregated[0]
    assert oasis.term == "Oasis"
    assert oasis.geo == "GB"
    assert oasis.rising_percent_gain == 480
    assert oasis.latest_rank == 2
    assert oasis.weekly_interest == [
        {"week": "2026-10-05", "score": 50},
        {"week": "2026-10-12", "score": 85},
    ]
    assert oasis.subregion_interest[0]["region"] == "England"
    assert oasis.subregion_interest[0]["rank"] == 2
    assert oasis.subregion_interest[0]["percent_gain"] == 480
    assert oasis.subregion_interest[0]["weeks_active"] == 2


def test_match_google_trends_merges_markets():
    rows = [
        {
            "country_code": "GB",
            "region_name": "England",
            "term": "Wicked Movie",
            "week": date(2026, 11, 2),
            "score": 80,
            "rank": 3,
            "percent_gain": 250,
        },
        {
            "country_code": "IE",
            "region_name": "Leinster",
            "term": "Wicked Movie",
            "week": date(2026, 11, 2),
            "score": 90,
            "rank": 1,
            "percent_gain": 300,
        },
    ]
    snapshot = _aggregate_bq_rows(rows)
    matched = match_google_trends(snapshot, "Wicked Movie", ["GB", "IE"])
    assert matched is not None
    assert matched.latest_rank == 1
    assert matched.rising_percent_gain == 300
    assert matched.weekly_interest == [{"week": "2026-11-02", "score": 85}]
    assert len(matched.subregion_interest) == 2
