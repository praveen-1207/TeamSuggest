"""Optional OpenRouter integration (backend-only, disabled unless fully configured).

NOT used by any route today. It exists so AI features can be added later without touching the core
workflow. Rules baked in:
  * needs AI_ENABLED=true AND OPENROUTER_API_KEY AND OPENROUTER_MODEL (no model name is hardcoded)
  * the key is read from the environment only and is never returned/logged/exposed to the frontend
  * hard timeout; every failure becomes AIProviderError (callers must degrade gracefully)
  * must never be used to auto-approve / auto-reject or to send private data without explicit consent
"""
from __future__ import annotations

import logging
from typing import Any

import httpx

from app.core.config import Settings, get_settings

log = logging.getLogger("teamsuggest.ai")


class AIDisabledError(RuntimeError):
    """AI is not configured. The application keeps working without it."""


class AIProviderError(RuntimeError):
    """The provider failed, timed out or returned something unusable."""


class AIService:
    def __init__(self, settings: Settings, transport: httpx.BaseTransport | None = None) -> None:
        self._s = settings
        self._transport = transport  # injectable for tests

    @property
    def enabled(self) -> bool:
        return self._s.ai_active

    def complete(self, messages: list[dict[str, str]], *, max_tokens: int = 300, temperature: float = 0.2) -> str:
        if not self.enabled:
            raise AIDisabledError("AI features are not configured")
        key = self._s.openrouter_api_key.get_secret_value()  # type: ignore[union-attr]
        payload: dict[str, Any] = {"model": self._s.openrouter_model, "messages": messages,
                                   "max_tokens": max_tokens, "temperature": temperature}
        try:
            with httpx.Client(base_url=self._s.openrouter_base_url, timeout=self._s.ai_timeout_seconds,
                              transport=self._transport) as client:
                r = client.post("/chat/completions", json=payload,
                                headers={"Authorization": f"Bearer {key}"})
            r.raise_for_status()
            return r.json()["choices"][0]["message"]["content"]
        except (httpx.HTTPError, KeyError, IndexError, ValueError) as exc:
            # Log the exception class only: provider errors can echo request content.
            log.warning("ai_call_failed error=%s", type(exc).__name__)
            raise AIProviderError("AI provider request failed") from None


def get_ai_service() -> AIService:
    return AIService(get_settings())
