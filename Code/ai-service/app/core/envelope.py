import json
import re
from enum import Enum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.alias_generators import to_camel

REQUEST_ID_PATTERN = r"^[A-Za-z0-9._-]{8,64}$"
PROJECT_ID_PATTERN = r"^[a-f0-9]{24}$"
PROMPT_VERSION_PATTERN = r"^v[0-9]+$"
SOURCE_ID_PATTERN = r"^[A-Za-z0-9._:-]{1,128}$"
MAX_CONTEXT_CHARS = 60_000


class RequesterRole(str, Enum):
    STUDENT = "student"
    SUPERVISOR = "supervisor"
    SUB_ADMIN = "sub_admin"
    SUPER_ADMIN = "super_admin"


class TaskType(str, Enum):
    DISCOVERY_CHAT = "discovery_chat"
    RESEARCH_SYNTHESIS = "research_synthesis"
    IDEA_GENERATION = "idea_generation"
    REQUIREMENTS_ANALYSIS = "requirements_analysis"
    SCOPE_ACCEPTANCE_CRITERIA = "scope_acceptance_criteria"
    CLARIFICATION_QUESTIONS = "clarification_questions"
    METHODOLOGY_RATIONALE = "methodology_rationale"
    TIMELINE_DRAFT = "timeline_draft"
    PLAN_PHASES = "plan_phases"
    PLAN_SPRINTS = "plan_sprints"
    PLAN_TASKS = "plan_tasks"
    ASSIGNMENT_RATIONALE = "assignment_rationale"
    RISK_EXPLANATION = "risk_explanation"
    BLOCKER_IMPACT = "blocker_impact"
    CORRECTIVE_ACTIONS = "corrective_actions"
    CRITERION_EVALUATION = "criterion_evaluation"
    COMPLETION_REPORT = "completion_report"


class EnvelopeModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="forbid",
    )


class RequestEnvelope(EnvelopeModel):
    request_id: str = Field(pattern=REQUEST_ID_PATTERN)
    project_id: str = Field(pattern=PROJECT_ID_PATTERN)
    requester_role: RequesterRole
    task_type: TaskType
    prompt_version: str = Field(pattern=PROMPT_VERSION_PATTERN)
    context: dict[str, Any]

    @field_validator("context")
    @classmethod
    def context_must_fit_the_window(cls, value: dict[str, Any]) -> dict[str, Any]:
        try:
            size = len(json.dumps(value, ensure_ascii=False))
        except (TypeError, ValueError) as exc:
            raise ValueError("context must be JSON-serializable") from exc
        if size > MAX_CONTEXT_CHARS:
            raise ValueError(f"context is larger than {MAX_CONTEXT_CHARS} characters")
        return value


class ModelParameters(EnvelopeModel):
    temperature: float = Field(ge=0, le=1)
    num_ctx: int = Field(ge=1)


class Timings(EnvelopeModel):
    total_ms: float = Field(ge=0)
    model_ms: float = Field(default=0, ge=0)
    load_ms: float = Field(default=0, ge=0)


class ResponseEnvelope(EnvelopeModel):
    request_id: str = Field(pattern=REQUEST_ID_PATTERN)
    task_type: TaskType
    prompt_version: str = Field(pattern=PROMPT_VERSION_PATTERN)
    result: dict[str, Any]
    model: str = Field(min_length=1)
    parameters: ModelParameters
    ml_versions: dict[str, str] = Field(default_factory=dict)
    source_ids: list[str] = Field(default_factory=list)
    validated: bool
    attempts: int = Field(default=1, ge=1)
    timings: Timings

    @field_validator("source_ids")
    @classmethod
    def source_ids_must_be_clean(cls, value: list[str]) -> list[str]:
        for source_id in value:
            if not re.match(SOURCE_ID_PATTERN, source_id):
                raise ValueError("source_ids contains an invalid identifier")
        return value

    def to_payload(self) -> dict[str, Any]:
        return self.model_dump(by_alias=True, mode="json")
