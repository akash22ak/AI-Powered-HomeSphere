"""The one place that talks to Ollama. Everything else must keep working when this can't."""
import logging
import os
import re
import time
from collections import defaultdict
from functools import lru_cache
from typing import Type, TypeVar

import httpx
from pydantic import BaseModel, ValidationError

# 127.0.0.1 and not localhost: on Windows, localhost can add two seconds to every call.
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")  # empty turns the AI off
CHAT_MODEL = os.getenv("AI_CHAT_MODEL") or "qwen3:8b"
EMBED_MODEL = os.getenv("AI_EMBED_MODEL") or "qwen3-embedding:8b"

HOURLY_LIMIT = 30  # AI requests per person, so one visitor can't keep the model busy
VECTOR_SIZE = 1024  # the model gives 4096 numbers, and is made so that the first ones work alone

log = logging.getLogger(__name__)
_recent: dict[str, list[float]] = defaultdict(list)
_installed: tuple[float, frozenset] = (0.0, frozenset())  # when we last looked, and what was there

Answer = TypeVar("Answer", bound=BaseModel)


class AIUnavailable(Exception):
    pass


@lru_cache
def _http() -> httpx.Client:
    # Long, because the first request after a while also has to load the model.
    # trust_env is off so an office proxy can't get in the way of a local address.
    return httpx.Client(base_url=OLLAMA_URL, timeout=httpx.Timeout(120, connect=5), trust_env=False)


def installed_models() -> frozenset:
    """The models Ollama has, or none when it isn't running. Looked up at most every 20 seconds."""
    global _installed
    if not OLLAMA_URL:
        return frozenset()
    if not _installed[0] or time.monotonic() - _installed[0] > 20:
        try:
            reply = _http().get("/api/tags", timeout=3)
            names = frozenset(m["name"] for m in reply.raise_for_status().json()["models"])
        except (httpx.HTTPError, ValueError, KeyError):
            names = frozenset()
        _installed = (time.monotonic(), names)
    return _installed[1]


def _has(model: str) -> bool:
    return (model if ":" in model else f"{model}:latest") in installed_models()


def enabled() -> bool:
    return _has(CHAT_MODEL)


def can_match() -> bool:
    return _has(EMBED_MODEL)


def get_ready() -> None:
    """At startup: says in the backend window whether the AI is on, and loads the model so nobody waits for it."""
    say = logging.getLogger("uvicorn.error").info
    if enabled():
        say("AI is on: %s%s", CHAT_MODEL, "" if can_match() else f" (search by meaning is off: {EMBED_MODEL} is missing)")
        try:
            _post("/api/chat", {"model": CHAT_MODEL, "messages": [], "options": {"num_ctx": 8192}})
        except AIUnavailable:
            pass  # already logged
    elif not OLLAMA_URL:
        say("AI is off: OLLAMA_URL is empty")
    elif installed_models():
        say("AI is off: Ollama is running but doesn't have %s, only %s", CHAT_MODEL, ", ".join(sorted(installed_models())))
    else:
        say("AI is off: no answer from Ollama at %s, or it has no models", OLLAMA_URL)


def allow(who: str) -> bool:
    """Counts a request against someone's hourly limit. Kept in memory, so a restart clears it."""
    now = time.monotonic()
    _recent[who] = [t for t in _recent[who] if now - t < 3600]
    if len(_recent[who]) >= HOURLY_LIMIT:
        return False
    _recent[who].append(now)
    return True


def _post(path: str, body: dict, timeout: float = 120) -> dict:
    try:
        reply = _http().post(path, json={**body, "keep_alive": "30m"}, timeout=httpx.Timeout(timeout, connect=5))
        return reply.raise_for_status().json()
    except httpx.HTTPStatusError as err:
        log.error("Ollama returned %s: %s", err.response.status_code, err.response.text[:300])
        raise AIUnavailable from err
    except (httpx.HTTPError, ValueError) as err:
        log.warning("No answer from Ollama: %r", err)
        raise AIUnavailable from err


def ask(system: str, content: str, answer: Type[Answer], temperature: float = 0, timeout: float = 120) -> Answer:
    """One question, answered in the shape of `answer`. Raises AIUnavailable on any failure."""
    if not enabled():
        raise AIUnavailable
    schema = answer.model_json_schema()
    schema["required"] = list(schema["properties"])  # small models skip anything optional
    reply = _post("/api/chat", {
        "model": CHAT_MODEL,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": content}],
        "stream": False,
        "think": False,  # these are short tasks, and thinking makes them many times slower
        "format": schema,
        "options": {"temperature": temperature, "num_ctx": 8192, "num_predict": 1000},
    }, timeout)
    text = (reply.get("message") or {}).get("content") or ""
    try:
        return answer.model_validate_json(text.rsplit("</think>", 1)[-1].strip())
    except ValidationError as err:
        log.warning("%s's answer did not match %s", CHAT_MODEL, answer.__name__)
        raise AIUnavailable from err


def embed(texts: list[str], timeout: float = 120) -> list[list[float]]:
    """A vector for each text; the closer two meanings, the larger their product."""
    if not can_match():
        raise AIUnavailable
    vectors = _post("/api/embed", {"model": EMBED_MODEL, "input": texts}, timeout).get("embeddings") or []
    if len(vectors) != len(texts):
        raise AIUnavailable
    return [_unit(v[:VECTOR_SIZE]) for v in vectors]


@lru_cache(maxsize=256)
def embed_wish(wish: str) -> tuple[float, ...]:
    # The model matches better when the question says what it is for; the listings go in as they are.
    task = "Given what a home buyer or tenant wishes for, find property listings that fit it"
    return tuple(embed([f"Instruct: {task}\nQuery:{wish}"], timeout=30)[0])


def _unit(vector: list[float]) -> list[float]:
    length = sum(x * x for x in vector) ** 0.5 or 1.0
    return [x / length for x in vector]


def numbers(text: str) -> set[str]:
    """The figures in a text, to spot any the model made up."""
    return {f"{float(n):g}" for n in re.findall(r"\d+(?:\.\d+)?", text.replace(",", ""))}
