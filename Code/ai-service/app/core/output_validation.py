import json
import re
from typing import Any, TypeVar

from pydantic import BaseModel, ValidationError

MAX_OUTPUT_CHARS = 100_000
MAX_REPORTED_ISSUES = 10
FENCE_PATTERN = re.compile(r"^```(?:json)?\s*(.*?)\s*```$", re.DOTALL | re.IGNORECASE)

SchemaT = TypeVar("SchemaT", bound=BaseModel)


class OutputValidationError(Exception):
    def __init__(self, code: str, message: str, issues: list[dict[str, str]] | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.issues = issues or []

    def corrective_message(self) -> str:
        parts = [f"Your previous reply was rejected: {self.message}."]
        if self.issues:
            problems = "; ".join(f"{item['path']}: {item['message']}" for item in self.issues)
            parts.append(f"Problems: {problems}.")
        parts.append(
            "Reply again with only one JSON object that matches the required schema. "
            "Do not add explanations or code fences."
        )
        return " ".join(parts)


def _reject_constant(name: str) -> Any:
    raise ValueError(f"Non-standard JSON constant {name}")


def output_schema(schema: type[BaseModel]) -> dict[str, Any]:
    return schema.model_json_schema()


def parse_json_object(raw: str, max_chars: int = MAX_OUTPUT_CHARS) -> dict[str, Any]:
    if not isinstance(raw, str) or not raw.strip():
        raise OutputValidationError("OUTPUT_EMPTY", "The model returned no output")
    if len(raw) > max_chars:
        raise OutputValidationError("OUTPUT_TOO_LARGE", "The model output is too large")

    text = raw.strip()
    fenced = FENCE_PATTERN.match(text)
    if fenced:
        text = fenced.group(1)

    try:
        parsed = json.loads(text, parse_constant=_reject_constant)
    except (ValueError, RecursionError) as exc:
        raise OutputValidationError("OUTPUT_NOT_JSON", "The model output is not valid JSON") from exc

    if not isinstance(parsed, dict):
        raise OutputValidationError("OUTPUT_NOT_OBJECT", "The model output is not a JSON object")
    return parsed


def _issues(error: ValidationError) -> list[dict[str, str]]:
    issues = []
    for item in error.errors(include_input=False, include_url=False)[:MAX_REPORTED_ISSUES]:
        path = ".".join(str(part) for part in item["loc"]) or "(root)"
        issues.append({"path": path, "message": item["msg"]})
    return issues


def validate_output(
    raw: str,
    schema: type[SchemaT],
    max_chars: int = MAX_OUTPUT_CHARS,
) -> SchemaT:
    parsed = parse_json_object(raw, max_chars)
    try:
        return schema.model_validate(parsed)
    except ValidationError as exc:
        raise OutputValidationError(
            "OUTPUT_SCHEMA_MISMATCH",
            "The model output does not match the task schema",
            _issues(exc),
        ) from exc
