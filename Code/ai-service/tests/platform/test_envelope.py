import pytest
from pydantic import ValidationError

from app.core.envelope import (
    MAX_CONTEXT_CHARS,
    RequestEnvelope,
    ResponseEnvelope,
    TaskType,
)

PROJECT_ID = "64b7f0c2a1b2c3d4e5f60718"


def request_payload(**overrides) -> dict:
    payload = {
        "requestId": "req-12345678",
        "projectId": PROJECT_ID,
        "requesterRole": "student",
        "taskType": "idea_generation",
        "promptVersion": "v1",
        "context": {"profile": {"domain": "health"}},
    }
    payload.update(overrides)
    return payload


def response_payload(**overrides) -> dict:
    payload = {
        "requestId": "req-12345678",
        "taskType": "idea_generation",
        "promptVersion": "v1",
        "result": {"ideas": []},
        "model": "llama3.2:3b",
        "parameters": {"temperature": 0.2, "numCtx": 4096},
        "mlVersions": {"m5": "v1"},
        "sourceIds": ["src-1", "src-2"],
        "validated": True,
        "timings": {"totalMs": 1200.5, "modelMs": 1100, "loadMs": 0},
    }
    payload.update(overrides)
    return payload


def test_request_envelope_accepts_camel_case_payload():
    envelope = RequestEnvelope.model_validate(request_payload())
    assert envelope.request_id == "req-12345678"
    assert envelope.project_id == PROJECT_ID
    assert envelope.task_type is TaskType.IDEA_GENERATION
    assert envelope.prompt_version == "v1"
    assert envelope.context == {"profile": {"domain": "health"}}


@pytest.mark.parametrize(
    "overrides",
    [
        {"requestId": "short"},
        {"requestId": "has spaces in it"},
        {"projectId": "not-an-object-id"},
        {"requesterRole": "hacker"},
        {"taskType": "delete_everything"},
        {"promptVersion": "latest"},
        {"promptVersion": "../v1"},
        {"context": "not an object"},
    ],
)
def test_request_envelope_rejects_invalid_fields(overrides):
    with pytest.raises(ValidationError):
        RequestEnvelope.model_validate(request_payload(**overrides))


@pytest.mark.parametrize("missing", ["requestId", "projectId", "requesterRole", "taskType", "promptVersion", "context"])
def test_request_envelope_requires_every_field(missing):
    payload = request_payload()
    del payload[missing]
    with pytest.raises(ValidationError):
        RequestEnvelope.model_validate(payload)


def test_request_envelope_rejects_unknown_fields():
    with pytest.raises(ValidationError):
        RequestEnvelope.model_validate(request_payload(userId="u1"))


def test_request_envelope_rejects_oversized_context():
    oversized = {"text": "x" * (MAX_CONTEXT_CHARS + 1)}
    with pytest.raises(ValidationError):
        RequestEnvelope.model_validate(request_payload(context=oversized))


def test_response_envelope_serializes_to_camel_case():
    envelope = ResponseEnvelope.model_validate(response_payload())
    payload = envelope.to_payload()
    assert payload["requestId"] == "req-12345678"
    assert payload["taskType"] == "idea_generation"
    assert payload["promptVersion"] == "v1"
    assert payload["parameters"] == {"temperature": 0.2, "numCtx": 4096}
    assert payload["mlVersions"] == {"m5": "v1"}
    assert payload["sourceIds"] == ["src-1", "src-2"]
    assert payload["validated"] is True
    assert payload["attempts"] == 1
    assert payload["timings"] == {"totalMs": 1200.5, "modelMs": 1100.0, "loadMs": 0.0}


def test_response_envelope_defaults_are_empty():
    payload = response_payload()
    del payload["mlVersions"]
    del payload["sourceIds"]
    envelope = ResponseEnvelope.model_validate(payload)
    assert envelope.ml_versions == {}
    assert envelope.source_ids == []


@pytest.mark.parametrize(
    "overrides",
    [
        {"sourceIds": ["bad id with spaces"]},
        {"validated": "maybe"},
        {"attempts": 0},
        {"timings": {"totalMs": -1}},
        {"parameters": {"temperature": 3, "numCtx": 4096}},
        {"model": ""},
    ],
)
def test_response_envelope_rejects_invalid_fields(overrides):
    with pytest.raises(ValidationError):
        ResponseEnvelope.model_validate(response_payload(**overrides))
