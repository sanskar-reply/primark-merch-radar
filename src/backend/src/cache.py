import json
import logging
import os
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

_DB_PATH = os.getenv("CACHE_DB_PATH", "./data/cache.db")
_GCS_BUCKET = os.getenv("CACHE_GCS_BUCKET", "").strip()
_GCS_BLOB = os.getenv("CACHE_GCS_BLOB", "cache.db")

_conn: sqlite3.Connection | None = None
_db_lock = threading.Lock()
_sync_lock = threading.Lock()
_last_sync_ts = 0.0
_SYNC_MIN_INTERVAL = 5.0  # debounce rapid writes to GCS

# Key prefixes that should always trigger a GCS backup
_IMPORTANT_PREFIXES = (
    "dashboard_snapshot",
    "trend_design:",
    "ai_tech_pack:",
    "design:",
    "v3_social_history:",
    "v2_yt:",
    "bq_google_trends_v1:",
    "trend_history_log",
    "buyer_watchlist",
)


def _download_from_gcs() -> None:
    if not _GCS_BUCKET:
        return
    try:
        from google.cloud import storage

        client = storage.Client()
        blob = client.bucket(_GCS_BUCKET).blob(_GCS_BLOB)
        if blob.exists():
            Path(_DB_PATH).parent.mkdir(parents=True, exist_ok=True)
            blob.download_to_filename(_DB_PATH)
            logger.info("Restored SQLite cache from gs://%s/%s", _GCS_BUCKET, _GCS_BLOB)
        else:
            logger.info("No existing cache at gs://%s/%s — starting fresh", _GCS_BUCKET, _GCS_BLOB)
    except Exception as e:
        logger.warning("Could not restore cache from GCS (starting fresh): %s", e)


def _upload_to_gcs_now() -> None:
    global _last_sync_ts
    if not _GCS_BUCKET or _conn is None:
        return
    if not _sync_lock.acquire(blocking=False):
        return
    try:
        from google.cloud import storage

        tmp_copy = f"{_DB_PATH}.upload.tmp"
        with _db_lock:
            dst = sqlite3.connect(tmp_copy)
            _conn.backup(dst)
            dst.close()

        client = storage.Client()
        client.bucket(_GCS_BUCKET).blob(_GCS_BLOB).upload_from_filename(tmp_copy)
        _last_sync_ts = time.time()
        try:
            Path(tmp_copy).unlink(missing_ok=True)
        except OSError:
            pass
        logger.debug("Synced SQLite cache to gs://%s/%s", _GCS_BUCKET, _GCS_BLOB)
    except Exception as e:
        logger.warning("Failed to sync cache to GCS: %s", e)
    finally:
        _sync_lock.release()


def _schedule_gcs_sync(key: str) -> None:
    if not _GCS_BUCKET:
        return
    is_important = key.startswith(_IMPORTANT_PREFIXES)
    if not is_important and (time.time() - _last_sync_ts) < _SYNC_MIN_INTERVAL:
        return
    threading.Thread(target=_upload_to_gcs_now, daemon=True).start()


def _get_conn() -> sqlite3.Connection:
    global _conn
    if _conn is None:
        with _db_lock:
            if _conn is None:
                Path(_DB_PATH).parent.mkdir(parents=True, exist_ok=True)
                _download_from_gcs()
                _conn = sqlite3.connect(_DB_PATH, check_same_thread=False)
                _conn.execute(
                    """CREATE TABLE IF NOT EXISTS cache (
                        key TEXT PRIMARY KEY,
                        value TEXT,
                        expires_at REAL
                    )"""
                )
                _conn.execute("CREATE INDEX IF NOT EXISTS idx_expires ON cache(expires_at)")
                _conn.execute(
                    """CREATE TABLE IF NOT EXISTS trend_history_log (
                        logged_date TEXT NOT NULL,
                        trend_id TEXT NOT NULL,
                        name TEXT NOT NULL,
                        vertical TEXT NOT NULL DEFAULT 'Music',
                        regions_json TEXT NOT NULL DEFAULT '[]',
                        recommendation TEXT NOT NULL DEFAULT 'WATCH',
                        confidence REAL NOT NULL DEFAULT 0.0,
                        slope_4w REAL NOT NULL DEFAULT 0.0,
                        gt_rank INTEGER,
                        gt_percent_gain INTEGER,
                        yt_videos_13w INTEGER NOT NULL DEFAULT 0,
                        data_completeness TEXT NOT NULL DEFAULT 'insufficient',
                        summary TEXT NOT NULL DEFAULT '',
                        PRIMARY KEY (logged_date, trend_id)
                    )"""
                )
                _conn.execute(
                    "CREATE INDEX IF NOT EXISTS idx_history_date ON trend_history_log(logged_date)"
                )
                _conn.execute(
                    """CREATE TABLE IF NOT EXISTS buyer_watchlist (
                        user_email TEXT NOT NULL,
                        trend_id TEXT NOT NULL,
                        status TEXT NOT NULL DEFAULT 'watching',
                        updated_at TEXT NOT NULL,
                        PRIMARY KEY (user_email, trend_id)
                    )"""
                )
                _conn.commit()
    return _conn


def cache_get(key: str) -> Any | None:
    conn = _get_conn()
    with _db_lock:
        row = conn.execute("SELECT value, expires_at FROM cache WHERE key = ?", (key,)).fetchone()
        if row is None:
            return None
        value, expires_at = row
        if expires_at < time.time():
            conn.execute("DELETE FROM cache WHERE key = ?", (key,))
            conn.commit()
            return None
    return json.loads(value)


def cache_get_many(keys: list[str]) -> dict[str, Any]:
    """Fetch multiple cache keys in a single SQLite query (avoids N+1 queries)."""
    unique_keys = list(dict.fromkeys(k for k in keys if k))
    if not unique_keys:
        return {}
    conn = _get_conn()
    now = time.time()
    placeholders = ",".join("?" for _ in unique_keys)
    expired: list[str] = []
    raw_hits: list[tuple[str, str]] = []
    with _db_lock:
        rows = conn.execute(
            f"SELECT key, value, expires_at FROM cache WHERE key IN ({placeholders})",
            unique_keys,
        ).fetchall()
        for k, value, expires_at in rows:
            if expires_at < now:
                expired.append(k)
            else:
                raw_hits.append((k, value))
        if expired:
            exp_placeholders = ",".join("?" for _ in expired)
            conn.execute(f"DELETE FROM cache WHERE key IN ({exp_placeholders})", expired)
            conn.commit()
    return {k: json.loads(v) for k, v in raw_hits}


def cache_set(key: str, value: Any, ttl_seconds: int) -> None:
    conn = _get_conn()
    with _db_lock:
        conn.execute(
            "INSERT OR REPLACE INTO cache (key, value, expires_at) VALUES (?, ?, ?)",
            (key, json.dumps(value, default=str), time.time() + ttl_seconds),
        )
        conn.commit()
    _schedule_gcs_sync(key)


def cache_delete(key: str) -> None:
    conn = _get_conn()
    with _db_lock:
        conn.execute("DELETE FROM cache WHERE key = ?", (key,))
        conn.commit()
    _schedule_gcs_sync(key)


def cache_clear_expired() -> None:
    conn = _get_conn()
    with _db_lock:
        conn.execute("DELETE FROM cache WHERE expires_at < ?", (time.time(),))
        conn.commit()


def log_trend_snapshot(logged_date: str, trends: list[dict[str, Any]]) -> int:
    """
    Idempotently record today's discovered trends into `trend_history_log`
    so buyers can audit what was trending over any tunable window (7d/14d/30d/90d).
    """
    if not trends:
        return 0
    conn = _get_conn()
    rows = []
    for t in trends:
        social = t.get("social_history") or []
        yt_total = sum(int(p.get("youtube", 0)) for p in social if isinstance(p, dict))
        rec = t.get("recommendation", "WATCH")
        if hasattr(rec, "value"):
            rec = rec.value
        rows.append(
            (
                logged_date[:10],
                str(t.get("id", "")),
                str(t.get("name", "")),
                str(t.get("vertical") or "Music"),
                json.dumps(t.get("regions") or []),
                str(rec),
                float(t.get("confidence", 0.0)),
                float(t.get("slope_4w", 0.0)),
                t.get("google_trends_rank"),
                t.get("google_trends_percent_gain"),
                yt_total,
                str(t.get("data_completeness") or "insufficient"),
                str(t.get("summary") or "")[:300],
            )
        )
    with _db_lock:
        conn.executemany(
            """INSERT OR REPLACE INTO trend_history_log (
                logged_date, trend_id, name, vertical, regions_json,
                recommendation, confidence, slope_4w, gt_rank,
                gt_percent_gain, yt_videos_13w, data_completeness, summary
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            rows,
        )
        conn.commit()
    _schedule_gcs_sync("trend_history_log")
    return len(rows)


def query_trend_history(days: int = 7, region: str | None = None) -> dict[str, Any]:
    """
    Query `trend_history_log` over the last `days` (tunable window: 7, 14, 30, 90)
    and compute chronological snapshots + movers (new entrants, upgraded to BUY, fading/dropped).
    """
    from datetime import datetime, timedelta, timezone

    clamped_days = max(1, min(days, 365))
    cutoff = (datetime.now(tz=timezone.utc) - timedelta(days=clamped_days)).strftime("%Y-%m-%d")
    region_upper = region.upper() if region and region.upper() != "ALL" else None

    conn = _get_conn()
    with _db_lock:
        raw_rows = conn.execute(
            """SELECT logged_date, trend_id, name, vertical, regions_json,
                      recommendation, confidence, slope_4w, gt_rank,
                      gt_percent_gain, yt_videos_13w, data_completeness, summary
               FROM trend_history_log
               WHERE logged_date >= ?
               ORDER BY logged_date DESC, confidence DESC""",
            (cutoff,),
        ).fetchall()

    by_date: dict[str, list[dict[str, Any]]] = {}
    for r in raw_rows:
        regions = json.loads(r[4] or "[]")
        if region_upper and region_upper not in regions:
            continue
        item = {
            "logged_date": r[0],
            "trend_id": r[1],
            "name": r[2],
            "vertical": r[3],
            "regions": regions,
            "recommendation": r[5],
            "confidence": r[6],
            "slope_4w": r[7],
            "gt_rank": r[8],
            "gt_percent_gain": r[9],
            "yt_videos_13w": r[10],
            "data_completeness": r[11],
            "summary": r[12],
        }
        by_date.setdefault(r[0], []).append(item)

    sorted_dates = sorted(by_date.keys(), reverse=True)
    snapshots = [{"date": d, "count": len(by_date[d]), "trends": by_date[d]} for d in sorted_dates]

    new_entrants: list[dict[str, Any]] = []
    upgraded_to_buy: list[dict[str, Any]] = []
    fading_or_dropped: list[dict[str, Any]] = []

    if len(sorted_dates) >= 2:
        latest_map = {t["trend_id"]: t for t in by_date[sorted_dates[0]]}
        earliest_map = {t["trend_id"]: t for t in by_date[sorted_dates[-1]]}

        for tid, item in latest_map.items():
            if tid not in earliest_map:
                new_entrants.append(item)
            elif item["recommendation"] == "BUY" and earliest_map[tid]["recommendation"] != "BUY":
                upgraded_to_buy.append(item)

        for tid, old_item in earliest_map.items():
            if tid not in latest_map or latest_map[tid]["recommendation"] == "REMOVE":
                fading_or_dropped.append(old_item)
    elif len(sorted_dates) == 1:
        new_entrants = [t for t in by_date[sorted_dates[0]] if t["recommendation"] == "BUY"][:5]

    return {
        "days": clamped_days,
        "region": region_upper or "ALL",
        "dates_logged": len(sorted_dates),
        "total_entries": sum(len(v) for v in by_date.values()),
        "snapshots_by_date": snapshots,
        "movers": {
            "new_entrants": new_entrants[:10],
            "upgraded_to_buy": upgraded_to_buy[:10],
            "fading_or_dropped": fading_or_dropped[:10],
        },
    }


def get_buyer_watchlist(user_email: str) -> dict[str, dict[str, str]]:
    """Return {trend_id: {status, updated_at}} for a signed-in buyer."""
    conn = _get_conn()
    with _db_lock:
        rows = conn.execute(
            "SELECT trend_id, status, updated_at FROM buyer_watchlist WHERE user_email = ? ORDER BY updated_at DESC",
            (user_email.lower(),),
        ).fetchall()
    return {r[0]: {"status": r[1], "updated_at": r[2]} for r in rows}


def set_buyer_watchlist_status(user_email: str, trend_id: str, status: str | None) -> dict[str, dict[str, str]]:
    """
    Set buyer's pipeline status for a trend:
      'watching' | 'shortlisted' | 'approved' | None (removes from watchlist).
    """
    from datetime import datetime, timezone

    conn = _get_conn()
    email = user_email.lower()
    with _db_lock:
        if not status or status == "none":
            conn.execute(
                "DELETE FROM buyer_watchlist WHERE user_email = ? AND trend_id = ?",
                (email, trend_id),
            )
        else:
            now = datetime.now(tz=timezone.utc).isoformat()
            conn.execute(
                """INSERT OR REPLACE INTO buyer_watchlist (user_email, trend_id, status, updated_at)
                   VALUES (?, ?, ?, ?)""",
                (email, trend_id, status, now),
            )
        conn.commit()
    _schedule_gcs_sync("buyer_watchlist")
    return get_buyer_watchlist(email)
