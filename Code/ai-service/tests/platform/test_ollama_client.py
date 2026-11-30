import asyncio
import json

import httpx
import pytest

from app.config import Settings
from app.core.ollama_client import (
    CONVERSATION_TEMPERATURE,
    STRUCTURED_TEMPERATURE,
    OllamaClient,
    OllamaTimeoutError,
    OllamaUnavailableError,
)


def make_settings(**overrides) -> Settings:
    return Settings(
        ai_service_key="test-service-key-123",
        ollama_base_url="http://ollama.test",
        ollama_model="llama3.2:3b",
        **overrides,
    )


def make_client(handler, **overrides) -> OllamaClient:
    return OllamaClient(make_settings(**overrides), transport=httpx.MockTransport(handler))


def generate_reply(text: str = '{"ok": true}', **extra) -> httpx.Response:
    body = {
        "model": "llama3.2:3b",
        "response": text,
        "done": True,
        "total_duration": 2_500_000_000,
        "load_duration": 500_000_000,
        "prompt_eval_count": 40,
        "eval_count": 12,
    }
    body.update(extra)
    return httpx.Response(200, json=body)


def test_generate_sends_explicit_context_window_and_low_temperature():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(json.loads(request.content))
        return generate_reply()

    result = asyncio.run(make_client(handler).generate("hello"))

    assert seen["model"] == "llama3.2:3b"
    assert seen["stream"] is False
    assert seen["options"]["temperature"] == STRUCTURED_TEMPERATURE == 0.2
    assert seen["options"]["num_ctx"] == 4096
    assert seen["keep_alive"] == "30m"
    assert "format" not in seen
    assert "system" not in seen
    assert result.text == '{"ok": true}'
    assert result.num_ctx == 4096
    assert result.temperature == 0.2


def test_generate_sends_system_prompt_and_json_schema_format():
    seen = {}
    schema = {"type": "object", "properties": {"answer": {"type": "string"}}}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(json.loads(request.content))
        return generate_reply()

    asyncio.run(
        make_client(handler).generate(
            "question",
            system="You are a planner.",
            output_format=schema,
            temperature=CONVERSATION_TEMPERATURE,
            num_ctx=8192,
        )
    )

    assert seen["system"] == "You are a planner."
    assert seen["format"] == schema
    assert seen["options"]["temperature"] == 0.6
    assert seen["options"]["num_ctx"] == 8192


def test_generate_supports_plain_json_mode():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(json.loads(request.content))
        return generate_reply()

    asyncio.run(make_client(handler).generate("question", output_format="json"))
    assert seen["format"] == "json"


def test_generate_returns_timings_and_token_counts():
    result = asyncio.run(make_client(lambda request: generate_reply()).generate("hello"))
    assert result.total_ms == 2500.0
    assert result.load_ms == 500.0
    assert result.prompt_tokens == 40
    assert result.completion_tokens == 12
    assert result.model == "llama3.2:3b"


def test_generate_rejects_unsafe_parameters():
    client = make_client(lambda request: generate_reply())
    with pytest.raises(ValueError):
        asyncio.run(client.generate("hello", num_ctx=100))
    with pytest.raises(ValueError):
        asyncio.run(client.generate("hello", num_ctx=100_000))
    with pytest.raises(ValueError):
        asyncio.run(client.generate("hello", temperature=1.5))
    with pytest.raises(ValueError):
        asyncio.run(client.generate("hello", output_format="yaml"))


def test_generate_maps_server_errors():
    client = make_client(lambda request: httpx.Response(500, json={"error": "boom"}))
    with pytest.raises(OllamaUnavailableError):
        asyncio.run(client.generate("hello"))


def test_generate_maps_malformed_body():
    client = make_client(lambda request: httpx.Response(200, json={"unexpected": True}))
    with pytest.raises(OllamaUnavailableError):
        asyncio.run(client.generate("hello"))


def test_generate_maps_non_text_response():
    client = make_client(lambda request: httpx.Response(200, json={"response": 42}))
    with pytest.raises(OllamaUnavailableError):
        asyncio.run(client.generate("hello"))


def test_generate_maps_timeouts():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    with pytest.raises(OllamaTimeoutError):
        asyncio.run(make_client(handler).generate("hello"))


def test_generate_maps_connection_failures():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down", request=request)

    with pytest.raises(OllamaUnavailableError):
        asyncio.run(make_client(handler).generate("hello"))


def test_simultaneous_generations_are_limited():
    active = 0
    peak = 0

    class SlowTransport(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
            nonlocal active, peak
            active += 1
            peak = max(peak, active)
            await asyncio.sleep(0.02)
            active -= 1
            return generate_reply()

    client = OllamaClient(make_settings(), transport=SlowTransport())

    async def run():
        await asyncio.gather(*(client.generate("hello") for _ in range(4)))

    asyncio.run(run())
    assert peak == 1


def test_status_lists_installed_models():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200, json={"models": [{"name": "llama3.2:3b"}, {"name": "nomic-embed-text:latest"}]}
        )

    status = asyncio.run(make_client(handler).status())
    assert status["reachable"] is True
    assert status["modelInstalled"] is True
    assert status["installedModels"] == ["llama3.2:3b", "nomic-embed-text:latest"]


def test_status_reports_missing_model():
    client = make_client(lambda request: httpx.Response(200, json={"models": [{"name": "other:1b"}]}))
    status = asyncio.run(client.status())
    assert status["reachable"] is True
    assert status["modelInstalled"] is False


def test_status_reports_unreachable_ollama():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down", request=request)

    status = asyncio.run(make_client(handler).status())
    assert status == {
        "reachable": False,
        "model": "llama3.2:3b",
        "modelInstalled": False,
        "installedModels": [],
    }


def test_probe_succeeds_with_short_generation():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(json.loads(request.content))
        return generate_reply("ready")

    probe = asyncio.run(make_client(handler).probe())
    assert probe["ok"] is True
    assert probe["busy"] is False
    assert seen["options"]["num_predict"] == 8
    assert seen["options"]["num_ctx"] == 4096


def test_probe_reports_failure():
    probe = asyncio.run(make_client(lambda request: httpx.Response(500)).probe())
    assert probe["ok"] is False
    assert probe["error"] == "OllamaUnavailableError"
