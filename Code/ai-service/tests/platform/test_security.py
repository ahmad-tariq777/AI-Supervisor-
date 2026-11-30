from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from app.core.security import require_service_key

guarded = FastAPI()


@guarded.get("/guarded", dependencies=[Depends(require_service_key)])
def guarded_route():
    return {"ok": True}


def test_rejects_missing_key():
    response = TestClient(guarded).get("/guarded")
    assert response.status_code == 401


def test_rejects_wrong_key():
    response = TestClient(guarded).get("/guarded", headers={"X-Service-Key": "wrong-key-value"})
    assert response.status_code == 401


def test_accepts_correct_key():
    response = TestClient(guarded).get(
        "/guarded", headers={"X-Service-Key": "test-service-key-123"}
    )
    assert response.status_code == 200


def test_rejects_empty_key():
    response = TestClient(guarded).get("/guarded", headers={"X-Service-Key": ""})
    assert response.status_code == 401


def test_rejection_body_has_code_and_never_echoes_the_key():
    response = TestClient(guarded).get("/guarded", headers={"X-Service-Key": "wrong-key-value"})
    detail = response.json()["detail"]
    assert detail["code"] == "SERVICE_KEY_INVALID"
    assert "wrong-key-value" not in response.text
    assert "test-service-key-123" not in response.text


def test_rejects_key_with_same_prefix():
    response = TestClient(guarded).get(
        "/guarded", headers={"X-Service-Key": "test-service-key-1234"}
    )
    assert response.status_code == 401


def test_rejects_key_with_different_case():
    response = TestClient(guarded).get(
        "/guarded", headers={"X-Service-Key": "TEST-SERVICE-KEY-123"}
    )
    assert response.status_code == 401
