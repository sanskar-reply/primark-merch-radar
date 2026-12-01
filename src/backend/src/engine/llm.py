"""
Unified LLM client.

Set USE_GEMINI=true in .env to route all AI calls to Gemini.
Leave unset (or set to false) to use the Anthropic API.

Models:
  fast  — haiku-4-5        | gemini-3.5-flash   (classification, oracle, safety, clustering)
  smart — sonnet-4-6       | gemini-3.5-flash   (buyer summaries)
"""

import logging
import os

logger = logging.getLogger(__name__)

_USE_GEMINI = (
    os.getenv("USE_GEMINI", "").lower() in ("true", "1", "yes")
    or (os.getenv("USE_GEMINI") is None and bool(os.getenv("GEMINI_API_KEY")))
)

_CLAUDE_FAST = "claude-haiku-4-5"
_CLAUDE_SMART = "claude-sonnet-4-6"
_GEMINI_FAST = os.getenv("GEMINI_FAST_MODEL", "gemini-3.5-flash-lite")
_GEMINI_SMART = os.getenv("GEMINI_SMART_MODEL", "gemini-3.5-flash-lite")
_GEMINI_SEARCH = os.getenv("GEMINI_SEARCH_MODEL", "gemini-3.5-flash-lite")


def _clean_json(raw: str) -> str:
    """Strip markdown fences and extract the first JSON object or array."""
    import re

    raw = raw.strip()
    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]
        raw = raw.split("```")[0]
    raw = raw.strip()
    # Extract first JSON array or object in case of surrounding prose
    match = re.search(r"(\[.*\]|\{.*\})", raw, re.DOTALL)
    if match:
        return match.group(1).strip()
    return raw


def complete(prompt: str, *, fast: bool = True) -> str:
    """
    Send a prompt and return the text response.
    Raises on unrecoverable errors — callers should catch Exception.
    """
    if _USE_GEMINI:
        return _gemini_complete(prompt, fast=fast)
    return _claude_complete(prompt, fast=fast)


def _claude_complete(prompt: str, *, fast: bool) -> str:
    import anthropic
    from anthropic.types import TextBlock

    api_key = os.getenv("ANTHROPIC_API_KEY")
    if not api_key:
        raise RuntimeError("ANTHROPIC_API_KEY not set")

    client = anthropic.Anthropic(api_key=api_key)
    model = _CLAUDE_FAST if fast else _CLAUDE_SMART
    message = client.messages.create(
        model=model,
        max_tokens=2048 if not fast else 1024,
        messages=[{"role": "user", "content": prompt}],
    )
    block = message.content[0]
    if not isinstance(block, TextBlock):
        raise RuntimeError(f"Unexpected Anthropic response block type: {type(block)}")
    return _clean_json(block.text)


def _gemini_complete(prompt: str, *, fast: bool) -> str:
    from google import genai
    from google.genai import types

    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY not set")

    client = genai.Client(api_key=api_key)
    model_name = _GEMINI_FAST if fast else _GEMINI_SMART
    response = client.models.generate_content(
        model=model_name,
        contents=prompt,
        config=types.GenerateContentConfig(
            max_output_tokens=8192,
            response_mime_type="application/json",
        ),
    )
    return _clean_json(response.text or "")


def complete_with_search(prompt: str) -> str:
    """
    Run a prompt with live Google Search grounding.
    Always uses Gemini regardless of USE_GEMINI setting — search grounding
    is a Gemini feature. Falls back to regular complete() if no GEMINI_API_KEY.
    """
    from google import genai
    from google.genai import types

    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        logger.warning("GEMINI_API_KEY not set — falling back to ungrounded LLM for web oracle")
        return complete(prompt, fast=True)

    client = genai.Client(api_key=api_key)
    response = client.models.generate_content(
        model=_GEMINI_SEARCH,
        contents=prompt,
        config=types.GenerateContentConfig(
            tools=[types.Tool(google_search=types.GoogleSearch())],
        ),
    )

    text = response.text or ""

    # Log source citations so they're visible in server logs
    try:
        if response.candidates and response.candidates[0].grounding_metadata:
            chunks = response.candidates[0].grounding_metadata.grounding_chunks or []
            sources = [c.web.uri for c in chunks if getattr(c, "web", None) and c.web.uri]
            if sources:
                logger.info("Web search oracle cited sources: %s", sources[:8])
    except Exception:
        pass

    return _clean_json(text)


def provider_name() -> str:
    return "gemini" if _USE_GEMINI else "anthropic"
