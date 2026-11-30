import json
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

MODULES_DIR = Path(__file__).resolve().parent.parent / "modules"

NAME_PATTERN = re.compile(r"^[a-z][a-z0-9_]*$")
VERSION_PATTERN = re.compile(r"^v([0-9]+)$")
PLACEHOLDER_PATTERN = re.compile(r"\{\{\s*([a-z][a-z0-9_]*)\s*\}\}")


class PromptError(Exception):
    pass


class PromptNotFoundError(PromptError):
    pass


class PromptRenderError(PromptError):
    pass


def _stringify(value: Any) -> str:
    if isinstance(value, str):
        return value
    try:
        return json.dumps(value, ensure_ascii=False)
    except (TypeError, ValueError) as exc:
        raise PromptRenderError("Prompt value is not serializable") from exc


@dataclass(frozen=True)
class PromptTemplate:
    module: str
    name: str
    version: str
    text: str

    @property
    def placeholders(self) -> frozenset[str]:
        return frozenset(PLACEHOLDER_PATTERN.findall(self.text))

    def render(self, **values: Any) -> str:
        expected = self.placeholders
        provided = set(values)
        missing = expected - provided
        unexpected = provided - expected
        if missing:
            raise PromptRenderError(f"Missing prompt values: {', '.join(sorted(missing))}")
        if unexpected:
            raise PromptRenderError(f"Unexpected prompt values: {', '.join(sorted(unexpected))}")
        return PLACEHOLDER_PATTERN.sub(lambda match: _stringify(values[match.group(1)]), self.text)


class PromptLoader:
    def __init__(self, base_dir: Path | None = None) -> None:
        self._base_dir = (base_dir or MODULES_DIR).resolve()
        self._cache: dict[tuple[str, str, str], PromptTemplate] = {}

    def _prompts_dir(self, module: str) -> Path:
        if not NAME_PATTERN.match(module):
            raise PromptNotFoundError("Invalid prompt module name")
        return self._base_dir / module / "prompts"

    def load(self, module: str, name: str, version: str) -> PromptTemplate:
        if not NAME_PATTERN.match(name):
            raise PromptNotFoundError("Invalid prompt name")
        if not VERSION_PATTERN.match(version):
            raise PromptNotFoundError("Invalid prompt version")

        key = (module, name, version)
        cached = self._cache.get(key)
        if cached:
            return cached

        path = self._prompts_dir(module) / f"{name}_{version}.txt"
        if not path.is_file():
            raise PromptNotFoundError(f"Prompt {module}/{name} {version} was not found")
        text = path.read_text(encoding="utf-8")
        if not text.strip():
            raise PromptError(f"Prompt {module}/{name} {version} is empty")

        template = PromptTemplate(module=module, name=name, version=version, text=text)
        self._cache[key] = template
        return template

    def versions(self, module: str, name: str) -> list[str]:
        if not NAME_PATTERN.match(name):
            raise PromptNotFoundError("Invalid prompt name")
        directory = self._prompts_dir(module)
        if not directory.is_dir():
            return []
        found = []
        for path in directory.glob(f"{name}_v*.txt"):
            suffix = path.stem[len(name) + 1 :]
            if VERSION_PATTERN.match(suffix):
                found.append(suffix)
        return sorted(found, key=lambda item: int(item[1:]))


@lru_cache
def get_prompt_loader() -> PromptLoader:
    return PromptLoader()


def load_prompt(module: str, name: str, version: str) -> PromptTemplate:
    return get_prompt_loader().load(module, name, version)
