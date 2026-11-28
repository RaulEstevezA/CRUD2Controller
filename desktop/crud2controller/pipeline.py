"""From the input of the CRUD pane to the generated files, as the shared cases run it (web:
core/shared.test.ts): read, analyse, apply the edits, plan and write. The interface uses the same steps."""

from __future__ import annotations

from .core.analysis.analyze import analyze_surface
from .core.design.design import build_design
from .core.generators.registry import generate_project
from .core.importers.code.registry import read_surface
from .crud_input import read_crud


def build_design_from_sources(surface: dict, edits: dict) -> dict | None:
    """The design of some sources with the user's edits: `{"sources", "language"}`, as the shared cases give it."""
    read = read_surface(surface["sources"], surface["language"])
    return build_design(analyze_surface(read["surface"]), edits) if read["ok"] else None


def generate(input_: dict, edits: dict, settings: dict) -> dict:
    """From the input of the CRUD pane to the generated files: read, analyse, apply the edits, plan and write. The
    result keeps what each stage decided, so a difference says where it is."""
    read = read_crud(input_)
    if read["state"] != "read" or not read["result"]["ok"] or not read["analysis"]:
        return {"read": read["result"] if read["state"] == "read" else None, "files": []}
    design = build_design(read["analysis"], edits)
    objects = read["objects"]
    mapper = read["mapper"]
    project = generate_project(
        read["result"]["surface"],
        design,
        {"matches": objects["matches"], "file": objects["file"]} if objects["state"] == "read" else None,
        settings,
        mapper["file"] if mapper["state"] == "read" else None,
    )
    return {
        "operations": [
            {
                "component": item["component"]["name"],
                "resource": item["analysis"]["resource"]["name"] if item["analysis"]["resource"] else None,
                "operations": [
                    [operation["id"], operation["kind"], operation["state"], operation["included"]]
                    for operation in item["operations"]
                ],
            }
            for item in design["components"]
        ],
        "pending": design["pending"],
        "files": project["files"] if project else [],
    }
