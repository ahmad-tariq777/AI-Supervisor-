import json

import pytest
from fastapi.testclient import TestClient

from app.api.health import get_ollama_client
from app.core.ollama_client import GenerationResult, OllamaTimeoutError, OllamaUnavailableError
from app.core.prompt_loader import load_prompt
from app.main import app
from app.modules.discovery.schemas import DiscoveryChatResult, DiscoveryContext
from app.modules.discovery.service import check_conversation_rules

KEY = {"X-Service-Key": "test-service-key-123"}
PROJECT_ID = "a" * 24

MISSING = ["domain", "skills", "targetUsers", "budget", "interests"]


def make_envelope(**context_overrides):
    context = {
        "conversation": [
            {"speaker": "assistant", "content": "Which area?", "field": "domain"},
            {"speaker": "student", "content": "I like health apps"},
        ],
        "missingFields": MISSING,
        "profile": {
            "domain": "",
            "interests": [],
            "skills": [],
            "targetUsers": [],
            "region": "",
            "budget": "",
            "resources": [],
            "constraints": [],
            "skippedFields": [],
        },
        "project": {"mode": "individual"},
    }
    context.update(context_overrides)
    return {
        "requestId": "req-12345678",
        "projectId": PROJECT_ID,
        "requesterRole": "student",
        "taskType": "discovery_chat",
        "promptVersion": "v1",
        "context": context,
    }


def reply(**overrides):
    body = {
        "message": "Health sounds great. What technical skills do you have?",
        "askedField": "skills",
        "profile": {
            "domain": "health",
            "interests": [],
            "skills": [],
            "targetUsers": [],
            "region": "",
            "budget": "",
            "resources": [],
            "constraints": [],
        },
        "skippedFields": [],
    }
    body.update(overrides)
    return body


class FakeOllama:
    def __init__(self, outputs):
        self.outputs = list(outputs)
        self.prompts = []
        self.calls = []

    async def generate(self, prompt, **kwargs):
        self.prompts.append(prompt)
        self.calls.append(kwargs)
        item = self.outputs.pop(0)
        if isinstance(item, Exception):
            raise item
        text = item if isinstance(item, str) else json.dumps(item)
        return GenerationResult(
            text=text,
            model="llama3.2:3b",
            temperature=kwargs.get("temperature", 0.2),
            num_ctx=4096,
            total_ms=120.0,
            load_ms=10.0,
            prompt_tokens=100,
            completion_tokens=50,
        )


@pytest.fixture
def post():
    def call(outputs, envelope=None, headers=KEY):
        fake = FakeOllama(outputs)
        app.dependency_overrides[get_ollama_client] = lambda: fake
        try:
            with TestClient(app) as client:
                response = client.post(
                    "/v1/discovery/chat", json=envelope or make_envelope(), headers=headers
                )
        finally:
            app.dependency_overrides.clear()
        return response, fake

    return call


def test_returns_a_validated_response_envelope(post):
    response, fake = post([reply()])
    assert response.status_code == 200
    body = response.json()
    assert body["requestId"] == "req-12345678"
    assert body["taskType"] == "discovery_chat"
    assert body["promptVersion"] == "v1"
    assert body["validated"] is True
    assert body["attempts"] == 1
    assert body["sourceIds"] == []
    assert body["model"] == "llama3.2:3b"
    assert body["parameters"] == {"temperature": 0.6, "numCtx": 4096}
    assert body["result"]["askedField"] == "skills"
    assert body["result"]["profile"]["domain"] == "health"
    assert len(fake.prompts) == 1


def test_the_model_is_asked_for_schema_constrained_json(post):
    _, fake = post([reply()])
    schema = fake.calls[0]["output_format"]
    assert isinstance(schema, dict)
    assert set(schema["required"]) == {"message", "askedField", "profile", "skippedFields"}


def test_the_prompt_carries_the_conversation_profile_and_missing_fields(post):
    _, fake = post([reply()])
    prompt = fake.prompts[0]
    assert "I like health apps" in prompt
    assert '"targetUsers"' in prompt
    assert json.dumps(MISSING) in prompt
    assert "Project mode: individual" in prompt


def test_invalid_output_is_retried_once_with_a_corrective_message(post):
    response, fake = post(["not json at all", reply()])
    assert response.status_code == 200
    assert response.json()["attempts"] == 2
    assert len(fake.prompts) == 2
    assert "rejected" in fake.prompts[1]
    assert response.json()["timings"]["modelMs"] == 240.0


def test_a_rule_violation_is_retried(post):
    wrong = reply(askedField="none")
    response, fake = post([wrong, reply()])
    assert response.status_code == 200
    assert response.json()["attempts"] == 2
    assert "askedField" in fake.prompts[1]


def test_two_invalid_outputs_return_an_error(post):
    response, _ = post(["nope", "still nope"])
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "AI_OUTPUT_INVALID"


def test_ollama_failures_map_to_service_errors(post):
    unavailable, _ = post([OllamaUnavailableError("down")])
    assert unavailable.status_code == 503
    assert unavailable.json()["error"]["code"] == "AI_MODEL_UNAVAILABLE"
    timeout, _ = post([OllamaTimeoutError("slow")])
    assert timeout.status_code == 504
    assert timeout.json()["error"]["code"] == "AI_MODEL_TIMEOUT"


def test_requires_the_service_key(post):
    response, fake = post([reply()], headers={})
    assert response.status_code == 401
    assert fake.prompts == []
    wrong, _ = post([reply()], headers={"X-Service-Key": "wrong-key-value"})
    assert wrong.status_code == 401


def test_rejects_another_task_type(post):
    envelope = make_envelope()
    envelope["taskType"] = "research_synthesis"
    response, fake = post([reply()], envelope=envelope)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "TASK_MISMATCH"
    assert fake.prompts == []


def test_rejects_a_context_that_is_not_valid(post):
    response, _ = post([reply()], envelope=make_envelope(missingFields=["password"]))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "CONTEXT_INVALID"


def test_an_unknown_prompt_version_is_refused(post):
    envelope = make_envelope()
    envelope["promptVersion"] = "v99"
    response, _ = post([reply()], envelope=envelope)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "PROMPT_NOT_FOUND"


def test_the_prompt_template_is_versioned_and_complete():
    template = load_prompt("discovery", "discovery_chat", "v1")
    assert template.placeholders == {"project_mode", "profile", "missing_fields", "conversation"}


def context_for(missing):
    return DiscoveryContext.model_validate({"missingFields": missing})


def parse(**overrides):
    return DiscoveryChatResult.model_validate(reply(**overrides))


def test_rules_accept_a_question_about_a_field_that_is_still_missing():
    check_conversation_rules(parse(), context_for(MISSING))


def test_rules_reject_asking_about_a_field_the_student_just_filled():
    with pytest.raises(Exception) as caught:
        check_conversation_rules(parse(askedField="domain"), context_for(MISSING))
    assert caught.value.code == "OUTPUT_RULE_VIOLATION"


def test_rules_reject_a_statement_instead_of_a_question():
    with pytest.raises(Exception):
        check_conversation_rules(parse(message="Tell me your skills."), context_for(MISSING))


def test_rules_require_none_when_nothing_is_missing():
    check_conversation_rules(
        parse(askedField="none", message="Please review your profile."), context_for([])
    )
    with pytest.raises(Exception):
        check_conversation_rules(parse(), context_for([]))


def test_rules_count_skipped_optional_fields_as_handled():
    wrap_up = parse(
        askedField="none",
        message="Please review your profile.",
        skippedFields=["interests"],
        profile={**reply()["profile"], "skills": ["Python"], "targetUsers": ["nurses"], "budget": "none"},
    )
    check_conversation_rules(wrap_up, context_for(MISSING))


def test_rules_reject_skipping_a_field_that_is_not_missing():
    with pytest.raises(Exception):
        check_conversation_rules(parse(skippedFields=["region"]), context_for(MISSING))


def test_schema_rejects_unknown_fields_and_bad_values():
    with pytest.raises(Exception):
        DiscoveryChatResult.model_validate({**reply(), "extra": 1})
    with pytest.raises(Exception):
        DiscoveryChatResult.model_validate(reply(askedField="password"))
    with pytest.raises(Exception):
        DiscoveryChatResult.model_validate(reply(skippedFields=["domain"]))
    with pytest.raises(Exception):
        DiscoveryChatResult.model_validate(reply(message=""))
