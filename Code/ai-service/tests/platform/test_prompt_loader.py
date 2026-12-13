import pytest

from app.core.prompt_loader import (
    PromptError,
    PromptLoader,
    PromptNotFoundError,
    PromptRenderError,
    PromptTemplate,
    load_prompt,
)


@pytest.fixture
def prompts_dir(tmp_path):
    folder = tmp_path / "discovery" / "prompts"
    folder.mkdir(parents=True)
    (folder / "discovery_chat_v1.txt").write_text(
        'Role: interviewer.\nSchema: {"question": "string"}\nHistory: {{ history }}\nMissing: {{missing_fields}}\n',
        encoding="utf-8",
    )
    (folder / "discovery_chat_v2.txt").write_text("Version two {{history}}", encoding="utf-8")
    (folder / "discovery_chat_v10.txt").write_text("Version ten", encoding="utf-8")
    (folder / "idea_generation_v1.txt").write_text("Ideas", encoding="utf-8")
    (folder / "blank_v1.txt").write_text("   \n", encoding="utf-8")
    return tmp_path


def test_loads_a_versioned_template(prompts_dir):
    template = PromptLoader(prompts_dir).load("discovery", "discovery_chat", "v1")
    assert template.module == "discovery"
    assert template.name == "discovery_chat"
    assert template.version == "v1"
    assert "Role: interviewer." in template.text
    assert template.placeholders == {"history", "missing_fields"}


def test_different_versions_load_different_text(prompts_dir):
    loader = PromptLoader(prompts_dir)
    assert loader.load("discovery", "discovery_chat", "v2").text == "Version two {{history}}"
    assert loader.load("discovery", "discovery_chat", "v1").text != loader.load(
        "discovery", "discovery_chat", "v2"
    ).text


def test_lists_versions_in_numeric_order(prompts_dir):
    loader = PromptLoader(prompts_dir)
    assert loader.versions("discovery", "discovery_chat") == ["v1", "v2", "v10"]
    assert loader.versions("discovery", "idea_generation") == ["v1"]
    assert loader.versions("discovery", "unknown_task") == []
    assert loader.versions("planning", "anything") == []


def test_renders_values_and_keeps_json_braces(prompts_dir):
    template = PromptLoader(prompts_dir).load("discovery", "discovery_chat", "v1")
    text = template.render(history="user: hi", missing_fields=["domain", "budget"])
    assert 'Schema: {"question": "string"}' in text
    assert "History: user: hi" in text
    assert 'Missing: ["domain", "budget"]' in text
    assert "{{" not in text


def test_render_does_not_expand_placeholders_inside_values(prompts_dir):
    template = PromptLoader(prompts_dir).load("discovery", "discovery_chat", "v1")
    text = template.render(history="{{missing_fields}}", missing_fields="x")
    assert "History: {{missing_fields}}" in text


def test_render_requires_every_placeholder(prompts_dir):
    template = PromptLoader(prompts_dir).load("discovery", "discovery_chat", "v1")
    with pytest.raises(PromptRenderError, match="missing_fields"):
        template.render(history="x")


def test_render_rejects_unexpected_values(prompts_dir):
    template = PromptLoader(prompts_dir).load("discovery", "discovery_chat", "v1")
    with pytest.raises(PromptRenderError, match="extra"):
        template.render(history="x", missing_fields="y", extra="z")


def test_render_rejects_values_that_cannot_be_serialized():
    template = PromptTemplate(module="m", name="n", version="v1", text="{{value}}")
    with pytest.raises(PromptRenderError):
        template.render(value=object())


def test_missing_template_raises_not_found(prompts_dir):
    with pytest.raises(PromptNotFoundError):
        PromptLoader(prompts_dir).load("discovery", "discovery_chat", "v3")
    with pytest.raises(PromptNotFoundError):
        PromptLoader(prompts_dir).load("planning", "discovery_chat", "v1")


def test_empty_template_is_rejected(prompts_dir):
    with pytest.raises(PromptError):
        PromptLoader(prompts_dir).load("discovery", "blank", "v1")


@pytest.mark.parametrize(
    "module,name,version",
    [
        ("../discovery", "discovery_chat", "v1"),
        ("discovery", "../discovery_chat", "v1"),
        ("discovery", "discovery_chat", "../v1"),
        ("discovery", "discovery_chat", "latest"),
        ("discovery", "discovery_chat", "v1.txt"),
        ("Discovery", "discovery_chat", "v1"),
        ("discovery", "Discovery_Chat", "v1"),
        ("", "discovery_chat", "v1"),
        ("discovery", "discovery_chat", ""),
    ],
)
def test_rejects_names_that_could_escape_the_prompt_folder(prompts_dir, module, name, version):
    with pytest.raises(PromptNotFoundError):
        PromptLoader(prompts_dir).load(module, name, version)


def test_template_is_cached_after_first_load(prompts_dir):
    loader = PromptLoader(prompts_dir)
    first = loader.load("discovery", "discovery_chat", "v1")
    (prompts_dir / "discovery" / "prompts" / "discovery_chat_v1.txt").write_text("changed", encoding="utf-8")
    assert loader.load("discovery", "discovery_chat", "v1") is first


def test_default_loader_reads_from_the_modules_folder():
    template = load_prompt("discovery", "discovery_chat", "v1")
    assert template.version == "v1"
    with pytest.raises(PromptNotFoundError):
        load_prompt("discovery", "discovery_chat", "v99")
