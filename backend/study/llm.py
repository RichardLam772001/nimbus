"""The only module that talks to a model provider, through LiteLLM."""

import io
import json
import re

from django.conf import settings


class LLMError(RuntimeError):
    pass


_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)


def parse_json_reply(text: str) -> dict:
    """Pull the JSON object out of a model reply, tolerating fences and stray prose."""
    cleaned = _FENCE.sub("", text.strip())
    try:
        value = json.loads(cleaned)
    except json.JSONDecodeError:
        start, end = cleaned.find("{"), cleaned.rfind("}")
        if start == -1 or end <= start:
            raise LLMError("The model didn't return JSON.") from None
        try:
            value = json.loads(cleaned[start : end + 1])
        except json.JSONDecodeError as exc:
            raise LLMError(f"The model returned malformed JSON: {exc}") from None
    if not isinstance(value, dict):
        raise LLMError("The model returned JSON that isn't an object.")
    return value


def complete_text(system: str, user: str, max_tokens: int = 16000) -> str:
    import litellm

    try:
        response = litellm.completion(
            model=settings.LLM_MODEL,
            api_key=settings.LLM_API_KEY or None,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            max_tokens=max_tokens,
            timeout=settings.LLM_TIMEOUT_SECONDS,
            drop_params=True,
        )
    except Exception as exc:  # LiteLLM raises provider-specific subclasses
        raise LLMError(f"{type(exc).__name__}: {exc}") from exc
    choice = response.choices[0]
    if choice.finish_reason == "length":
        raise LLMError("The model ran out of room before finishing. Try fewer files at once.")
    return choice.message.content or ""


def complete_json(system: str, user: str, max_tokens: int = 16000) -> dict:
    return parse_json_reply(complete_text(system, user, max_tokens))


def transcribe(filename: str, data: bytes) -> str:
    import litellm

    buffer = io.BytesIO(data)
    buffer.name = filename
    try:
        result = litellm.transcription(
            model=settings.TRANSCRIPTION_MODEL,
            file=buffer,
            api_key=settings.TRANSCRIPTION_API_KEY or settings.LLM_API_KEY or None,
        )
    except Exception as exc:
        raise LLMError(f"Couldn't transcribe {filename}: {exc}") from exc
    return result.text
