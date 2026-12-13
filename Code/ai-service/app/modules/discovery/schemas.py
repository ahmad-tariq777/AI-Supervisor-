from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from pydantic.alias_generators import to_camel

FieldName = Literal[
    "domain",
    "interests",
    "skills",
    "targetUsers",
    "region",
    "budget",
    "resources",
    "constraints",
]
AskedField = Literal[
    "domain",
    "interests",
    "skills",
    "targetUsers",
    "region",
    "budget",
    "resources",
    "constraints",
    "none",
]
OptionalFieldName = Literal["interests", "region", "resources", "constraints"]

ShortText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
ListItem = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]


class DiscoveryModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class RequirementProfile(DiscoveryModel):
    domain: ShortText
    interests: list[ListItem] = Field(max_length=15)
    skills: list[ListItem] = Field(max_length=15)
    target_users: list[ListItem] = Field(max_length=15)
    region: ShortText
    budget: ShortText
    resources: list[ListItem] = Field(max_length=15)
    constraints: list[ListItem] = Field(max_length=15)


class DiscoveryChatResult(DiscoveryModel):
    message: str = Field(min_length=1, max_length=600)
    asked_field: AskedField
    profile: RequirementProfile
    skipped_fields: list[OptionalFieldName] = Field(max_length=4)


class ConversationTurn(BaseModel):
    model_config = ConfigDict(extra="ignore")

    speaker: Literal["assistant", "student"]
    content: str = Field(max_length=2000)
    field: FieldName | None = None


class ProfileContext(BaseModel):
    domain: str = ""
    interests: list[str] = Field(default_factory=list)
    skills: list[str] = Field(default_factory=list)
    target_users: list[str] = Field(default_factory=list, alias="targetUsers")
    region: str = ""
    budget: str = ""
    resources: list[str] = Field(default_factory=list)
    constraints: list[str] = Field(default_factory=list)
    skipped_fields: list[OptionalFieldName] = Field(default_factory=list, alias="skippedFields")

    model_config = ConfigDict(extra="ignore", populate_by_name=True)


class DiscoveryContext(BaseModel):
    model_config = ConfigDict(extra="ignore", populate_by_name=True)

    conversation: list[ConversationTurn] = Field(default_factory=list, max_length=40)
    missing_fields: list[FieldName] = Field(default_factory=list, alias="missingFields")
    profile: ProfileContext = Field(default_factory=ProfileContext)
    project: dict[str, Any] = Field(default_factory=dict)
