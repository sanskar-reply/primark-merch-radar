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
