from src.collectors.google_trends_provider import GoogleTrendsTermData
from src.engine.market_compare import (
    compute_commercial_multiplier,
    filter_obvious_noise,
    score_spillover_candidates,
)


def test_filter_obvious_noise_drops_sports_fixtures():
    items = [
        GoogleTrendsTermData(term="chelsea vs palace", geo="GB"),
        GoogleTrendsTermData(term="bayern – hertha", geo="DE"),
        GoogleTrendsTermData(term="Grand Theft Auto 6", geo="GB"),
    ]
    cleaned = filter_obvious_noise(items)
    assert [c.term for c in cleaned] == ["Grand Theft Auto 6"]


def test_commercial_multiplier_spain_to_uk():
    m = compute_commercial_multiplier("ES", "GB")
    # UK has 195 vs 65 stores (3.0x), $51k vs $34k GDP/cap (1.5x), 68.3M vs 48.6M pop (~1.41x)
    assert m["store_ratio"] == 3.0
    assert m["gdp_ratio"] == 1.5
    assert m["population_ratio"] > 1.3
    assert m["composite_multiplier"] > 2.0


def test_score_spillover_candidates_prioritises_untapped_target_headroom():
    es_items = [
        GoogleTrendsTermData(
            term="Rosalia Tour",
            geo="ES",
            weekly_interest=[{"week": "2026-11-23", "score": 60}, {"week": "2026-11-30", "score": 92}],
            rising_percent_gain=480,
            latest_rank=2,
            subregion_interest=[{"region": "Madrid", "country": "ES", "score": 98}],
        ),
        GoogleTrendsTermData(
            term="Already Saturated",
            geo="ES",
            weekly_interest=[{"week": "2026-11-23", "score": 80}, {"week": "2026-11-30", "score": 85}],
            rising_percent_gain=120,
            latest_rank=6,
        ),
    ]
    gb_items = [
        GoogleTrendsTermData(
            term="Already Saturated",
            geo="GB",
            weekly_interest=[{"week": "2026-11-23", "score": 90}, {"week": "2026-11-30", "score": 96}],
            latest_rank=1,
        ),
    ]

    opps = score_spillover_candidates(es_items, gb_items, "ES", "GB", limit=5)
    assert len(opps) == 2
    assert opps[0]["term"] == "Rosalia Tour"
    assert opps[0]["opportunity_score"] > opps[1]["opportunity_score"]
    assert opps[0]["commercial_multiplier"] > 2.0
    assert len(opps[0]["dual_series"]) == 2
