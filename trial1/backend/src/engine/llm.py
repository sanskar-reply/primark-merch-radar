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

_USE_GEMINI = os.getenv("USE_GEMINI", "false").lower() in ("true", "1", "yes")

_CLAUDE_FAST = "claude-haiku-4-5"
_CLAUDE_SMART = "claude-sonnet-4-6"
_GEMINI_FAST = "gemini-3.5-flash"
_GEMINI_SMART = "gemini-3.5-flash"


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
            max_output_tokens=4096,
            response_mime_type="application/json",
        ),
    )
    return _clean_json(response.text or "")


def provider_name() -> str:
    return "gemini" if _USE_GEMINI else "anthropic"
