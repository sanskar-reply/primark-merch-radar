from src.engine.scorer import (
    buzz_metrics,
    calculate_slope,
    compute_blended_metrics,
    google_trends_metrics,
)
from src.models.trend import Recommendation


def _gt_series(scores: list[int]) -> list[dict]:
    return [{"week": f"2026-01-{i + 1:02d}", "score": s} for i, s in enumerate(scores)]


def _yt_series(counts: list[int]) -> list[dict]:
    return [{"week": f"2026-01-{i + 1:02d}", "youtube": c} for i, c in enumerate(counts)]


def test_calculate_slope_rising_falling_flat():
    assert calculate_slope([10, 20, 30, 40, 50, 60, 70, 80], last_n_weeks=4) > 0
    assert calculate_slope([80, 70, 60, 50, 40, 30, 20, 10], last_n_weeks=4) < 0
    assert abs(calculate_slope([50, 50, 50, 50, 50, 50, 50, 50], last_n_weeks=4)) < 0.1
    assert calculate_slope([50], last_n_weeks=4) == 0.0


def test_google_trends_metrics_rising():
    # Prior 4w avg = 30, last 4w avg = 60 -> +100% momentum, peak 85 earlier -> headroom
    gt = _gt_series([85, 40, 30, 30, 30, 30, 50, 55, 65, 70])
    m = google_trends_metrics(gt)
    assert m["momentum_pct"] == 100.0
    assert m["peak_score"] == 85
    assert m["current_score"] == 70
    assert m["data_weeks"] == 10


def test_blended_dual_buy_recommendation():
    # Both Google Trends and YouTube rising strongly with headroom below peak
    gt = _gt_series([95, 25, 25, 25, 25, 50, 60, 70, 75])
    yt = _yt_series([40, 10, 10, 10, 10, 20, 25, 30, 32])
    res = compute_blended_metrics(gt, yt)
    assert res["has_real_data"] is True
    assert res["data_completeness"] == "dual"
    assert res["recommendation"] == Recommendation.BUY
    assert 0.5 <= res["confidence"] <= 1.0


def test_blended_gt_only_remove_recommendation():
    # Declining Google Trends for >=4 weeks since peak
    gt = _gt_series([95, 90, 80, 70, 60, 50, 40, 30, 20, 15, 10, 8, 5])
    res = compute_blended_metrics(gt, [])
    assert res["has_real_data"] is True
    assert res["data_completeness"] == "google_trends"
    assert res["recommendation"] == Recommendation.REMOVE
    assert res["momentum_pct"] < -20.0


def test_blended_youtube_only_watch_when_flat():
    yt = _yt_series([10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10])
    res = compute_blended_metrics([], yt)
    assert res["has_real_data"] is True
    assert res["data_completeness"] == "youtube"
    assert res["recommendation"] == Recommendation.WATCH


def test_blended_insufficient_data_never_fabricates():
    res = compute_blended_metrics([], [])
    assert res["has_real_data"] is False
    assert res["data_completeness"] == "insufficient"
    assert res["recommendation"] == Recommendation.WATCH
    assert res["confidence"] == 0.0
    assert res["momentum_pct"] == 0.0


def test_buzz_metrics_empty():
    m = buzz_metrics([])
    assert m["data_weeks"] == 0
    assert m["momentum_pct"] == 0.0


def test_youtube_week_label_aligns_to_sunday() -> None:
    from datetime import datetime, timezone

    from src.collectors.social_history import _week_label

    # Thursday 3 Dec 2026 should align to Sunday 29 Nov 2026 (matching BigQuery)
    assert _week_label(datetime(2026, 12, 3, 12, 0, tzinfo=timezone.utc)) == "2026-11-29"
    # Sunday itself stays on the same date
    assert _week_label(datetime(2026, 11, 29, 0, 0, tzinfo=timezone.utc)) == "2026-11-29"


def test_youtube_quota_failure_is_not_negative_cached(monkeypatch) -> None:
    from src.collectors import social_history as sh

    written: list[tuple[str, object]] = []
    monkeypatch.setenv("YOUTUBE_API_KEY", "fake-key")
    monkeypatch.setattr(sh, "cache_get", lambda key: None)
    monkeypatch.setattr(sh, "cache_set", lambda key, val, ttl_seconds=0: written.append((key, val)))

    class _FailingSearch:
        def list(self, **kwargs):
            return self

        def execute(self):
            raise RuntimeError("HttpError 403 quotaExceeded")

    class _FakeYT:
        def search(self):
            return _FailingSearch()

    monkeypatch.setattr(sh, "build", lambda *a, **kw: _FakeYT())

    res = sh.fetch_youtube_history("Grand Theft Auto")
    assert res == {}
    assert written == []
