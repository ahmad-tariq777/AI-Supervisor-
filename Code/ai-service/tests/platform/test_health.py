from fastapi.testclient import TestClient

from app.api.health import get_ollama_client
from app.main import app


class FakeClient:
    def __init__(self, status: dict, probe: dict | None = None) -> None:
        self._status = status
        self._probe = probe or {"ok": True, "busy": False, "latencyMs": 5.0}
        self.probe_calls = 0

    async def status(self) -> dict:
        return dict(self._status)

    async def probe(self) -> dict:
        self.probe_calls += 1
        return self._probe


READY = {
    "reachable": True,
    "model": "llama3.2:3b",
    "modelInstalled": True,
    "installedModels": ["llama3.2:3b"],
}


def test_health_degraded_when_ollama_unreachable():
    app.dependency_overrides.clear()
    with TestClient(app) as client:
        response = client.get("/health")
    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "degraded"
    assert body["ollama"]["reachable"] is False


def test_health_ok_when_model_installed():
    app.dependency_overrides[get_ollama_client] = lambda: FakeClient(
        {"reachable": True, "model": "llama3.2:3b", "modelInstalled": True}
    )
    try:
        with TestClient(app) as client:
            response = client.get("/health")
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_health_degraded_when_model_missing():
    app.dependency_overrides[get_ollama_client] = lambda: FakeClient(
        {"reachable": True, "model": "llama3.2:3b", "modelInstalled": False}
    )
    try:
        with TestClient(app) as client:
            response = client.get("/health")
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 503
    assert response.json()["ollama"]["modelInstalled"] is False


def test_request_id_is_echoed_and_generated():
    app.dependency_overrides.clear()
    with TestClient(app) as client:
        echoed = client.get("/health", headers={"X-Request-Id": "abc12345-req"})
        generated = client.get("/health")
    assert echoed.headers["X-Request-Id"] == "abc12345-req"
    assert len(generated.headers["X-Request-Id"]) >= 8


def call_health(fake: FakeClient, query: str = ""):
    app.dependency_overrides[get_ollama_client] = lambda: fake
    try:
        with TestClient(app) as client:
            return client.get(f"/health{query}")
    finally:
        app.dependency_overrides.clear()


def test_health_lists_installed_models_and_skips_generation_by_default():
    fake = FakeClient(READY)
    response = call_health(fake)
    assert response.status_code == 200
    body = response.json()
    assert body["service"] == "ai-service"
    assert body["ollama"]["installedModels"] == ["llama3.2:3b"]
    assert "generation" not in body["ollama"]
    assert fake.probe_calls == 0


def test_health_probe_runs_a_test_generation():
    fake = FakeClient(READY)
    response = call_health(fake, "?probe=true")
    assert response.status_code == 200
    assert response.json()["ollama"]["generation"]["ok"] is True
    assert fake.probe_calls == 1


def test_health_probe_failure_marks_service_degraded():
    fake = FakeClient(READY, probe={"ok": False, "busy": False, "error": "OllamaTimeoutError", "latencyMs": 9.0})
    response = call_health(fake, "?probe=true")
    assert response.status_code == 503
    assert response.json()["status"] == "degraded"
    assert response.json()["ollama"]["generation"]["ok"] is False


def test_health_probe_busy_model_is_not_a_failure():
    fake = FakeClient(READY, probe={"ok": None, "busy": True, "latencyMs": 0.0})
    response = call_health(fake, "?probe=true")
    assert response.status_code == 200
    assert response.json()["ollama"]["generation"]["busy"] is True


def test_health_probe_is_skipped_when_model_is_missing():
    fake = FakeClient({**READY, "modelInstalled": False})
    response = call_health(fake, "?probe=true")
    assert response.status_code == 503
    assert fake.probe_calls == 0


def test_health_needs_no_service_key():
    response = call_health(FakeClient(READY))
    assert response.status_code == 200
