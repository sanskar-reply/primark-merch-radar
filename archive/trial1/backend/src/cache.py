import json
import os
import sqlite3
import time
from pathlib import Path
from typing import Any

_DB_PATH = os.getenv("CACHE_DB_PATH", "./data/cache.db")
_conn: sqlite3.Connection | None = None


def _get_conn() -> sqlite3.Connection:
    global _conn
    if _conn is None:
        Path(_DB_PATH).parent.mkdir(parents=True, exist_ok=True)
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
    conn.execute(
        "INSERT OR REPLACE INTO cache (key, value, expires_at) VALUES (?, ?, ?)",
        (key, json.dumps(value, default=str), time.time() + ttl_seconds),
    )
    conn.commit()


def cache_delete(key: str) -> None:
    conn = _get_conn()
    conn.execute("DELETE FROM cache WHERE key = ?", (key,))
    conn.commit()


def cache_clear_expired() -> None:
    conn = _get_conn()
    conn.execute("DELETE FROM cache WHERE expires_at < ?", (time.time(),))
    conn.commit()
