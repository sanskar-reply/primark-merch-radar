import os

os.environ["TESTING"] = "1"
os.environ["AUTO_WARM_ON_STARTUP"] = "false"

from fastapi.testclient import TestClient

from src.main import app

client = TestClient(app)


def test_health_endpoint():
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_status_reports_bigquery_and_no_apify():
    resp = client.get("/api/status")
    assert resp.status_code == 200
    connectors = resp.json()["connectors"]
    assert "bigquery_google_trends" in connectors
    assert "google_trends_alpha" in connectors
    assert "apify_social" not in connectors


def test_me_local_preview_and_firebase_auth_guard(monkeypatch):
    monkeypatch.setenv("FIREBASE_AUTH_REQUIRED", "false")
    resp = client.get("/api/me")
    assert resp.status_code == 200
    assert resp.json()["authenticated_via"] == "Local Preview"

    # When FIREBASE_AUTH_REQUIRED=true, missing Bearer token must return 401
    monkeypatch.setenv("FIREBASE_AUTH_REQUIRED", "true")
    resp_unauth = client.get("/api/me")
    assert resp_unauth.status_code == 401

    # Valid mocked Firebase ID token returns verified user profile
    import src.auth as auth_mod

    monkeypatch.setattr(
        auth_mod,
        "_verify_id_token",
        lambda token: {"email": "buyer@reply.com", "name": "Primark Buyer"},
    )
    monkeypatch.setenv("ALLOWED_EMAIL_DOMAINS", "reply.com,primark.com")
    resp_ok = client.get("/api/me", headers={"Authorization": "Bearer fake-valid-jwt"})
    assert resp_ok.status_code == 200
    assert resp_ok.json()["email"] == "buyer@reply.com"
    assert resp_ok.json()["authenticated_via"] == "Firebase Auth (Google SSO)"

    # Disallowed email domain returns 403
    monkeypatch.setattr(
        auth_mod,
        "_verify_id_token",
        lambda token: {"email": "outsider@gmail.com", "name": "Outsider"},
    )
    resp_forbidden = client.get("/api/me", headers={"Authorization": "Bearer fake-outsider-jwt"})
    assert resp_forbidden.status_code == 403


def test_history_endpoint_returns_valid_schema(monkeypatch, tmp_path):
    import src.cache as cache_mod

    monkeypatch.setattr(cache_mod, "_DB_PATH", str(tmp_path / "api_test.db"))
    monkeypatch.setattr(cache_mod, "_conn", None)
    monkeypatch.setattr(cache_mod, "_GCS_BUCKET", "")

    resp = client.get("/api/trends/history?days=14&region=GB")
    assert resp.status_code == 200
    body = resp.json()
    assert body["days"] == 14
    assert body["region"] == "GB"
    assert "snapshots_by_date" in body
    assert "movers" in body


def test_watchlist_crud_endpoints(monkeypatch, tmp_path):
    import src.cache as cache_mod

    monkeypatch.setattr(cache_mod, "_DB_PATH", str(tmp_path / "watchlist_test.db"))
    monkeypatch.setattr(cache_mod, "_conn", None)
    monkeypatch.setattr(cache_mod, "_GCS_BUCKET", "")
    monkeypatch.setenv("FIREBASE_AUTH_REQUIRED", "false")

    # Initially empty
    r0 = client.get("/api/watchlist")
    assert r0.status_code == 200
    assert r0.json()["count"] == 0

    # Save to shortlist
    r1 = client.put("/api/watchlist/gta_6", json={"status": "shortlisted"})
    assert r1.status_code == 200
    assert r1.json()["items"]["gta_6"]["status"] == "shortlisted"

    # Promote to approved 2-week drop
    r2 = client.put("/api/watchlist/gta_6", json={"status": "approved"})
    assert r2.status_code == 200
    assert r2.json()["items"]["gta_6"]["status"] == "approved"

    # Remove from watchlist
    r3 = client.put("/api/watchlist/gta_6", json={"status": "none"})
    assert r3.status_code == 200
    assert r3.json()["count"] == 0


def test_cache_get_many_and_gzip_compression(monkeypatch, tmp_path):
    import src.cache as cache_mod

    monkeypatch.setattr(cache_mod, "_DB_PATH", str(tmp_path / "batch_test.db"))
    monkeypatch.setattr(cache_mod, "_conn", None)
    monkeypatch.setattr(cache_mod, "_GCS_BUCKET", "")

    cache_mod.cache_set("k1", {"a": 1}, ttl_seconds=60)
    cache_mod.cache_set("k2", {"b": 2}, ttl_seconds=60)
    cache_mod.cache_set("expired", {"c": 3}, ttl_seconds=-10)

    hits = cache_mod.cache_get_many(["k1", "k2", "expired", "missing", "k1"])
    assert hits == {"k1": {"a": 1}, "k2": {"b": 2}}

    # Verify GZip middleware compresses large responses (>1000 bytes)
    large_snapshot = {
        "refreshed_at": "2026-12-03T20:00:00Z",
        "trends": [],
        "clusters": [
            {"id": f"c{i}", "name": f"Cluster {i}", "trend_ids": [], "description": "x" * 100}
            for i in range(20)
        ],
        "total_discovered": 20,
        "total_classified_music": 0,
    }
    cache_mod.cache_set("dashboard_snapshot", large_snapshot, ttl_seconds=60)
    resp = client.get("/api/trends", headers={"Accept-Encoding": "gzip"})
    assert resp.status_code == 200
    assert resp.headers.get("content-encoding") == "gzip"
    assert "max-age=30" in resp.headers.get("cache-control", "")
