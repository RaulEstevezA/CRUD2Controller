"""Registry of the generators, one module per language, and the single entry point of the generation stage: from
the design to the files to add to the user's project (web: core/generators/registry.ts).

A generator is a module with `LANGUAGE`, `CONTAINERS` (`none` first), `generate(input)`, `naming(input)`,
`needs(settings)` and `untested(plan)`. Its input is `{"plan", "surface", "objects", "settings"}`."""

from __future__ import annotations

from ..contract.controller_contract import controller_contract
from ..objects.conversions import read_conversions
from . import csharp, java, php, python, typescript
from .notes import controller_notes
from .plan import plan_project

# Every language, in the order they are offered
GENERATORS = [python, typescript, java, csharp, php]


def generator_of(language: str):
    """The generator of a language, or None while it is not written."""
    return next((generator for generator in GENERATORS if generator.LANGUAGE == language), None)


def _with_mapper(surface: dict, mapper: dict | None) -> dict:
    """The CRUD with what Mapper's code declares placed like its own types, so the generated code imports the
    conversions from where they are: a type by its module, a function of a module by its file."""
    if not mapper:
        return surface
    location = (
        {"module": mapper["module"], "file": mapper["name"]} if mapper.get("name") else {"module": mapper["module"]}
    )
    names = [type_["name"] for type_ in mapper["types"]] + [
        function["name"] for function in mapper.get("functions") or []
    ]
    added = {name: location for name in names}
    return {
        **surface,
        "locations": {**added, **surface["locations"]},
        "imports": [*surface["imports"], *mapper["imports"]],
    }


def generate_project(
    surface: dict, design: dict, objects: dict | None, settings: dict, mapper: dict | None = None
) -> dict | None:
    """Plans and writes the controllers of a CRUD in its own language: `{"plan", "files"}`, or None when the
    language has no generator yet. `objects` is `{"matches", "file"}` when the user gave them."""
    generator = generator_of(surface["language"])
    if generator is None:
        return None
    # A container the language does not offer is not applied
    usable = settings if settings["container"] in generator.CONTAINERS else {**settings, "container": "none"}
    conversions = read_conversions(mapper) if mapper else []
    plan = plan_project(surface, design, objects["matches"] if objects else [], usable, conversions)
    crud = _with_mapper(surface, mapper)
    input_ = {"plan": plan, "surface": crud, "objects": objects["file"] if objects else None, "settings": usable}
    code = generator.generate(input_)
    if not code:
        return {"plan": plan, "files": []}
    # Every project gets its contract for Controller2API and its notes, the same in every language
    naming = generator.naming(input_)
    notes = controller_notes(plan, code, naming, generator.needs(usable), generator.untested(plan))
    return {"plan": plan, "files": [*code, controller_contract(plan, crud, usable["container"], naming), notes]}
