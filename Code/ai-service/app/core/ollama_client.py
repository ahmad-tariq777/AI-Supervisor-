import asyncio
import logging
import time
import weakref
from dataclasses import dataclass
from typing import Any

import httpx

from app.config import Settings
from app.core.logging import get_logger, log_event

logger = get_logger(__name__)

STRUCTURED_TEMPERATURE = 0.2
CONVERSATION_TEMPERATURE = 0.6
MIN_NUM_CTX = 512
MAX_NUM_CTX = 8192
PROBE_PROMPT = "Reply with the single word: ready"
PROBE_MAX_TOKENS = 8

_semaphores: "weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, dict[int, asyncio.Semaphore]]" = (
    weakref.WeakKeyDictionary()
)


class OllamaUnavailableError(Exception):
    pass


class OllamaTimeoutError(OllamaUnavailableError):
    pass


@dataclass(frozen=True)
class GenerationResult:
    text: str
    model: str
    temperature: float
    num_ctx: int
    total_ms: float
    load_ms: float
    prompt_tokens: int
    completion_tokens: int


def _model_installed(installed: list[str], wanted: str) -> bool:
    if wanted in installed:
        return True
    if ":" not in wanted:
        return f"{wanted}:latest" in installed
    return False


def _nanoseconds_to_ms(value: Any) -> float:
    if isinstance(value, (int, float)) and value > 0:
        return round(value / 1_000_000, 2)
    return 0.0


def _count(value: Any) -> int:
    return value if isinstance(value, int) and value > 0 else 0


def _semaphore(limit: int) -> asyncio.Semaphore:
    per_loop = _semaphores.setdefault(asyncio.get_running_loop(), {})
    if limit not in per_loop:
        per_loop[limit] = asyncio.Semaphore(limit)
    return per_loop[limit]


class OllamaClient:
    def __init__(
        self,
        settings: Settings,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._base_url = settings.ollama_base_url.rstrip("/")
        self._model = settings.ollama_model
        self._status_timeout = settings.ollama_status_timeout_seconds
        self._generate_timeout = settings.ollama_generate_timeout_seconds
        self._default_num_ctx = settings.ollama_num_ctx
        self._keep_alive = settings.ollama_keep_alive
        self._max_concurrent = settings.ollama_max_concurrent_generations
        self._transport = transport

    def _http(self, timeout: float) -> httpx.AsyncClient:
        return httpx.AsyncClient(timeout=timeout, transport=self._transport)

    async def status(self) -> dict:
        result = {
            "reachable": False,
            "model": self._model,
            "modelInstalled": False,
            "installedModels": [],
        }
        try:
            async with self._http(self._status_timeout) as client:
                response = await client.get(f"{self._base_url}/api/tags")
                response.raise_for_status()
                body = response.json()
            installed = [
                item["name"]
                for item in body.get("models", [])
                if isinstance(item, dict) and isinstance(item.get("name"), str)
            ]
        except (httpx.HTTPError, ValueError, AttributeError) as exc:
            log_event(
                logger,
                logging.WARNING,
                "ollama.status_failed",
                error=type(exc).__name__,
            )
            return result

        result["reachable"] = True
        result["installedModels"] = installed
        result["modelInstalled"] = _model_installed(installed, self._model)
        return result

    async def probe(self) -> dict:
        if _semaphore(self._max_concurrent).locked():
            return {"ok": None, "busy": True, "latencyMs": 0.0}
        started = time.perf_counter()
        try:
            result = await self.generate(
                PROBE_PROMPT,
                temperature=0.0,
                num_predict=PROBE_MAX_TOKENS,
            )
        except OllamaUnavailableError as exc:
            return {
                "ok": False,
                "busy": False,
                "error": type(exc).__name__,
                "latencyMs": round((time.perf_counter() - started) * 1000, 2),
            }
        return {
            "ok": bool(result.text.strip()),
            "busy": False,
            "latencyMs": round((time.perf_counter() - started) * 1000, 2),
        }

    async def generate(
        self,
        prompt: str,
        *,
        system: str | None = None,
        temperature: float = STRUCTURED_TEMPERATURE,
        num_ctx: int | None = None,
        output_format: str | dict | None = None,
        num_predict: int | None = None,
    ) -> GenerationResult:
        context_window = num_ctx if num_ctx is not None else self._default_num_ctx
        if not MIN_NUM_CTX <= context_window <= MAX_NUM_CTX:
            raise ValueError(f"num_ctx must be between {MIN_NUM_CTX} and {MAX_NUM_CTX}")
        if not 0.0 <= temperature <= 1.0:
            raise ValueError("temperature must be between 0 and 1")
        if output_format is not None and output_format != "json" and not isinstance(
            output_format, dict
        ):
            raise ValueError('output_format must be "json" or a JSON schema object')

        options: dict[str, Any] = {"temperature": temperature, "num_ctx": context_window}
        if num_predict is not None:
            options["num_predict"] = num_predict
        payload: dict[str, Any] = {
            "model": self._model,
            "prompt": prompt,
            "stream": False,
            "keep_alive": self._keep_alive,
            "options": options,
        }
        if system:
            payload["system"] = system
        if output_format is not None:
            payload["format"] = output_format

        started = time.perf_counter()
        async with _semaphore(self._max_concurrent):
            try:
                async with self._http(self._generate_timeout) as client:
                    response = await client.post(f"{self._base_url}/api/generate", json=payload)
                    response.raise_for_status()
                    body = response.json()
                text = body["response"]
                if not isinstance(text, str):
                    raise TypeError("response is not text")
            except httpx.TimeoutException as exc:
                log_event(logger, logging.WARNING, "ollama.generate_timeout")
                raise OllamaTimeoutError("Ollama took too long to respond") from exc
            except (httpx.HTTPError, KeyError, TypeError, ValueError) as exc:
                log_event(
                    logger,
                    logging.WARNING,
                    "ollama.generate_failed",
                    error=type(exc).__name__,
                )
                raise OllamaUnavailableError("Ollama did not return a usable response") from exc

        elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
        return GenerationResult(
            text=text,
            model=str(body.get("model") or self._model),
            temperature=temperature,
            num_ctx=context_window,
            total_ms=_nanoseconds_to_ms(body.get("total_duration")) or elapsed_ms,
            load_ms=_nanoseconds_to_ms(body.get("load_duration")),
            prompt_tokens=_count(body.get("prompt_eval_count")),
            completion_tokens=_count(body.get("eval_count")),
        )
