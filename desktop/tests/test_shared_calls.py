"""Every case in shared/test-cases/calls/: the arguments of a core function and the result the web version
gives for them (web/src/core/shared.test.ts writes and checks the same files)."""

import importlib
import json

import pytest

from .conftest import SHARED_CASES, as_json

# Web function → Python module and function, relative to crud2controller.core (or to crud2controller)
FUNCTIONS = {
    "words.words": "core.analysis.words.words",
    "words.singular": "core.analysis.words.singular",
    "shape.resultShape": "core.analysis.shape.result_shape",
    "registry.detectLanguage": "core.importers.code.registry.detect_language_id",
    "registry.readSurface": "core.importers.code.registry.read_surface",
    "design.buildDesign": "pipeline.build_design_from_sources",
    "pipeline.generate": "pipeline.generate",
}

FILES = sorted((SHARED_CASES / "calls").glob("*.json"))


def resolve(name: str):
    module, _, function = FUNCTIONS[name].rpartition(".")
    try:
        return getattr(importlib.import_module(f"crud2controller.{module}"), function)
    except (ImportError, AttributeError):
        return None


def not_generated_yet(case) -> bool:
    """A generation case of a language whose generator is not ported yet."""
    from crud2controller.core.generators.registry import generator_of

    return generator_of(case["args"][0]["language"]) is None


def test_every_file_has_a_function():
    assert {path.stem for path in FILES} <= set(FUNCTIONS)


@pytest.mark.parametrize("path", FILES, ids=lambda path: path.stem)
def test_calls(path):
    function = resolve(path.stem)
    if function is None:
        pytest.skip(f"{FUNCTIONS[path.stem]} is not ported yet")
    for index, case in enumerate(json.loads(path.read_text(encoding="utf-8"))):
        if path.stem == "pipeline.generate" and not_generated_yet(case):
            continue
        result = as_json(function(*case["args"]))
        assert result == case["result"], f"{path.stem} #{index}: {case['args']!r:.300}"
