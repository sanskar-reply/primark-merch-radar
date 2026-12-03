"""
Firebase Authentication verification for FastAPI.

Production (`FIREBASE_AUTH_REQUIRED=true`):
  - Strictly verifies `Authorization: Bearer <Firebase ID Token>` via `firebase-admin`.
  - Optionally restricts access to `ALLOWED_EMAIL_DOMAINS` (e.g. `reply.com,primark.com`).
  - Returns HTTP 401 on missing/invalid tokens and HTTP 403 on disallowed email domains.

Local Dev (`FIREBASE_AUTH_REQUIRED=false`, default):
  - Still verifies a Bearer token if provided; otherwise falls back to Cloud Run IAP header
    or local preview buyer identity.
"""

from __future__ import annotations

import logging
import os
from typing import Any

from fastapi import HTTPException, Request

logger = logging.getLogger(__name__)

_firebase_initialized = False


def _ensure_firebase_app() -> bool:
    global _firebase_initialized
    if _firebase_initialized:
        return True
    try:
        import firebase_admin

        if not firebase_admin._apps:
            project_id = os.getenv("FIREBASE_PROJECT_ID") or os.getenv("BQ_PROJECT_ID") or os.getenv("GOOGLE_CLOUD_PROJECT")
            options = {"projectId": project_id} if project_id else None
            firebase_admin.initialize_app(options=options)
        _firebase_initialized = True
        return True
    except Exception as e:
        logger.warning("Firebase Admin init failed: %s", e)
        return False


def _verify_id_token(token: str) -> dict[str, Any]:
    if not _ensure_firebase_app():
        raise HTTPException(status_code=503, detail="Firebase Authentication is not configured on the server.")
    from firebase_admin import auth

    try:
        return auth.verify_id_token(token)
    except Exception as e:
        logger.warning("Firebase ID token verification failed: %s", e)
        raise HTTPException(status_code=401, detail="Invalid or expired Firebase authentication token.")


def _check_domain(email: str) -> None:
    allowed_raw = os.getenv("ALLOWED_EMAIL_DOMAINS", "").strip()
    if not allowed_raw:
        return
    allowed = {d.strip().lower() for d in allowed_raw.split(",") if d.strip()}
    domain = email.split("@", 1)[-1].lower() if "@" in email else ""
    if domain not in allowed:
        raise HTTPException(
            status_code=403,
            detail=f"Access restricted to authorized corporate domains ({', '.join(sorted(allowed))}).",
        )


def _format_profile(email: str, name: str | None, auth_via: str) -> dict[str, str]:
    if not name:
        local_part = email.split("@", 1)[0]
        parts = [p for p in local_part.replace(".", " ").replace("_", " ").replace("-", " ").split() if p]
        name = " ".join(p.capitalize() for p in parts) if parts else local_part
    name_parts = [p for p in name.split() if p]
    initials = (name_parts[0][0] + name_parts[-1][0]).upper() if len(name_parts) >= 2 else name[:2].upper()
    return {
        "email": email,
        "name": name,
        "initials": initials,
        "role": "Buying & Licensing",
        "authenticated_via": auth_via,
    }


def get_verified_user(request: Request) -> dict[str, str]:
    """
    Resolve and verify the signed-in user from Firebase ID Token (preferred),
    Google Cloud IAP header, or local preview fallback.
    """
    auth_required = os.getenv("FIREBASE_AUTH_REQUIRED", "false").lower() in ("true", "1", "yes")
    auth_header = request.headers.get("Authorization", "")

    if auth_header.startswith("Bearer "):
        token = auth_header.split(" ", 1)[1].strip()
        decoded = _verify_id_token(token)
        email = str(decoded.get("email") or "").strip()
        if not email:
            raise HTTPException(status_code=401, detail="Firebase token missing email claim.")
        _check_domain(email)
        return _format_profile(email=email, name=decoded.get("name"), auth_via="Firebase Auth (Google SSO)")

    if auth_required:
        raise HTTPException(status_code=401, detail="Authentication required. Sign in with Google via Firebase Auth.")

    raw_iap = request.headers.get("X-Goog-Authenticated-User-Email", "")
    iap_email = raw_iap.split(":", 1)[-1].strip() if ":" in raw_iap else raw_iap.strip()
    if iap_email:
        return _format_profile(email=iap_email, name=None, auth_via="Google Cloud IAP")

    return {
        "email": "buyer@primark.com",
        "name": "Primark Buyer",
        "initials": "PB",
        "role": "Buying & Licensing",
        "authenticated_via": "Local Preview",
    }
