from datetime import datetime, timedelta, timezone

from src.cache import log_trend_snapshot, query_trend_history


def test_history_log_idempotent_and_tunable_window(monkeypatch, tmp_path):
    # Isolate SQLite DB in temp dir for zero side-effects
    import src.cache as cache_mod

    monkeypatch.setattr(cache_mod, "_DB_PATH", str(tmp_path / "test_cache.db"))
    monkeypatch.setattr(cache_mod, "_conn", None)
    monkeypatch.setattr(cache_mod, "_GCS_BUCKET", "")

    today = datetime.now(tz=timezone.utc).strftime("%Y-%m-%d")
    three_days_ago = (datetime.now(tz=timezone.utc) - timedelta(days=3)).strftime("%Y-%m-%d")
    twenty_days_ago = (datetime.now(tz=timezone.utc) - timedelta(days=20)).strftime("%Y-%m-%d")

    log_trend_snapshot(
        twenty_days_ago,
        [
            {"id": "old_hit", "name": "Old Hit", "vertical": "Music", "regions": ["GB"], "recommendation": "BUY", "confidence": 0.8, "slope_4w": 40.0},
        ],
    )
    log_trend_snapshot(
        three_days_ago,
        [
            {"id": "oasis", "name": "Oasis", "vertical": "Music", "regions": ["GB", "IE"], "recommendation": "WATCH", "confidence": 0.5, "slope_4w": 12.0},
            {"id": "fading_act", "name": "Fading Act", "vertical": "Music", "regions": ["GB"], "recommendation": "WATCH", "confidence": 0.4, "slope_4w": -5.0},
        ],
    )
    # Re-log today (including duplicate idempotent call)
    today_items = [
        {"id": "oasis", "name": "Oasis", "vertical": "Music", "regions": ["GB", "IE"], "recommendation": "BUY", "confidence": 0.9, "slope_4w": 65.0, "google_trends_percent_gain": 450},
        {"id": "gta_6", "name": "GTA 6", "vertical": "Film & Gaming", "regions": ["GB", "FR"], "recommendation": "BUY", "confidence": 0.95, "slope_4w": 150.0},
    ]
    assert log_trend_snapshot(today, today_items) == 2
    assert log_trend_snapshot(today, today_items) == 2  # idempotent upsert

    # 7-day window should exclude 20-days-ago entry and detect movers cleanly
    res_7d = query_trend_history(days=7, region="GB")
    assert res_7d["dates_logged"] == 2
    assert any(m["trend_id"] == "gta_6" for m in res_7d["movers"]["new_entrants"])
    assert any(m["trend_id"] == "oasis" for m in res_7d["movers"]["upgraded_to_buy"])
    assert any(m["trend_id"] == "fading_act" for m in res_7d["movers"]["fading_or_dropped"])

    # 30-day window includes the 20-days-ago snapshot
    res_30d = query_trend_history(days=30, region="GB")
    assert res_30d["dates_logged"] == 3
