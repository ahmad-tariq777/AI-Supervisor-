import time
from typing import Any

from app.core.envelope import (
    ModelParameters,
    RequestEnvelope,
    ResponseEnvelope,
    TaskType,
    Timings,
)
from app.core.ollama_client import CONVERSATION_TEMPERATURE, OllamaClient
from app.core.output_validation import OutputValidationError, output_schema, validate_output
from app.core.prompt_loader import load_prompt
from app.modules.discovery.schemas import DiscoveryChatResult, DiscoveryContext

PROMPT_MODULE = "discovery"
PROMPT_NAME = "discovery_chat"
MAX_ATTEMPTS = 2


class DiscoveryOutputError(Exception):
    def __init__(self, error: OutputValidationError) -> None:
        super().__init__(error.message)
        self.error = error


def _has_value(value: Any) -> bool:
    if isinstance(value, str):
        return bool(value.strip())
    if isinstance(value, list):
        return any(isinstance(item, str) and item.strip() for item in value)
    return False


def check_conversation_rules(result: DiscoveryChatResult, context: DiscoveryContext) -> None:
    update = result.profile.model_dump(by_alias=True)
    skipped = set(result.skipped_fields)
    issues: list[dict[str, str]] = []

    for field in skipped:
        if field not in context.missing_fields:
            issues.append({"path": "skippedFields", "message": f"{field} is not a missing field"})

    still_missing = [
        field
        for field in context.missing_fields
        if field not in skipped and not _has_value(update.get(field))
    ]
    asked = result.asked_field

    if still_missing:
        if asked not in still_missing:
            issues.append(
                {
                    "path": "askedField",
                    "message": f"must be one of the fields still missing: {', '.join(still_missing)}",
                }
            )
        elif "?" not in result.message:
            issues.append({"path": "message", "message": "must end with a question"})
    elif asked != "none":
        issues.append({"path": "askedField", "message": "must be none when no field is missing"})

    if issues:
        raise OutputValidationError(
            "OUTPUT_RULE_VIOLATION",
            "The reply does not follow the conversation rules",
            issues,
        )


def build_prompt(envelope: RequestEnvelope, context: DiscoveryContext) -> str:
    template = load_prompt(PROMPT_MODULE, PROMPT_NAME, envelope.prompt_version)
    return template.render(
        project_mode=str(context.project.get("mode", "individual")),
        profile=context.profile.model_dump(by_alias=True),
        missing_fields=context.missing_fields,
        conversation=[
            turn.model_dump(exclude_none=True) for turn in context.conversation
        ],
    )


async def run_discovery_chat(envelope: RequestEnvelope, client: OllamaClient) -> ResponseEnvelope:
    context = DiscoveryContext.model_validate(envelope.context)
    base_prompt = build_prompt(envelope, context)
    schema = output_schema(DiscoveryChatResult)

    started = time.perf_counter()
    prompt = base_prompt
    model_ms = 0.0
    load_ms = 0.0
    last_error: OutputValidationError | None = None

    for attempt in range(1, MAX_ATTEMPTS + 1):
        generation = await client.generate(
            prompt,
            temperature=CONVERSATION_TEMPERATURE,
            output_format=schema,
        )
        model_ms += generation.total_ms
        load_ms += generation.load_ms
        try:
            result = validate_output(generation.text, DiscoveryChatResult)
            check_conversation_rules(result, context)
        except OutputValidationError as error:
            last_error = error
            prompt = f"{base_prompt}\n\n{error.corrective_message()}"
            continue

        return ResponseEnvelope(
            request_id=envelope.request_id,
            task_type=TaskType.DISCOVERY_CHAT,
            prompt_version=envelope.prompt_version,
            result=result.model_dump(by_alias=True, mode="json"),
            model=generation.model,
            parameters=ModelParameters(
                temperature=generation.temperature, num_ctx=generation.num_ctx
            ),
            ml_versions={},
            source_ids=[],
            validated=True,
            attempts=attempt,
            timings=Timings(
                total_ms=round((time.perf_counter() - started) * 1000, 2),
                model_ms=round(model_ms, 2),
                load_ms=round(load_ms, 2),
            ),
        )

    raise DiscoveryOutputError(last_error)
